import { openDB } from './db';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPayment, PropertyOwnership } from './xiaoshoujiEconomy';
import { syncEconomyPropertyEvent } from './xiaoshoujiEconomy/memoryBridge';
import { PROPERTY_CATALOG } from './xiaoshoujiPropertyCatalog';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));

export async function listProperties(): Promise<Array<{ property: typeof PROPERTY_CATALOG[number]; ownership?: PropertyOwnership }>> {
    return Promise.all(PROPERTY_CATALOG.map(async property => ({ property, ownership: await economy.getProperty(property.id) })));
}

export async function buyProperty(propertyId: string, buyer: EconomyOwner, payment: EconomyChannel | EconomyPayment): Promise<PropertyOwnership> {
    const property = PROPERTY_CATALOG.find(item => item.id === propertyId);
    if (!property) throw new Error('房源不存在');
    const result = await economy.execute({ type: 'buy-property', actor: buyer, propertyId,
        payment: typeof payment === 'string' ? { kind: 'wallet', channel: payment } : payment, amountCents: property.priceCents,
        commandId: `city-property:${propertyId}`, at: Date.now() });
    if (result.event.type !== 'property-purchased') throw new Error('购房状态异常');
    await syncEconomyPropertyEvent(result.event).catch(error => console.warn('[Properties] 购房记忆补写失败', error));
    return result.event.property;
}
