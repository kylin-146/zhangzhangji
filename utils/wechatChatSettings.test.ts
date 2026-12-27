import { describe, expect, it } from 'vitest';
import { buildWeChatOutputInstruction, resolveWeChatChatSettings, typingSpeedScale, autoReplyDelayMs } from './wechatChatSettings';

describe('微信聊天输出设定', () => {
    it('未开启句数约束时不注入提示词；开启后生成最少/最多句数要求', () => {
        expect(buildWeChatOutputInstruction(undefined)).toBe('');
        const instruction = buildWeChatOutputInstruction({ minReplySentencesEnabled: true, minReplySentences: 2, maxReplySentencesEnabled: true, maxReplySentences: 5 });
        expect(instruction).toContain('至少 2 句');
        expect(instruction).toContain('最多 5 句');
    });

    it('最多句数不会小于最少句数，打字速度和自动回复延迟有边界', () => {
        const settings = resolveWeChatChatSettings({ minReplySentencesEnabled: true, minReplySentences: 8, maxReplySentencesEnabled: true, maxReplySentences: 3, typingSpeedCustom: true, typingSpeedScale: 9, autoReplyDelaySeconds: 999 });
        expect(settings.maxReplySentences).toBe(8);
        expect(settings.typingSpeedScale).toBe(2);
        expect(settings.autoReplyDelaySeconds).toBe(120);
        expect(typingSpeedScale({ typingSpeedCustom: false, typingSpeedScale: 2 })).toBe(1);
        expect(autoReplyDelayMs({ autoReplyDelaySeconds: 5 })).toBe(5000);
    });
});
