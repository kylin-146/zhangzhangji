import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./file', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./file')>();
    return { ...actual, processImageToBlob: vi.fn(async (blob: Blob) => blob) };
});
vi.mock('./blobRef', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./blobRef')>();
    return { ...actual, putImageBlob: vi.fn(async () => 'blobref:ai-image') };
});

import { applyAssistantPostProcessing, type PostProcessCtx, type XhsCaches } from './applyAssistantPostProcessing';
import { DB } from './db';
import { emptyCardPoolModelSettings, saveCardPoolModelSettings } from './characterCardPool';
import { defaultRoleAppearance, saveRoleAppearance } from './roleAppearance';

function makeCtx(charId: string): PostProcessCtx {
    const xhsCaches: XhsCaches = {
        xsecTokenCache: new Map(),
        noteTitleCache: new Map(),
        commentUserIdCache: new Map(),
        commentAuthorNameCache: new Map(),
        commentParentIdCache: new Map(),
    };
    return {
        char: { id: charId, name: '测试角色' } as any,
        userProfile: { name: '我' } as any,
        emojis: [],
        contextMsgs: [],
        fullMessages: [],
        initialData: {},
        historyMsgCount: 0,
        xhsCaches,
        api: {
            baseUrl: 'http://localhost:0',
            headers: {},
            effectiveApi: { baseUrl: 'http://localhost:0', apiKey: '', model: 'test' },
        },
        hooks: {
            setMessages: vi.fn(),
            addToast: vi.fn(),
        },
    };
}

describe('私聊 AI 发图后处理', () => {
    beforeEach(() => {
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
        vi.unstubAllGlobals();
        await saveCardPoolModelSettings(emptyCardPoolModelSettings());
    });

    it('把模型输出的发图标签从正文移除，并在文字之后落一条图片消息', async () => {
        const charId = `ai-image-chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        await saveCardPoolModelSettings({
            image: { endpoint: 'https://image.test', apiKey: 'sk-test', model: 'image-model' },
            video: { endpoint: '', apiKey: '', model: '' },
        });
        await saveRoleAppearance(charId, { ...defaultRoleAppearance(), autoGenerate: false });
        const ctx = makeCtx(charId);

        await applyAssistantPostProcessing('看我画的\n[[SEND_IMAGE: 窗边的猫]]', ctx);

        const messages = await DB.getRecentMessagesByCharId(charId, 20);
        const assistant = messages.filter(message => message.role === 'assistant');
        expect(assistant.map(message => message.type)).toEqual(['text', 'image']);
        expect(assistant[0].content).toBe('看我画的');
        expect(assistant[0].content).not.toContain('SEND_IMAGE');
        expect(assistant[1].content).toBe('blobref:ai-image');
        expect(assistant[1].metadata?.aiImage).toMatchObject({ intent: 'requested', local: true });
    }, 20000);

    it('用户明确索要图片而聊天模型忘记输出标签时，按请求描述兜底生成一张', async () => {
        const charId = `ai-image-fallback-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        await saveCardPoolModelSettings({
            image: { endpoint: 'https://image.test', apiKey: 'sk-test', model: 'image-model' },
            video: { endpoint: '', apiKey: '', model: '' },
        });
        await saveRoleAppearance(charId, defaultRoleAppearance());
        const ctx = makeCtx(charId);
        ctx.contextMsgs = [{ charId, role: 'user', type: 'text', content: '给我发张图，窗边的猫', timestamp: Date.now() } as any];
        await applyAssistantPostProcessing('好的，发给你。', ctx);
        const messages = await DB.getRecentMessagesByCharId(charId, 20);
        const assistant = messages.filter(message => message.role === 'assistant');
        expect(assistant.map(message => message.type)).toEqual(['text', 'image']);
        expect(assistant[1].metadata?.aiImage).toMatchObject({ intent: 'requested' });
    }, 20000);
});
