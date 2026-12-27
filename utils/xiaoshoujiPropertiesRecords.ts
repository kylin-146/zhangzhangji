import { openDB } from './db';
import type { EconomyCharge, EconomyOwner, EconomyPayment, PropertyOwnership } from './xiaoshoujiEconomy';
import type { HousingProperty } from './xiaoshoujiPropertyCatalog';

/**
 * Local, durable records for A07's character-driven housing flow.
 *
 * The economy store remains the source of truth for money, ownership, ledger entries and
 * committed events. These rows are projections that make a decision retryable and keep the
 * generated story available after a restart. Intentionally avoid "pending"/"result" in the
 * asset IDs: those are reserved for relay jobs and must not be swept into a user-space copy.
 */
export const HOUSING_INTENT_PREFIX = 'xiaoshouji_housing_v1_intent_';
export const HOUSING_STORY_PREFIX = 'xiaoshouji_housing_v1_story_';
export const HOUSING_COMMAND_PREFIX = 'xiaoshouji-housing:';

export type HousingDecisionStatus = 'pending' | 'insufficient-funds' | 'purchased' | 'failed';

/** A real activity/decision event's stable identity plus the action the character decided to take. */
export interface HousingDecisionInput {
    /** Stable across retries of this exact event/task. */
    eventId: string;
    characterId: string;
    propertyId: string;
    payment: EconomyPayment;
    at: number;
    /** Optional provenance, e.g. an activity task kind. */
    source?: string;
}

export interface HousingDecisionRecord extends HousingDecisionInput {
    status: HousingDecisionStatus;
    attempts: number;
    updatedAt: number;
    commandId: string;
    economySequence?: number;
    error?: string;
    errorCode?: string;
}

/**
 * Generated story and committed result for one property-purchase event. It is derived from
 * the committed economy event, never written for a rejected purchase.
 */
export interface HousingResult {
    commandId: string;
    eventId?: string;
    sequence: number;
    owner: EconomyOwner;
    ownerName: string;
    propertyId: string;
    propertyName: string;
    city: string;
    area: string;
    amountCents: number;
    payment: EconomyCharge;
    purchasedAt: number;
    narrative: string;
    memoryId?: string;
}

export interface HousingDecisionOutcome {
    decision: HousingDecisionRecord;
    ownership?: PropertyOwnership;
    result?: HousingResult;
    error?: { code: string; message: string };
}

const encodeKeyPart = (value: string) => encodeURIComponent(value);
export const housingDecisionKey = (eventId: string) => HOUSING_INTENT_PREFIX + encodeKeyPart(eventId);
export const housingStoryKey = (commandId: string) => HOUSING_STORY_PREFIX + encodeKeyPart(commandId);
export const housingCommandId = (eventId: string) => HOUSING_COMMAND_PREFIX + eventId;
export const housingEventIdFromCommandId = (commandId: string) =>
    commandId.startsWith(HOUSING_COMMAND_PREFIX) ? commandId.slice(HOUSING_COMMAND_PREFIX.length) : undefined;

const request = <T>(value: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error);
});

const done = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('购房记录保存失败'));
});

const isOwner = (value: unknown): value is EconomyOwner => {
    if (!value || typeof value !== 'object') return false;
    const owner = value as Partial<EconomyOwner>;
    return owner.kind === 'player' || (owner.kind === 'character' && typeof owner.characterId === 'string' && !!owner.characterId);
};

const isPayment = (value: unknown): value is EconomyPayment => {
    if (!value || typeof value !== 'object') return false;
    const payment = value as Partial<EconomyPayment>;
    if (payment.kind === 'wallet') return typeof payment.channel === 'string';
    if (payment.kind === 'card') return typeof payment.cardId === 'string' && isOwner(payment.payer);
    if (payment.kind === 'order-proxy') return isOwner(payment.payer);
    return false;
};

const isCharge = (value: unknown): value is EconomyCharge => {
    if (!value || typeof value !== 'object') return false;
    const charge = value as Partial<EconomyCharge>;
    const account = charge.account as { owner?: unknown; channel?: unknown } | undefined;
    return !!account && isOwner(account.owner) && typeof account.channel === 'string'
        && (charge.cardId === undefined || typeof charge.cardId === 'string');
};

const isStatus = (value: unknown): value is HousingDecisionStatus =>
    value === 'pending' || value === 'insufficient-funds' || value === 'purchased' || value === 'failed';

const decodeDecision = (row: { data: string } | undefined): HousingDecisionRecord | undefined => {
    if (!row) return undefined;
    const value = JSON.parse(row.data) as Partial<HousingDecisionRecord>;
    if (typeof value.eventId !== 'string' || !value.eventId
        || typeof value.characterId !== 'string' || !value.characterId
        || typeof value.propertyId !== 'string' || !value.propertyId
        || typeof value.at !== 'number' || !Number.isSafeInteger(value.at)
        || !isPayment(value.payment) || !isStatus(value.status)
        || typeof value.attempts !== 'number' || !Number.isSafeInteger(value.attempts) || value.attempts < 0
        || typeof value.updatedAt !== 'number' || typeof value.commandId !== 'string' || !value.commandId) {
        throw new Error('购房决定记录损坏');
    }
    return value as HousingDecisionRecord;
};

const decodeResult = (row: { data: string } | undefined): HousingResult | undefined => {
    if (!row) return undefined;
    const value = JSON.parse(row.data) as Partial<HousingResult>;
    if (typeof value.commandId !== 'string' || !value.commandId
        || typeof value.sequence !== 'number' || !Number.isSafeInteger(value.sequence) || value.sequence <= 0
        || !isOwner(value.owner) || typeof value.ownerName !== 'string'
        || typeof value.propertyId !== 'string' || !value.propertyId
        || typeof value.propertyName !== 'string' || typeof value.city !== 'string' || typeof value.area !== 'string'
        || typeof value.amountCents !== 'number' || !Number.isSafeInteger(value.amountCents) || value.amountCents < 1
        || !isCharge(value.payment) || typeof value.purchasedAt !== 'number'
        || typeof value.narrative !== 'string' || !value.narrative) {
        throw new Error('购房结果记录损坏');
    }
    return value as HousingResult;
};

export async function getHousingDecision(eventId: string): Promise<HousingDecisionRecord | undefined> {
    const db = await openDB();
    return decodeDecision(await request<{ data: string } | undefined>(
        db.transaction('assets').objectStore('assets').get(housingDecisionKey(eventId)),
    ));
}

export async function listHousingDecisions(): Promise<HousingDecisionRecord[]> {
    const db = await openDB();
    const rows = await request<{ id: string; data: string }[]>(db.transaction('assets').objectStore('assets')
        .getAll(IDBKeyRange.bound(HOUSING_INTENT_PREFIX, HOUSING_INTENT_PREFIX + '\uffff')));
    return rows.map(decodeDecision).filter((record): record is HousingDecisionRecord => !!record)
        .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function putHousingDecision(record: HousingDecisionRecord): Promise<void> {
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const settled = done(tx);
    tx.objectStore('assets').put({ id: housingDecisionKey(record.eventId), data: JSON.stringify(record) });
    await settled;
}

export async function getHousingResult(commandId: string): Promise<HousingResult | undefined> {
    const db = await openDB();
    return decodeResult(await request<{ data: string } | undefined>(
        db.transaction('assets').objectStore('assets').get(housingStoryKey(commandId)),
    ));
}

export async function listHousingResults(): Promise<HousingResult[]> {
    const db = await openDB();
    const rows = await request<{ id: string; data: string }[]>(db.transaction('assets').objectStore('assets')
        .getAll(IDBKeyRange.bound(HOUSING_STORY_PREFIX, HOUSING_STORY_PREFIX + '\uffff')));
    return rows.map(decodeResult).filter((result): result is HousingResult => !!result)
        .sort((a, b) => b.purchasedAt - a.purchasedAt || b.sequence - a.sequence);
}

/** Idempotent projection: a crash/retry never replaces or duplicates an existing story. */
export async function saveHousingResultIfAbsent(result: HousingResult): Promise<void> {
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const store = tx.objectStore('assets');
    const settled = done(tx);
    void settled.catch(() => {});
    const id = housingStoryKey(result.commandId);
    const existing = await request<{ data: string } | undefined>(store.get(id));
    if (!existing) store.add({ id, data: JSON.stringify(result) });
    await settled;
}

export function buildHousingNarrative(input: {
    ownerName: string;
    property: HousingProperty;
    amountCents: number;
}): string {
    const description = input.property.description.trim();
    return `${input.ownerName}在${input.property.city}${input.property.area}的「${input.property.name}」前看了很久。${description}`
        + `最终，${input.ownerName}付清虚拟金额 ${(input.amountCents / 100).toFixed(2)} 元，签下名字，把这里变成了自己的家。`;
}
