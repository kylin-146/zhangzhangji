import { afterAll, beforeAll, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createRoleChatStorage, ensureRoleChatPairHistory, ROLE_CHAT_ASSET_PREFIX } from './storage';
import { createRoleChatSession } from './role-chat.mjs';
import { exportActivityTextAsset } from '../../utils/activityBackup';

const factory = new IDBFactory();
const open = (name: string) => new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('assets', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});
let db: IDBDatabase;
let other: IDBDatabase;
beforeAll(async () => { [db, other] = await Promise.all([open('one'), open('two')]); });
afterAll(() => { db.close(); other.close(); });

const request = (firstId: string, secondId: string) => ({
    pair: { firstId, secondId }, storageKey: 'supplied-by-session', signal: new AbortController().signal,
});

it('commits a complete round atomically, rejects a competing revision and loads both display orders', async () => {
    const storage = createRoleChatStorage(async () => db);
    const ab = request('a', 'b');
    const append = [{ speakerId: 'a', text: '早' }, { speakerId: 'b', text: '早上好' }];
    const results = await Promise.all([storage.save({ ...ab, expectedRevision: null, append }),
        storage.save({ ...request('b', 'a'), expectedRevision: null, append })]);
    const winner = results.find(result => result.ok);
    expect(results.filter(result => result.ok)).toHaveLength(1);
    const history = await storage.load(request('b', 'a'));
    expect(history).toEqual({ revision: winner?.ok && winner.revision, messages: append });
    expect(await createRoleChatStorage(async () => other).load(ab)).toEqual({ revision: null, messages: [] });
    expect(await storage.load(request('a', 'c'))).toEqual({ revision: null, messages: [] });
    const id = ROLE_CHAT_ASSET_PREFIX + JSON.stringify(['a', 'b']);
    const row = await new Promise<{ id: string; data: string }>(resolve => {
        const get = db.transaction('assets').objectStore('assets').get(id);
        get.onsuccess = () => resolve(get.result);
    });
    expect(exportActivityTextAsset(row)).toEqual(row);
});

it('A11 一次提交的一轮在会话重启后按任一展示顺序恢复，内存大纲与续聊开关不随存档恢复', async () => {
    const storage = createRoleChatStorage(async () => db);
    const generated: string[] = [];
    const session = createRoleChatSession({
        ...storage, spaceId: 'default', autoDelayMs: 10,
        generate: async ({ pair }) => {
            generated.push(pair.firstId);
            return [{ speakerId: pair.firstId, text: '第一句' }, { speakerId: pair.secondId, text: '第二句' }];
        },
    });
    try {
        await session.selectPair('e', 'f');
        session.setDirection('只在这会话里的大纲');
        expect(await session.continueOnce()).toBe(true);
        expect(generated).toEqual(['e']);
    } finally {
        session.dispose();
    }

    const restarted = createRoleChatSession({
        ...storage, spaceId: 'default', autoDelayMs: 10,
        generate: async () => { throw new Error('重启后不应主动生成'); },
    });
    try {
        expect(await restarted.selectPair('f', 'e')).toBe(true);
        expect(restarted.getState()).toMatchObject({
            pair: { firstId: 'f', secondId: 'e' },
            phase: 'ready',
            direction: '',
            autoContinue: false,
            error: null,
            messages: [
                { speakerId: 'e', text: '第一句' },
                { speakerId: 'f', text: '第二句' },
            ],
        });
    } finally {
        restarted.dispose();
    }
});

it('creates one empty pair record for the WeChat list and leaves existing history untouched', async () => {
    const pair = { firstId: 'g', secondId: 'h' };
    const req = request(pair.firstId, pair.secondId);
    const open = async () => db;
    expect(await ensureRoleChatPairHistory(open, pair)).toBe(true);
    const created = await createRoleChatStorage(open).load(req);
    expect(created.revision).toBeTruthy();
    expect(created.messages).toEqual([]);
    expect(await ensureRoleChatPairHistory(open, pair)).toBe(false);
    const saved = await createRoleChatStorage(open).save({
        ...req, expectedRevision: created.revision,
        append: [{ speakerId: 'g', text: '早' }, { speakerId: 'h', text: '早' }],
    });
    expect(saved.ok).toBe(true);
    expect(await ensureRoleChatPairHistory(open, pair)).toBe(false);
    expect((await createRoleChatStorage(open).load(req)).messages).toEqual([
        { speakerId: 'g', text: '早' }, { speakerId: 'h', text: '早' },
    ]);
});

it('does not save if the session has been aborted', async () => {
    const storage = createRoleChatStorage(async () => db);
    const pair = request('c', 'd');
    const controller = new AbortController();
    const saving = storage.save({ ...pair, signal: controller.signal, expectedRevision: null,
        append: [{ speakerId: 'c', text: '你好' }, { speakerId: 'd', text: '你好' }] });
    controller.abort();
    await expect(saving).rejects.toMatchObject({ name: 'AbortError' });
    expect(await storage.load(pair)).toEqual({ revision: null, messages: [] });
});
