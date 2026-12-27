import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCharacterResponsePrinciples } from './characterResponsePrinciples';

describe('角色身份边界', () => {
    it('回复末尾带身份钢印，明确其他角色不是当前用户', () => {
        const text = buildCharacterResponsePrinciples('小青', '小明');
        expect(text).toContain('对话身份边界');
        expect(text).toContain('小青');
        expect(text).toContain('小明');
        expect(text).toContain('其他角色都是独立的人');
        expect(text).toContain('不要把其他角色的名字、经历、称呼或关系当成当前用户的身份');
    });

    it('角色上下文和角色私聊提示都把其他角色与用户分开', () => {
        const context = readFileSync('utils/context.ts', 'utf8');
        expect(context).toContain('对话身份边界（必须遵守）');
        expect(context).toContain('资料中出现的其他角色都是独立的人');
        const roleChat = readFileSync('utils/relationshipChat.ts', 'utf8');
        expect(roleChat).toContain('是旁观者，不在对话里');
        expect(roleChat).toContain('本场私聊只有');
    });
});
