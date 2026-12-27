import { describe, expect, it } from 'vitest';
import { ChatPrompts } from './chatPrompts';

const user = { name: '我' } as any;
const promptFor = async (enabled: boolean) => ChatPrompts.buildSystemPromptParts(
    { id: `online-action-${enabled}`, name: '小雨', wechatExperienceSettings: { scene: { onlineAction: enabled } } } as any,
    user, [], [], [], [], undefined, undefined, undefined, undefined, undefined, undefined,
    { scene: 'chat.private' },
);
describe('微信线上动作描写', () => {
    it('旧角色保持纯文字限制', async () => {
        const parts = await promptFor(false);
        expect(parts.stable).toContain('严禁输出动作描写');
    });
    it('开启后允许少量动作而不改变线上聊天场景', async () => {
        const parts = await promptFor(true);
        expect(parts.stable).toContain('允许少量动作、神态或场景描写');
        expect(parts.stable).not.toContain('严禁输出动作描写');
    });
});
