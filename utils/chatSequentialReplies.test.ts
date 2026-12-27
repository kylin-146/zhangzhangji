import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('私聊逐条显示', () => {
    it('私聊关闭流式直出预览，完成后按逐条延迟落库', () => {
        const chat = readFileSync('apps/Chat.tsx', 'utf8');
        const hook = readFileSync('hooks/useChatAI.ts', 'utf8');
        expect(chat).toMatch(/sequentialReplies:\s*true/);
        expect(hook).toContain('sequentialReplies ? false');
    });
});
