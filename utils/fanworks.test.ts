import { beforeAll, afterAll, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';

const factory = new IDBFactory();
let database: IDBDatabase;
vi.mock('./db', () => ({ openDB: async () => database }));
import { authorKey, commentFanwork, deleteFanwork, listFanworks, saveFanwork, toggleFanworkLike } from './fanworks';
import { categoryOfAssetKey } from './storageStats';

beforeAll(async () => {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory.open('fanwork-test', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('assets', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
});
afterAll(() => database.close());
const player = { kind: 'player' } as const;
const character = { kind: 'character', characterId: 'alice' } as const;
const input = { title: '初见', body: '第一章', tags: ['原创'], author: player, authorName: '我', characterId: 'alice' };

it('草稿发布、喜欢和评论在同一用户空间中持久化，且存储用量归入同人创作', async () => {
    const draft = await saveFanwork({ ...input, body: '' }, 'draft');
    expect(draft.status).toBe('draft');
    expect((await listFanworks()).map(work => work.id)).toContain(draft.id);
    expect(categoryOfAssetKey(`xiaoshouji_fanwork_v1:${draft.id}`)).toBe('fanworks');
    const published = await saveFanwork(input, 'published', draft.id);
    expect(published.createdAt).toBe(draft.createdAt);
    expect((await toggleFanworkLike(draft.id, character)).likedBy).toEqual([authorKey(character)]);
    expect((await commentFanwork(draft.id, player, '我', '继续写')).comments[0].text).toBe('继续写');
    await expect(deleteFanwork(draft.id, character)).rejects.toThrow('只能删除自己的作品');
    await deleteFanwork(draft.id, player);
    expect(await listFanworks()).toEqual([]);
});

it('空白公开作品及跨身份改写不能覆盖原草稿', async () => {
    await expect(saveFanwork({ ...input, title: '' }, 'published')).rejects.toThrow('请填写');
    const own = await saveFanwork(input, 'draft');
    await expect(saveFanwork({ ...input, author: character }, 'published', own.id)).rejects.toThrow('只能编辑自己的作品');
    expect((await listFanworks()).find(work => work.id === own.id)?.status).toBe('draft');
});
