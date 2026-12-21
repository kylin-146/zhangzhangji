import type { CharacterProfile, MemoryFragment } from '../../types';
import { DB, openDB } from '../db';
import { getLocalDateKey } from '../localDate';
import { createEconomy } from './economy';
import { createIndexedDbEconomyStore } from './indexedDb';
import type { EconomyEvent, EconomyOwner } from './types';
import { PROPERTY_CATALOG } from '../xiaoshoujiPropertyCatalog';

export const ECONOMY_MEMORY_COMMITTED = 'xiaoshouji-economy-memory-committed';
export type EconomyMemoryCommitted = { charId: string; memory: MemoryFragment };
const ownerId = (owner: EconomyOwner) => owner.kind === 'character' ? owner.characterId : null;
const amountText = (cents: number) => (cents / 100).toFixed(2);
const channelName = { wechat: '微信', alipay: '支付宝', bank: '银行卡' } as const;
const SECONDHAND_PREFIX = 'xiaoshouji_secondhand_v1_';

async function secondhandTitle(orderId: string): Promise<string | null> {
    const db = await openDB();
    const row = await new Promise<{ data: string } | undefined>((resolve, reject) => {
        const request = db.transaction('assets').objectStore('assets').get(SECONDHAND_PREFIX + orderId);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    if (!row) return null;
    const parsed = JSON.parse(row.data) as { title?: unknown };
    return typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 80) : null;
}

function appendMemoryOnce(charId: string, memory: MemoryFragment): Promise<boolean> {
    return openDB().then(db => new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('characters', 'readwrite');
        const store = tx.objectStore('characters');
        const request = store.get(charId);
        let exists = false;
        let inserted = false;
        request.onsuccess = () => {
            const character = request.result as CharacterProfile | undefined;
            if (!character) return;
            exists = true;
            if ((character.memories || []).some(item => item.id === memory.id)) return;
            store.put({ ...character, memories: [...(character.memories || []), memory] });
            inserted = true;
        };
        tx.oncomplete = () => {
            if (inserted && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent<EconomyMemoryCommitted>(ECONOMY_MEMORY_COMMITTED, { detail: { charId, memory } }));
            }
            resolve(exists);
        };
        tx.onerror = () => reject(tx.error ?? new Error('角色记忆保存失败'));
        tx.onabort = () => reject(tx.error ?? new Error('角色记忆保存中断'));
    }));
}

/** Project only committed virtual gifts. Replaying repairs a crash between ledger and memory writes. */
export async function syncEconomyGiftEvent(event: EconomyEvent): Promise<void> {
    if (event.type !== 'gift-sent') return;
    const participants = [ownerId(event.from.owner), ownerId(event.to.owner)].filter((id): id is string => !!id);
    const names = new Map((await Promise.all(participants.map(async id => [id, (await DB.getCharacter(id))?.name] as const)))
        .filter((entry): entry is readonly [string, string] => !!entry[1]));
    const display = (owner: EconomyOwner) => owner.kind === 'player' ? '玩家' : names.get(owner.characterId) ?? '另一位角色';
    for (const charId of new Set(participants)) {
        if (!names.has(charId)) continue;
        const receiving = ownerId(event.to.owner) === charId;
        const other = receiving ? event.from.owner : event.to.owner;
        const summary = receiving
            ? `虚拟钱包：${display(other)}向我转赠了 ${amountText(event.amountCents)} 元，已进入我的${channelName[event.to.channel]}账户。`
            : `虚拟钱包：我向${display(other)}转赠了 ${amountText(event.amountCents)} 元，从我的${channelName[event.from.channel]}账户扣款。`;
        const deliveryId = `xiaoshouji-economy-gift:${event.sequence}:${charId}`;
        const memory: MemoryFragment = { id: deliveryId, date: getLocalDateKey(new Date(event.at)), summary };
        if (!await appendMemoryOnce(charId, memory)) continue;
        await DB.saveMessageOnce(deliveryId, { charId, role: 'system', type: 'text', content: summary,
            timestamp: event.at, metadata: { source: 'xiaoshouji-economy', economySequence: event.sequence } });
    }
}

export async function syncEconomyOrderEvent(event: EconomyEvent): Promise<void> {
    if (event.type !== 'order-funded' && event.type !== 'order-settled') return;
    const title = await secondhandTitle(event.order.orderId);
    if (!title) return;
    const { buyer, seller, amountCents } = event.order;
    const participants = [ownerId(buyer), ownerId(seller.owner)].filter((id): id is string => !!id);
    const names = new Map((await Promise.all(participants.map(async id => [id, (await DB.getCharacter(id))?.name] as const)))
        .filter((entry): entry is readonly [string, string] => !!entry[1]));
    const display = (owner: EconomyOwner) => owner.kind === 'player' ? '玩家' : names.get(owner.characterId) ?? '另一位角色';
    for (const charId of new Set(participants)) {
        if (!names.has(charId)) continue;
        const isBuyer = ownerId(buyer) === charId;
        const summary = event.type === 'order-funded'
            ? isBuyer
                ? `二手商店：我从${display(seller.owner)}购买了「${title}」，支付虚拟金额 ${amountText(amountCents)} 元，货款正由订单托管。`
                : `二手商店：${display(buyer)}购买了我上架的「${title}」，虚拟货款 ${amountText(amountCents)} 元已托管，确认收货后才会到账。`
            : isBuyer
                ? `二手商店：我确认收到了从${display(seller.owner)}购买的「${title}」，虚拟货款 ${amountText(amountCents)} 元已结算。`
                : `二手商店：${display(buyer)}确认收到了「${title}」，虚拟货款 ${amountText(amountCents)} 元已进入我的${channelName[seller.channel]}账户。`;
        const deliveryId = `xiaoshouji-economy-order:${event.sequence}:${charId}`;
        const memory: MemoryFragment = { id: deliveryId, date: getLocalDateKey(new Date(event.at)), summary };
        if (!await appendMemoryOnce(charId, memory)) continue;
        await DB.saveMessageOnce(deliveryId, { charId, role: 'system', type: 'text', content: summary,
            timestamp: event.at, metadata: { source: 'xiaoshouji-economy', economySequence: event.sequence } });
    }
}

export async function syncEconomyPropertyEvent(event: EconomyEvent): Promise<void> {
    if (event.type !== 'property-purchased' || event.property.owner.kind !== 'character') return;
    const charId = event.property.owner.characterId;
    if (!await DB.getCharacter(charId)) return;
    const property = PROPERTY_CATALOG.find(item => item.id === event.property.propertyId);
    if (!property) return;
    const summary = `同城看房：我买下了${property.area}的「${property.name}」，支付虚拟金额 ${amountText(event.property.amountCents)} 元，产权已经登记在我名下。${property.description}`;
    const deliveryId = `xiaoshouji-economy-property:${event.sequence}:${charId}`;
    const memory: MemoryFragment = { id: deliveryId, date: getLocalDateKey(new Date(event.at)), summary };
    if (!await appendMemoryOnce(charId, memory)) return;
    await DB.saveMessageOnce(deliveryId, { charId, role: 'system', type: 'text', content: summary,
        timestamp: event.at, metadata: { source: 'xiaoshouji-economy', economySequence: event.sequence } });
}

export async function replayEconomyMemories(): Promise<void> {
    const economy = createEconomy(createIndexedDbEconomyStore(openDB));
    let afterSequence = 0;
    while (true) {
        const page = await economy.listEvents({ afterSequence, limit: 200 });
        for (const event of page) {
            await syncEconomyGiftEvent(event);
            await syncEconomyOrderEvent(event);
            await syncEconomyPropertyEvent(event);
        }
        if (page.length < 200) return;
        afterSequence = page[page.length - 1].sequence;
    }
}
