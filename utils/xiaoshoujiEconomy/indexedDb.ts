import type { EconomyReader, EconomyRecord, EconomyStore, EconomyTransaction } from './store.ts';

export const ECONOMY_STORE_NAME = 'xiaoshouji_economy';

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Economy transaction aborted'));
    });
}

/** The caller registers the store with keyPath `id` and binds `openDatabase` to a user space. */
export function createIndexedDbEconomyStore(
    openDatabase: () => IDBDatabase | Promise<IDBDatabase>,
    storeName = ECONOMY_STORE_NAME,
): EconomyStore {
    async function run<T>(
        mode: 'readonly' | 'readwrite',
        work: (access: EconomyTransaction) => Promise<T>,
    ): Promise<T> {
        const db = await openDatabase();
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const done = transactionDone(tx);
        void done.catch(() => {});
        const access: EconomyReader = {
            get: (id) => requestResult<EconomyRecord | undefined>(store.get(id)),
            scan: (after, through, limit) => requestResult<EconomyRecord[]>(
                store.getAll(IDBKeyRange.bound(after, through, true), limit),
            ),
        };
        try {
            const result = await work({
                ...access,
                async add(record) { await requestResult(store.add(record)); },
                async put(record) { await requestResult(store.put(record)); },
            });
            await done;
            return result;
        } catch (error) {
            try { tx.abort(); } catch { /* IndexedDB may have aborted already. */ }
            await done.catch(() => {});
            throw error;
        }
    }

    return {
        read: (work) => run('readonly', work),
        transaction: (work) => run('readwrite', work),
    };
}
