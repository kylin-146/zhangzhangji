import { openDB } from './db';
import { PROPERTY_CATALOG, type HousingProperty } from './xiaoshoujiPropertyCatalog';

export const CUSTOM_PROPERTY_PREFIX = 'xiaoshouji_property_v1_';
const request = <T>(value: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error);
});

export function decodeCustomProperty(row: { data: string } | undefined): HousingProperty | undefined {
    if (!row) return undefined;
    const value = JSON.parse(row.data) as Partial<HousingProperty>;
    if (!value.id || !value.name || !value.city || !value.area || typeof value.description !== 'string'
        || typeof value.priceCents !== 'number' || !Number.isSafeInteger(value.priceCents) || value.priceCents < 1) {
        throw new Error('房源记录损坏');
    }
    return { ...value, custom: true } as HousingProperty;
}

export async function listCustomProperties(): Promise<HousingProperty[]> {
    const db = await openDB();
    const rows = await request<{ id: string; data: string }[]>(db.transaction('assets').objectStore('assets')
        .getAll(IDBKeyRange.bound(CUSTOM_PROPERTY_PREFIX, CUSTOM_PROPERTY_PREFIX + '\uffff')));
    return rows.map(decodeCustomProperty).filter((property): property is HousingProperty => !!property)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export async function findProperty(propertyId: string): Promise<HousingProperty | undefined> {
    return PROPERTY_CATALOG.find(item => item.id === propertyId)
        ?? (await listCustomProperties()).find(item => item.id === propertyId);
}
