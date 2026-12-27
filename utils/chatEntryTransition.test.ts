import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('聊天进入流程', () => {
    it('不在进入聊天时插入角色入场遮罩，点击后直接进入会话', () => {
        const source = readFileSync('apps/Chat.tsx', 'utf8');
        expect(source).not.toContain('CharacterEntryTransition');
        expect(source).not.toContain('showEntry');
    });
});
