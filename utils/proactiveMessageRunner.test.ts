import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';

vi.mock('./awayMessage', () => ({ runLocalProactiveTurn: vi.fn() }));
vi.mock('./db', () => ({ DB: { getRecentMessagesByCharId: vi.fn() } }));
vi.mock('./companion/presence', () => ({ isCompanionPresent: () => false }));
vi.mock('./characterApi', () => ({ resolveDialogueApi: () => ({ baseUrl: 'https://api.invalid/v1', apiKey: 'k', model: 'm' }) }));

import { runLocalProactiveMessages, resetLocalProactiveMessagesForTests } from './proactiveMessageRunner';
import { runLocalProactiveTurn } from './awayMessage';
import { DB } from './db';

const char = (patch: Partial<CharacterProfile> = {}): CharacterProfile => ({
    id: 'c1', name: '小黎', avatar: '', description: '', memories: [], systemPrompt: '',
    proactiveMessage: { level: 'normal' }, ...patch,
} as CharacterProfile);

const deps = (characters: CharacterProfile[]) => ({
    getCharacters: () => characters,
    getApiConfig: () => ({ baseUrl: 'https://api.invalid/v1', apiKey: 'k', model: 'm' } as any),
    getUserProfile: () => ({ name: '用户' } as any),
    getGroups: () => [],
    getRealtimeConfig: () => ({ } as any),
    isBusyWith: () => false,
});

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T12:00:00+08:00'));
    vi.clearAllMocks();
    localStorage.clear();
    resetLocalProactiveMessagesForTests();
    vi.mocked(runLocalProactiveTurn).mockResolvedValue(true);
});
afterEach(() => { vi.useRealTimers(); });

describe('local proactive message runner', () => {
    it('runs a due character and passes the local proactive metadata and silent handling', async () => {
        vi.mocked(DB.getRecentMessagesByCharId).mockResolvedValue([{ id: 1, role: 'assistant', timestamp: Date.now() - 3 * 60 * 60_000 } as any]);
        await runLocalProactiveMessages(deps([char()]));
        expect(runLocalProactiveTurn).toHaveBeenCalledTimes(1);
        const [, turn] = vi.mocked(runLocalProactiveTurn).mock.calls[0];
        expect(turn.purpose).toBe('角色主动消息');
        expect(turn.meta).toMatchObject({ proactiveMessage: true });
        expect(turn.place('你好呀')).toHaveLength(1);
        expect(turn.place('[[SILENT]]')).toEqual([]);
        expect(turn.hint).toContain('你主动来找对方');
    });

    it('does not call again while the real-person check cooldown is active', async () => {
        vi.mocked(DB.getRecentMessagesByCharId).mockResolvedValue([{ id: 1, role: 'assistant', timestamp: Date.now() - 60 * 60_000 } as any]);
        localStorage.setItem('sully-proactive-message-check-v1:c1', String(Date.now()));
        await runLocalProactiveMessages(deps([char({ proactiveMessage: { realPersonMode: true } })]));
        expect(runLocalProactiveTurn).not.toHaveBeenCalled();
    });

    it('respects the daily limit and skips characters that are not configured', async () => {
        vi.mocked(DB.getRecentMessagesByCharId).mockResolvedValue([
            { id: 1, role: 'assistant', timestamp: Date.now() - 60 * 60_000, metadata: { proactiveMessage: true } },
            { id: 2, role: 'assistant', timestamp: Date.now() - 30 * 60_000, metadata: { proactiveMessage: true } },
        ] as any);
        await runLocalProactiveMessages(deps([char({ proactiveMessage: { limitEnabled: true, limitPerDay: 2 } })]));
        expect(runLocalProactiveTurn).not.toHaveBeenCalled();
        await runLocalProactiveMessages(deps([char({ proactiveMessage: undefined })]));
        expect(runLocalProactiveTurn).not.toHaveBeenCalled();
    });
});
