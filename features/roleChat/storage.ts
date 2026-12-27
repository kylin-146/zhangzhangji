import type { RoleChatAdapters, RoleChatHistory, RoleChatMessage, RoleChatPair } from './role-chat.mjs';

export const ROLE_CHAT_ASSET_PREFIX = 'role_chat_history_v1_';

type Snapshot = { version: 1; revision: string; messages: RoleChatMessage[]; updatedAt?: number };

function assetId(pair: RoleChatPair): string {
    const ids = [pair.firstId, pair.secondId].sort();
    if (!ids[0] || ids[0] === ids[1]) throw new Error('请选择两个不同的角色');
    return ROLE_CHAT_ASSET_PREFIX + JSON.stringify(ids);
}

function decode(row: { data: string } | undefined, pair: RoleChatPair): RoleChatHistory {
    if (!row) return { revision: null, messages: [] };
    const data: Snapshot = JSON.parse(row.data);
    if (data?.version !== 1 || typeof data.revision !== 'string' || !data.revision || !Array.isArray(data.messages)
        || data.messages.some(message => !message || typeof message.text !== 'string' || !message.text.trim()
            || (message.speakerId !== pair.firstId && message.speakerId !== pair.secondId))) {
        throw new Error('角色私聊记录无法读取');
    }
    return { revision: data.revision, messages: data.messages };
}

/** Remap compound IDs and participants without rewriting dialogue prose. */
export function remapRoleChatHistoryAsset(row: { id: string; data: string }, remap: (id: string) => string) {
    const value: unknown = JSON.parse(row.id.slice(ROLE_CHAT_ASSET_PREFIX.length));
    if (!Array.isArray(value) || value.length !== 2 || value.some(id => typeof id !== 'string')) {
        throw new Error('角色私聊备份中的会话编号无效');
    }
    const pair = { firstId: value[0] as string, secondId: value[1] as string };
    const snapshot = decode(row, pair);
    const id = assetId({ firstId: remap(pair.firstId), secondId: remap(pair.secondId) });
    const data = JSON.stringify({ version: 1, revision: snapshot.revision,
        messages: snapshot.messages.map(message => ({ ...message, speakerId: remap(message.speakerId) })) });
    return { ...row, id, data };
}

/**
 * Create the pair's empty history if it does not exist yet. This lets a pair selected from
 * WeChat show up in the chat list before the first model round (or when the model is not configured).
 * Returns true only when a new record was written.
 */
export async function ensureRoleChatPairHistory(
    openDatabase: () => Promise<IDBDatabase>,
    pair: RoleChatPair,
): Promise<boolean> {
    const storage = createRoleChatStorage(openDatabase);
    const controller = new AbortController();
    const result = await storage.save({
        pair,
        storageKey: '',
        expectedRevision: null,
        append: [],
        signal: controller.signal,
    });
    return result.ok;
}

/** One database per user space. A pair uses one record regardless of display order. */
export function createRoleChatStorage(openDatabase: () => Promise<IDBDatabase>): Pick<RoleChatAdapters, 'load' | 'save'> {
    const transact = async <T>(mode: IDBTransactionMode, pair: RoleChatPair, signal: AbortSignal,
        apply: (current: RoleChatHistory, store: IDBObjectStore, id: string) => T): Promise<T> => {
        const id = assetId(pair);
        signal.throwIfAborted();
        const db = await openDatabase();
        signal.throwIfAborted();
        return new Promise<T>((resolve, reject) => {
            const tx = db.transaction('assets', mode);
            const store = tx.objectStore('assets');
            const get = store.get(id);
            let result: T;
            let failure: unknown;
            const abort = () => {
                try { tx.abort(); } catch { /* The transaction has already settled. */ }
            };
            signal.addEventListener('abort', abort, { once: true });
            tx.oncomplete = () => {
                signal.removeEventListener('abort', abort);
                resolve(result);
            };
            tx.onabort = () => {
                signal.removeEventListener('abort', abort);
                reject(failure ?? signal.reason ?? tx.error ?? new Error('角色私聊存档已中止'));
            };
            get.onsuccess = () => {
                try {
                    signal.throwIfAborted();
                    result = apply(decode(get.result, pair), store, id);
                } catch (error) {
                    failure = error;
                    abort();
                }
            };
        });
    };
    return {
        load: ({ pair, signal }) => transact('readonly', pair, signal, current => current),
        save: ({ pair, signal, expectedRevision, append }) => transact('readwrite', pair, signal, (current, store, id) => {
            if (current.revision !== expectedRevision) return { ok: false };
            const revision = crypto.randomUUID();
            // updatedAt is for the merged WeChat conversation list (sorting and timestamps).
            // The dialogue engine only reads revision/messages, so these extra fields do not enter prompts.
            const snapshot: Snapshot = { version: 1, revision, messages: [...current.messages, ...append], updatedAt: Date.now() };
            store.put({ id, data: JSON.stringify(snapshot) });
            return { ok: true, revision };
        }),
    };
}
