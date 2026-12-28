import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';

vi.mock('./safeApi', async importOriginal => ({
    ...await importOriginal<typeof import('./safeApi')>(),
    safeFetchJson: vi.fn(),
}));

import { generateWeChatFriendReply } from './wechatFriendRequestAI';
import { safeFetchJson } from './safeApi';

const char = { id: 'c-ai', name: '陆砚辞', systemPrompt: '你慢热内敛，说话简短。', description: '古书店老板', avatar: '', memories: [] } as unknown as CharacterProfile;
const userProfile = { name: '小黎' } as any;
const apiConfig = { baseUrl: 'https://api.invalid/v1', apiKey: 'k', model: 'm' } as any;
const userMessage = { role: 'user' as const, text: '你好，我可以加你吗？', at: 1 };

afterEach(() => { vi.restoreAllMocks(); vi.mocked(safeFetchJson).mockReset(); });

describe('wechat friend request AI reply', () => {
    it('keeps a reply and accepts only when the character marks PASS', async () => {
        vi.mocked(safeFetchJson).mockResolvedValue({ choices: [{ message: { content: '嗯，帮你通过。\n[[PASS]]' } }] });
        const result = await generateWeChatFriendReply({ character: char, userProfile, apiConfig, thread: [userMessage] });
        expect(result.accepted).toBe(true);
        expect(result.reply).toBe('嗯，帮你通过。');
        const init = vi.mocked(safeFetchJson).mock.calls[0][1];
        expect(String(init.body)).toContain('陆砚辞');
        expect(String(init.body)).toContain('小黎');
    });

    it('stays pending when the character asks a question without PASS', async () => {
        vi.mocked(safeFetchJson).mockResolvedValue({ choices: [{ message: { content: '你是……？我们认识吗？' } }] });
        const result = await generateWeChatFriendReply({ character: char, userProfile, apiConfig, thread: [userMessage] });
        expect(result.accepted).toBe(false);
        expect(result.reply).toBe('你是……？我们认识吗？');
    });

    it('falls back to a local reply when no API is configured', async () => {
        const random = vi.spyOn(Math, 'random').mockReturnValue(0);
        const accepted = await generateWeChatFriendReply({ character: char, userProfile, apiConfig: { ...apiConfig, baseUrl: '' }, thread: [userMessage] });
        expect(accepted.accepted).toBe(true);
        expect(accepted.reply.length).toBeGreaterThan(0);
        random.mockReturnValue(0.99);
        const pending = await generateWeChatFriendReply({ character: char, userProfile, apiConfig: { ...apiConfig, baseUrl: '' }, thread: [userMessage] });
        expect(pending.accepted).toBe(false);
        expect(pending.reply.length).toBeGreaterThan(0);
        expect(safeFetchJson).not.toHaveBeenCalled();
    });
});
