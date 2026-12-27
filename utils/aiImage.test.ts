import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./file', () => ({
    processImageToBlob: vi.fn(async (blob: Blob) => blob),
}));
vi.mock('./blobRef', () => ({
    putImageBlob: vi.fn(async () => 'blobref:test-image'),
}));

import { DB } from './db';
import {
    AI_IMAGE_USAGE_PREFIX,
    buildAiImageInstruction,
    explicitAiImageRequestFromUser,
    extractAiImageTags,
    generateAiImageForCharacter,
    getAiImageInstructionForGroup,
    readAiImagePolicy,
} from './aiImage';
import {
    emptyCardPoolModelSettings,
    saveCardPoolModelSettings,
} from './characterCardPool';
import { defaultRoleAppearance, saveRoleAppearance } from './roleAppearance';

const imageConfig = { endpoint: 'https://image.test', apiKey: 'sk-test', model: 'image-model' };
const character = { id: 'ai-image-role', name: '小雨', description: '喜欢拍照的女孩' };

describe('AI 发图标签与提示词', () => {
    it('摘出主动/被动发图标签并从正文删除，描述保留顺序', () => {
        const raw = '先看这个\n[[SEND_IMAGE: 窗边的猫]]\n还有这个\n[[SEND_IMAGE_AUTO: 月亮下的小巷]]\n结束';
        const result = extractAiImageTags(raw);
        expect(result.text).not.toContain('SEND_IMAGE');
        expect(result.text).toContain('先看这个');
        expect(result.text).toContain('结束');
        expect(result.requests).toEqual([
            { intent: 'requested', prompt: '窗边的猫' },
            { intent: 'proactive', prompt: '月亮下的小巷' },
        ]);
    });

    it('空描述不产生发图请求', () => {
        expect(extractAiImageTags('[[SEND_IMAGE:   ]]').requests).toEqual([]);
    });

    it('没有配置生图模型时不注入任何发图说明', () => {
        expect(buildAiImageInstruction({ available: false, proactive: true })).toBe('');
    });

    it('主动开关关闭时只给被动发图，不出现 ACTIVE 标签', () => {
        const text = buildAiImageInstruction({ available: true, proactive: false });
        expect(text).toContain('[[SEND_IMAGE:');
        expect(text).not.toContain('SEND_IMAGE_AUTO');
    });

    it('群聊按角色名列出可主动发图的成员', () => {
        const text = buildAiImageInstruction({ available: true, proactive: ['小雨', '阿青'], context: 'group' });
        expect(text).toContain('小雨、阿青');
        expect(text).toContain('[[SEND_IMAGE_AUTO:');
    });

    it('明确索要图片时识别兜底请求，否定句和普通提到图片不误触发', () => {
        expect(explicitAiImageRequestFromUser('给我发张图，窗边的猫')).toBe('给我发张图，窗边的猫');
        expect(explicitAiImageRequestFromUser('画一张海边的自拍')).toBe('画一张海边的自拍');
        expect(explicitAiImageRequestFromUser('不要发图，我们聊聊别的')).toBeNull();
        expect(explicitAiImageRequestFromUser('这张图片里的颜色真好看')).toBeNull();
    });
});

describe('AI 发图权限与发送', () => {
    beforeEach(async () => {
        await saveCardPoolModelSettings(emptyCardPoolModelSettings());
        await saveRoleAppearance(character.id, defaultRoleAppearance());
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

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    async function configure(roleId: string, appearance: { autoGenerate?: boolean; dailyLimit?: number } = {}) {
        await saveCardPoolModelSettings({ image: imageConfig, video: { endpoint: '', apiKey: '', model: '' } });
        await saveRoleAppearance(roleId, {
            ...defaultRoleAppearance(),
            autoGenerate: appearance.autoGenerate === true,
            dailyLimit: appearance.dailyLimit ?? 0,
        });
    }

    it('没有图片模型时给出 absence 状态，不发起请求', async () => {
        const policy = await readAiImagePolicy(character.id);
        expect(policy.available).toBe(false);
        const result = await generateAiImageForCharacter({
            character,
            scene: '窗边的猫',
            intent: 'requested',
            allowRemote: true,
        });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.reason).toBe('no-image-model');
    });

    it('被动发图不需要打开主动开关，并生成本地图片与计数', async () => {
        const roleId = 'ai-image-requested';
        const role = { ...character, id: roleId };
        await configure(roleId, { autoGenerate: false });
        const policy = await readAiImagePolicy(roleId);
        expect(policy).toEqual({ available: true, proactiveAllowed: false });
        const result = await generateAiImageForCharacter({
            character: role,
            scene: '窗边的猫',
            intent: 'requested',
            allowRemote: true,
        });
        expect(result).toMatchObject({ ok: true, content: 'blobref:test-image', local: true });
        const usage = JSON.parse(await DB.getAsset(`${AI_IMAGE_USAGE_PREFIX}${roleId}`) || '{}');
        expect(usage.count).toBe(1);
    });

    it('群聊提示词只把开启了自动生图的成员列为可主动发图', async () => {
        const onId = 'ai-image-group-on';
        const offId = 'ai-image-group-off';
        await configure(onId, { autoGenerate: true });
        await configure(offId, { autoGenerate: false });
        const text = await getAiImageInstructionForGroup([
            { id: onId, name: '小雨' },
            { id: offId, name: '阿青' },
        ]);
        expect(text).toContain('小雨');
        expect(text).not.toContain('阿青');
        expect(text).toContain('SEND_IMAGE_AUTO');
    });

    it('主动发图在角色未开启自动生图时直接拒绝', async () => {
        const roleId = 'ai-image-proactive-off';
        const role = { ...character, id: roleId };
        await configure(roleId, { autoGenerate: false });
        const result = await generateAiImageForCharacter({
            character: role,
            scene: '月亮下的小巷',
            intent: 'proactive',
            allowRemote: true,
        });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.reason).toBe('proactive-disabled');
    });

    it('每日生图上限会阻止继续请求', async () => {
        const roleId = 'ai-image-daily-limit';
        const role = { ...character, id: roleId };
        await configure(roleId, { autoGenerate: true, dailyLimit: 1 });
        const first = await generateAiImageForCharacter({
            character: role,
            scene: '第一张',
            intent: 'requested',
            allowRemote: true,
        });
        expect(first.ok).toBe(true);
        const second = await generateAiImageForCharacter({
            character: role,
            scene: '第二张',
            intent: 'requested',
            allowRemote: true,
        });
        expect(second.ok).toBe(false);
        if (!second.ok) expect(second.reason).toBe('daily-limit');
    });
});
