import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../file', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../file')>();
    return { ...actual, processImageToBlob: vi.fn(async (blob: Blob) => blob) };
});
vi.mock('../blobRef', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../blobRef')>();
    return { ...actual, putImageBlob: vi.fn(async () => 'blobref:group-image') };
});

import { dispatchMemberActions, type DispatchContext } from './dispatch';
import { DB } from '../db';
import { emptyCardPoolModelSettings, saveCardPoolModelSettings } from '../characterCardPool';
import { defaultRoleAppearance, saveRoleAppearance } from '../roleAppearance';

const groupId = 'g-ai-image';
const charId = 'c-ai-image';

function makeCtx(): DispatchContext {
    return {
        groupId,
        memberIds: [charId],
        characters: [{ id: charId, name: '小雨' }] as any,
        emojis: [],
        categories: [],
        refresh: async () => {},
        addToast: vi.fn(),
        userName: '我',
        instant: true,
    };
}

describe('群聊 AI 发图派发', () => {
    beforeEach(async () => {
        await saveCardPoolModelSettings({
            image: { endpoint: 'https://image.test', apiKey: 'sk-test', model: 'image-model' },
            video: { endpoint: '', apiKey: '', model: '' },
        });
        await saveRoleAppearance(charId, { ...defaultRoleAppearance(), autoGenerate: false });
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

    it('剥掉发图标签，在正文之后保存一张群图片消息', async () => {
        const save = vi.spyOn(DB, 'saveMessage').mockResolvedValue(1 as any);
        await dispatchMemberActions([
            { charId, content: '图片来了\n[[SEND_IMAGE: 傍晚的街]]' },
        ], makeCtx());
        expect(save.mock.calls.map(([message]) => [message.type, message.content])).toEqual([
            ['text', '图片来了'],
            ['image', 'blobref:group-image'],
        ]);
        expect(save.mock.calls[1][0]).toMatchObject({
            charId,
            groupId,
            metadata: { aiImage: { source: 'group', intent: 'requested', local: true } },
        });
    }, 20000);

    it('未开启主动发图的角色不会把 SEND_IMAGE_AUTO 发出去', async () => {
        const save = vi.spyOn(DB, 'saveMessage').mockResolvedValue(1 as any);
        const toast = vi.fn();
        await dispatchMemberActions([
            { charId, content: '[[SEND_IMAGE_AUTO: 月亮下的小巷]]' },
        ], { ...makeCtx(), addToast: toast });
        expect(save).not.toHaveBeenCalled();
        expect(toast).not.toHaveBeenCalled();
    }, 20000);
});
