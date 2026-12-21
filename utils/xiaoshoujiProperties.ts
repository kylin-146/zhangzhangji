import { openDB } from './db';
import { createLocalId } from './localId';
import { createEconomy, createIndexedDbEconomyStore, parseAmountCents } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPayment, PropertyOwnership } from './xiaoshoujiEconomy';
import { syncEconomyPropertyEvent } from './xiaoshoujiEconomy/memoryBridge';
import { PROPERTY_CATALOG, type HousingProperty } from './xiaoshoujiPropertyCatalog';
import { CUSTOM_PROPERTY_PREFIX, findProperty, listCustomProperties } from './xiaoshoujiPropertyStore';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const transactionDone = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('房源保存失败'));
    tx.onabort = () => reject(tx.error ?? new Error('房源保存中断'));
});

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

export async function buyProperty(propertyId: string, buyer: EconomyOwner, payment: EconomyChannel | EconomyPayment): Promise<PropertyOwnership> {
    const property = await findProperty(propertyId);
    if (!property) throw new Error('房源不存在');
    const result = await economy.execute({ type: 'buy-property', actor: buyer, propertyId,
        payment: typeof payment === 'string' ? { kind: 'wallet', channel: payment } : payment, amountCents: property.priceCents,
        commandId: `city-property:${propertyId}`, at: Date.now() });
    if (result.event.type !== 'property-purchased') throw new Error('购房状态异常');
    await syncEconomyPropertyEvent(result.event).catch(error => console.warn('[Properties] 购房记忆补写失败', error));
    return result.event.property;
}
