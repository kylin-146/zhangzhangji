import { openDB } from './db';

export const FANWORK_PREFIX = 'xiaoshouji_fanwork_v1:';
export type FanworkAuthor = { kind: 'player' } | { kind: 'character'; characterId: string };
export interface FanworkComment {
    id: string;
    author: FanworkAuthor;
    name: string;
    text: string;
    createdAt: number;
}
export interface Fanwork {
    id: string;
    author: FanworkAuthor;
    authorName: string;
    characterId?: string;
    title: string;
    body: string;
    coverImage?: string;
    tags: string[];
    status: 'draft' | 'published';
    createdAt: number;
    updatedAt: number;
    publishedAt?: number;
    likedBy: string[];
    comments: FanworkComment[];
}

export const authorKey = (author: FanworkAuthor) => author.kind === 'player' ? 'player' : `character:${author.characterId}`;
const key = (id: string) => `${FANWORK_PREFIX}${id}`;
const range = () => IDBKeyRange.bound(FANWORK_PREFIX, `${FANWORK_PREFIX}\uffff`);

function parse(row: { id: string; data: string } | undefined): Fanwork | null {
    if (!row) return null;
    try {
        const value = JSON.parse(row.data) as Fanwork;
        if (value.id && typeof value.title === 'string' && typeof value.body === 'string' && value.author && (value.status === 'draft' || value.status === 'published')) {
            return { ...value, tags: Array.isArray(value.tags) ? value.tags : [], likedBy: Array.isArray(value.likedBy) ? value.likedBy : [], comments: Array.isArray(value.comments) ? value.comments : [] };
        }
    } catch { /* malformed legacy record is ignored, never overwritten by a list read */ }
    return null;
}

export async function listFanworks(): Promise<Fanwork[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('assets', 'readonly');
        const request = tx.objectStore('assets').getAll(range());
        request.onsuccess = () => resolve((request.result as { id: string; data: string }[]).map(parse).filter((work): work is Fanwork => !!work).sort((a, b) => b.updatedAt - a.updatedAt));
        request.onerror = () => reject(request.error);
        tx.onabort = () => reject(tx.error || new Error('作品读取失败'));
    });
}

/** Each mutation reads and writes one row in the same IndexedDB transaction. */
async function mutate(id: string, change: (previous: Fanwork | null) => Fanwork | null): Promise<Fanwork | null> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('assets', 'readwrite');
        const store = tx.objectStore('assets');
        let result: Fanwork | null = null;
        const request = store.get(key(id));
        request.onsuccess = () => {
            try {
                result = change(parse(request.result));
                if (result) store.put({ id: key(id), data: JSON.stringify(result) });
                else store.delete(key(id));
            } catch (error) { tx.abort(); reject(error); }
        };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error('作品保存失败'));
        tx.onabort = () => reject(tx.error || new Error('作品保存失败'));
    });
}

export async function saveFanwork(input: Pick<Fanwork, 'title' | 'body' | 'coverImage' | 'tags' | 'author' | 'authorName' | 'characterId'>, status: Fanwork['status'], id?: string): Promise<Fanwork> {
    const title = input.title.trim().slice(0, 100);
    const body = input.body.trim().slice(0, 30000);
    if (status === 'published' && (!title || !body)) throw new Error('请填写标题和正文');
    if (status === 'published' && input.characterId === undefined) throw new Error('请选择作品所属角色');
    const workId = id || crypto.randomUUID();
    const saved = await mutate(workId, previous => {
        if (id && !previous) throw new Error('作品已不存在');
        if (previous && authorKey(previous.author) !== authorKey(input.author)) throw new Error('只能编辑自己的作品');
        const now = Date.now();
        return {
            id: workId, title, body, ...(input.coverImage?.trim() ? { coverImage: input.coverImage.trim() } : {}), tags: input.tags.map(tag => tag.trim().slice(0, 24)).filter(Boolean).slice(0, 8),
            author: input.author, authorName: input.authorName, characterId: input.characterId,
            status, createdAt: previous?.createdAt ?? now, updatedAt: now,
            publishedAt: status === 'published' ? (previous?.publishedAt ?? now) : undefined,
            likedBy: previous?.likedBy ?? [], comments: previous?.comments ?? [],
        };
    });
    return saved!;
}

export async function toggleFanworkLike(id: string, author: FanworkAuthor): Promise<Fanwork> {
    const updated = await mutate(id, previous => {
        if (!previous || previous.status !== 'published') throw new Error('作品已不可互动');
        const actor = authorKey(author);
        const likedBy = previous.likedBy.includes(actor) ? previous.likedBy.filter(key => key !== actor) : [...previous.likedBy, actor];
        return { ...previous, likedBy };
    });
    return updated!;
}

export async function commentFanwork(id: string, author: FanworkAuthor, name: string, text: string): Promise<Fanwork> {
    const content = text.trim().slice(0, 1000);
    if (!content) throw new Error('请填写评论');
    const updated = await mutate(id, previous => {
        if (!previous || previous.status !== 'published') throw new Error('作品已不可互动');
        return { ...previous, comments: [...previous.comments, { id: crypto.randomUUID(), author, name, text: content, createdAt: Date.now() }] };
    });
    return updated!;
}

export async function deleteFanwork(id: string, author: FanworkAuthor): Promise<void> {
    await mutate(id, previous => {
        if (!previous || authorKey(previous.author) !== authorKey(author)) throw new Error('只能删除自己的作品');
        return null;
    });
}
