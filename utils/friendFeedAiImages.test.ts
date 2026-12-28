import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CharacterProfile, UserProfile } from '../types';

vi.mock('./file', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./file')>();
    return { ...actual, processImageToBlob: vi.fn(async (blob: Blob) => blob) };
});
vi.mock('./blobRef', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./blobRef')>();
    return { ...actual, putImageBlob: vi.fn(async () => 'blobref:feed-image') };
});

import { DB } from './db';
import { ensurePublicFriendFeed, readFriendFeed } from './friendFeed';
import { landFriendFeedEmotionAction, prepareFriendFeedEmotionTask } from './friendFeedEmotion';
import { emptyCardPoolModelSettings, saveCardPoolModelSettings } from './characterCardPool';
import { defaultRoleAppearance, saveRoleAppearance } from './roleAppearance';

const a = { id: 'feed-image-a', name: '阿青', memories: [] } as unknown as CharacterProfile;
const cards = [{
    caption: '杯子里的下午',
    description: '半杯冰水放在窗台上，杯壁凝着水珠。阳光在木桌上留下一个晃动的光圈。',
}];

beforeEach(async () => {
    vi.restoreAllMocks();
    await DB.deleteDB();
    localStorage.clear();
    await DB.saveCharacter(a);
    await DB.saveUserProfile({ name: '小雨' } as UserProfile);
    await ensurePublicFriendFeed();
    await saveCardPoolModelSettings({
        image: { endpoint: 'https://image.test', apiKey: 'sk-test', model: 'image-model' },
        video: { endpoint: '', apiKey: '', model: '' },
    });
    await saveRoleAppearance(a.id, defaultRoleAppearance());
    vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes('/images/generations')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({ data: [{ url: 'https://image.test/result.png' }] }),
            };
        }
        return {
            ok: true,
            status: 200,
            blob: async () => new Blob(['image-bytes'], { type: 'image/png' }),
        };
    }));
});

afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await saveCardPoolModelSettings(emptyCardPoolModelSettings());
});

it('把 AI 朋友圈动态的 imageCards 生成为真实本地图片，并替换文字配图卡', async () => {
    const task = (await prepareFriendFeedEmotionTask(a.id, () => 0))!;
    expect(task.prompt).toContain('imageCards');
    expect(await landFriendFeedEmotionAction(a.id, {
        requestId: task.id,
        kind: 'post',
        text: '',
        imageCards: cards,
    }, 'emotion')).toBe(true);

    const post = (await readFriendFeed()).posts[0];
    expect(post.imageCards).toBeUndefined();
    expect(post.images).toHaveLength(1);
    expect(post.images?.[0]).toMatchObject({
        url: 'blobref:feed-image',
        thumbnail: 'blobref:feed-image',
    });
}, 20000);

it('角色关闭主动生图时保留文字配图卡，不调用图片接口', async () => {
    await saveRoleAppearance(a.id, { ...defaultRoleAppearance(), autoGenerate: false });
    const task = (await prepareFriendFeedEmotionTask(a.id, () => 0))!;
    expect(await landFriendFeedEmotionAction(a.id, {
        requestId: task.id,
        kind: 'post',
        text: '',
        imageCards: cards,
    }, 'emotion')).toBe(true);

    const post = (await readFriendFeed()).posts[0];
    expect(post.images).toBeUndefined();
    expect(post.imageCards).toEqual(cards);
    expect(vi.mocked(fetch)).not.toHaveBeenCalledWith(expect.stringContaining('/images/generations'), expect.anything());
}, 20000);

it('关闭「朋友圈也生图」时只保留文字配图卡，聊天生图开关不受影响', async () => {
    await saveRoleAppearance(a.id, { ...defaultRoleAppearance(), autoGenerate: true, momentsAutoGenerate: false });
    const task = (await prepareFriendFeedEmotionTask(a.id, () => 0))!;
    expect(await landFriendFeedEmotionAction(a.id, {
        requestId: task.id,
        kind: 'post',
        text: '',
        imageCards: cards,
    }, 'emotion')).toBe(true);
    const post = (await readFriendFeed()).posts[0];
    expect(post.images).toBeUndefined();
    expect(post.imageCards).toEqual(cards);
    expect(vi.mocked(fetch)).not.toHaveBeenCalledWith(expect.stringContaining('/images/generations'), expect.anything());
}, 20000);
