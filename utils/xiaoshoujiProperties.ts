import { DB, openDB } from './db';
import { createLocalId } from './localId';
import { createEconomy, createIndexedDbEconomyStore, EconomyError, parseAmountCents } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPayment, PropertyOwnership } from './xiaoshoujiEconomy';
import { syncEconomyPropertyEvent } from './xiaoshoujiEconomy/memoryBridge';
import { PROPERTY_CATALOG, type HousingProperty } from './xiaoshoujiPropertyCatalog';
import { CUSTOM_PROPERTY_PREFIX, findProperty, listCustomProperties } from './xiaoshoujiPropertyStore';
import {
    getHousingDecision,
    getHousingResult,
    housingCommandId,
    listHousingDecisions,
    listHousingResults,
    putHousingDecision,
    type HousingDecisionInput,
    type HousingDecisionOutcome,
    type HousingDecisionRecord,
    type HousingDecisionStatus,
} from './xiaoshoujiPropertiesRecords';

export type {
    HousingDecisionInput, HousingDecisionOutcome, HousingDecisionRecord, HousingDecisionStatus, HousingResult,
} from './xiaoshoujiPropertiesRecords';
export { getHousingResult, listHousingDecisions, listHousingResults };

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const transactionDone = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('房源保存失败'));
    tx.onabort = () => reject(tx.error ?? new Error('房源保存中断'));
});

const sameOwner = (left: EconomyOwner, right: EconomyOwner) => left.kind === 'player' ? right.kind === 'player'
    : right.kind === 'character' && left.characterId === right.characterId;

const samePayment = (left: EconomyPayment, right: EconomyPayment): boolean => {
    if (left.kind === 'wallet' && right.kind === 'wallet') return left.channel === right.channel;
    if (left.kind === 'card' && right.kind === 'card') {
        return left.cardId === right.cardId && sameOwner(left.payer, right.payer);
    }
    if (left.kind === 'order-proxy' && right.kind === 'order-proxy') return sameOwner(left.payer, right.payer);
    return false;
};

function normalizeDecision(input: HousingDecisionInput): HousingDecisionInput {
    if (!input || typeof input !== 'object') throw new EconomyError('invalid_input', '购房决定无效');
    const eventId = typeof input.eventId === 'string' ? input.eventId.trim() : '';
    const characterId = typeof input.characterId === 'string' ? input.characterId.trim() : '';
    const propertyId = typeof input.propertyId === 'string' ? input.propertyId.trim() : '';
    if (!eventId || eventId.length > 200) throw new EconomyError('invalid_input', '购房事件编号无效');
    if (!characterId) throw new EconomyError('invalid_input', '购房角色编号无效');
    if (!propertyId) throw new EconomyError('invalid_input', '房源编号无效');
    if (!Number.isSafeInteger(input.at) || input.at < 0) throw new EconomyError('invalid_input', '购房事件时间无效');
    if (!input.payment || typeof input.payment !== 'object') throw new EconomyError('invalid_input', '付款方式无效');
    const source = typeof input.source === 'string' && input.source.trim() ? input.source.trim().slice(0, 80) : undefined;
    return {
        eventId, characterId, propertyId, payment: structuredClone(input.payment), at: input.at,
        ...(source && { source }),
    };
}

async function assertHousingTargets(characterId: string, propertyId: string): Promise<void> {
    if (!await findProperty(propertyId)) throw new EconomyError('invalid_input', '房源不存在');
    if (!await DB.getCharacter(characterId)) throw new EconomyError('invalid_input', '角色不存在');
}

export async function listProperties(): Promise<Array<{ property: HousingProperty; ownership?: PropertyOwnership }>> {
    const properties = [...PROPERTY_CATALOG, ...await listCustomProperties()];
    return Promise.all(properties.map(async property => ({ property, ownership: await economy.getProperty(property.id) })));
}

export async function addCustomProperty(input: {
    city: string; area: string; name: string; description: string; amountYuan: string;
}): Promise<HousingProperty> {
    const city = input.city.trim().slice(0, 30);
    const area = input.area.trim().slice(0, 60);
    const name = input.name.trim().slice(0, 60);
    const description = input.description.trim().slice(0, 500);
    const priceCents = parseAmountCents(input.amountYuan);
    if (!city || !area || !name || priceCents === null || priceCents < 1) {
        throw new Error('请填写城市、地点、楼盘名称和有效价格');
    }
    const property: HousingProperty = { id: `city-custom-${createLocalId()}`, city, area, name, description,
        priceCents, custom: true, createdAt: Date.now() };
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const settled = transactionDone(tx);
    tx.objectStore('assets').add({ id: CUSTOM_PROPERTY_PREFIX + property.id, data: JSON.stringify(property) });
    await settled;
    return property;
}

export async function removeCustomProperty(propertyId: string): Promise<void> {
    if (await economy.getProperty(propertyId)) throw new Error('已有产权的房源不能删除');
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const settled = transactionDone(tx);
    tx.objectStore('assets').delete(CUSTOM_PROPERTY_PREFIX + propertyId);
    await settled;
}

/**
 * Durable inbox for a character's housing decision. The caller supplies the stable ID of the
 * real activity/decision event; processing is separate so a crash can resume on the next start.
 */
export async function enqueueHousingDecision(input: HousingDecisionInput): Promise<HousingDecisionRecord> {
    const decision = normalizeDecision(input);
    const existing = await getHousingDecision(decision.eventId);
    if (existing) {
        if (existing.characterId !== decision.characterId || existing.propertyId !== decision.propertyId
            || !samePayment(existing.payment, decision.payment)) {
            throw new EconomyError('idempotency_conflict', '同一购房事件编号的房源、角色或付款方式不同');
        }
        return existing;
    }
    await assertHousingTargets(decision.characterId, decision.propertyId);
    const record: HousingDecisionRecord = { ...decision, status: 'pending', attempts: 0, updatedAt: Date.now(),
        commandId: housingCommandId(decision.eventId) };
    await putHousingDecision(record);
    return record;
}

async function executeHousingDecision(record: HousingDecisionRecord): Promise<HousingDecisionOutcome> {
    try {
        const property = await findProperty(record.propertyId);
        if (!property) throw new EconomyError('invalid_input', '房源不存在');
        if (!await DB.getCharacter(record.characterId)) throw new EconomyError('invalid_input', '角色不存在');
        const execution = await economy.execute({
            type: 'buy-property',
            actor: { kind: 'character', characterId: record.characterId },
            propertyId: record.propertyId,
            payment: record.payment,
            amountCents: property.priceCents,
            commandId: record.commandId,
            at: record.at,
        });
        if (execution.event.type !== 'property-purchased') throw new EconomyError('invalid_store', '购房状态异常');
        const event = execution.event;
        let projected = false;
        let projectionError: unknown;
        try {
            projected = await syncEconomyPropertyEvent(event);
        } catch (error) {
            projectionError = error;
        }
        const result = await getHousingResult(record.commandId);
        if (!projected || !result) {
            const message = projectionError instanceof Error
                ? projectionError.message : '购房已记账，剧情与角色记忆待补写';
            const pending: HousingDecisionRecord = { ...record, status: 'pending', attempts: record.attempts + 1,
                updatedAt: Date.now(), economySequence: event.sequence, error: message, errorCode: 'projection_pending' };
            await putHousingDecision(pending);
            return { decision: pending, ownership: event.property, result, error: { code: 'projection_pending', message } };
        }
        const purchased: HousingDecisionRecord = { ...record, status: 'purchased', attempts: record.attempts + 1,
            updatedAt: Date.now(), economySequence: event.sequence, error: undefined, errorCode: undefined };
        await putHousingDecision(purchased);
        return { decision: purchased, ownership: event.property, result };
    } catch (error) {
        const code = error instanceof EconomyError ? error.code : 'unexpected';
        const message = error instanceof Error ? error.message : '购房失败';
        const status: HousingDecisionStatus = code === 'insufficient_funds' ? 'insufficient-funds' : 'failed';
        const next: HousingDecisionRecord = { ...record, status, attempts: record.attempts + 1,
            updatedAt: Date.now(), error: message, errorCode: code };
        await putHousingDecision(next);
        return { decision: next, error: { code, message } };
    }
}

/** Consume a real decision event immediately. Repeating the same event is replay-safe. */
export async function applyHousingDecision(input: HousingDecisionInput): Promise<HousingDecisionOutcome> {
    return executeHousingDecision(await enqueueHousingDecision(input));
}

/** Reprocess a saved decision, including insufficient-funds attempts after the balance changed. */
export async function retryHousingDecision(eventId: string): Promise<HousingDecisionOutcome> {
    const record = await getHousingDecision(eventId);
    if (!record) throw new EconomyError('invalid_input', '购房决定不存在');
    return executeHousingDecision(record);
}

/** Startup recovery: finish decisions persisted before a crash or a projection failure. */
export async function processPendingHousingDecisions(): Promise<HousingDecisionOutcome[]> {
    const outcomes: HousingDecisionOutcome[] = [];
    for (const record of (await listHousingDecisions()).filter(item => item.status === 'pending')) {
        outcomes.push(await executeHousingDecision(record));
    }
    return outcomes;
}

export async function buyProperty(
    propertyId: string,
    buyer: EconomyOwner,
    payment: EconomyChannel | EconomyPayment,
    options: { eventId?: string; at?: number } = {},
): Promise<PropertyOwnership> {
    const property = await findProperty(propertyId);
    if (!property) throw new Error('房源不存在');
    const normalizedPayment = typeof payment === 'string' ? { kind: 'wallet' as const, channel: payment } : payment;
    const ownerKey = buyer.kind === 'player' ? 'player' : `character:${encodeURIComponent(buyer.characterId)}`;
    const commandId = options.eventId
        ? housingCommandId(options.eventId)
        : `city-property:${ownerKey}:${encodeURIComponent(propertyId)}`;
    const result = await economy.execute({ type: 'buy-property', actor: buyer, propertyId, payment: normalizedPayment,
        amountCents: property.priceCents, commandId, at: options.at ?? Date.now() });
    if (result.event.type !== 'property-purchased') throw new Error('购房状态异常');
    await syncEconomyPropertyEvent(result.event).catch(error => console.warn('[Properties] 购房记忆补写失败', error));
    return result.event.property;
}
