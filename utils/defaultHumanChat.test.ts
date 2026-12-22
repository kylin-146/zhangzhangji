import { describe, expect, it } from 'vitest';
import { ContextBuilder } from './context';
import type { CharacterProfile, UserProfile } from '../types';

const user = { name: '我' } as UserProfile;
const char = { id: 'ordinary', name: '阿宁', systemPrompt: '' } as CharacterProfile;

describe('空人设角色的私聊兜底', () => {
    it('只在手机会话请求中使用普通用户基线，不写入角色资料', async () => {
        const chat = await ContextBuilder.buildCoreContext(char, user, false, undefined, undefined, { conversational: true });
        const other = await ContextBuilder.buildCoreContext(char, user);
        expect(chat).toContain('你是一个普通手机用户');
        expect(chat).not.toContain('你是一个温柔、拟人化的AI伴侣');
        expect(other).toContain('你是一个温柔、拟人化的AI伴侣');
        expect(char.systemPrompt).toBe('');
    });

    it('有明确人设时沿用原文，不覆盖角色表达', async () => {
        const chat = await ContextBuilder.buildCoreContext({ ...char, systemPrompt: '你说话很克制。' }, user, false, undefined, undefined, { conversational: true });
        expect(chat).toContain('你说话很克制。');
        expect(chat).not.toContain('你是一个普通手机用户');
    });
});
