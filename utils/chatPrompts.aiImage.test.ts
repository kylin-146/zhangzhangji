import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatPrompts } from './chatPrompts';
import { emptyCardPoolModelSettings, saveCardPoolModelSettings } from './characterCardPool';
import { defaultRoleAppearance, saveRoleAppearance } from './roleAppearance';

const char = { id: 'prompt-image-role', name: '小雨' } as any;
const user = { name: '我' } as any;

describe('聊天提示词注入 AI 发图', () => {
    beforeEach(async () => {
        await saveCardPoolModelSettings({
            image: { endpoint: 'https://image.test', apiKey: 'sk-test', model: 'image-model' },
            video: { endpoint: '', apiKey: '', model: '' },
        });
        await saveRoleAppearance(char.id, { ...defaultRoleAppearance(), autoGenerate: true });
    });

    afterEach(async () => {
        await saveCardPoolModelSettings(emptyCardPoolModelSettings());
    });

    it('即时私聊提示词告诉角色可发图，并可主动发送', async () => {
        const parts = await ChatPrompts.buildSystemPromptParts(
            char, user, [], [], [], [], undefined, undefined, undefined, undefined, undefined, undefined, { aiImageChat: true },
        );
        expect(parts.stable).toContain('SEND_IMAGE');
        expect(parts.stable).toContain('SEND_IMAGE_AUTO');
    });

    it('非私聊路径不注入，但主动消息打包和即时对话回程也支持发图', async () => {
        const other = await ChatPrompts.buildSystemPromptParts(char, user, [], [], [], []);
        expect(other.stable).not.toContain('SEND_IMAGE');
        const packed = await ChatPrompts.buildSystemPromptParts(
            char, user, [], [], [], [], undefined, undefined, undefined, undefined, undefined, undefined, { forFirePack: true, aiImageChat: true },
        );
        expect(packed.stable).toContain('SEND_IMAGE');
        const worker = await ChatPrompts.buildSystemPromptParts(
            char, user, [], [], [], [], undefined, undefined, undefined, undefined, undefined, undefined, { timelyByWorker: true, aiImageChat: true },
        );
        expect(worker.stable).toContain('SEND_IMAGE');
    });
});
