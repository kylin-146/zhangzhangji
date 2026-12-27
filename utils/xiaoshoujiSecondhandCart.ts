import { openDB } from './db';

/** One saved collection of listing IDs in the current user's existing assets store. */
const CART_KEY = 'xiaoshouji_secondhand_cart_v1';
const resultOf = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});
const completionOf = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('购物车保存失败'));
    tx.onerror = () => reject(tx.error ?? new Error('购物车保存失败'));
});

export async function readSecondhandCart(): Promise<string[]> {
    const db = await openDB();
    const row = await resultOf<{ data: string } | undefined>(db.transaction('assets').objectStore('assets').get(CART_KEY));
    if (!row) return [];
    try {
        const ids: unknown = JSON.parse(row.data);
        return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0))] : [];
    } catch { return []; }
}

export async function saveSecondhandCart(ids: string[]): Promise<string[]> {
    const unique = [...new Set(ids.filter(id => typeof id === 'string' && id.length > 0))];
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const completed = completionOf(tx);
    tx.objectStore('assets').put({ id: CART_KEY, data: JSON.stringify(unique) });
    await completed;
    return unique;
}
