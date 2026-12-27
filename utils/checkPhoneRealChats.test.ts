import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getRecentMessagesByCharId: vi.fn(),
    listAssetKeys: vi.fn(),
    getAsset: vi.fn(),
}));

vi.mock('./db', () => ({
    DB: {
        getRecentMessagesByCharId: mocks.getRecentMessagesByCharId,
        listAssetKeys: mocks.listAssetKeys,
        getAsset: mocks.getAsset,
    },
}));

import {
    CHECK_PHONE_REAL_CHAT_PREFIX,
    isCheckPhoneRealChatRecord,
    loadCheckPhoneRealChats,
    mergeCheckPhoneRealChats,
} from './checkPhoneRealChats';

const target = { id: 'a', name: '枕书', avatar: '', phoneState: { records: [], contacts: [] } } as any;
const other = { id: 'b', name: '陆砚辞', avatar: '' } as any;
const characters = [target, other];
const directMessages = [
    { id: 1, charId: 'a', role: 'assistant', type: 'text', content: '我到家了。', timestamp: 1000 },
    { id: 2, charId: 'a', role: 'user', type: 'text', content: '路上还好吗？', timestamp: 2000 },
];
const roleChatKey = 'role_chat_history_v1_["a","b"]';
const roleChatSnapshot = JSON.stringify({
    version: 1,
    revision: 'revision-1',
    updatedAt: 3000,
    messages: [
        { speakerId: 'a', text: '今晚一起吃饭吗？' },
        { speakerId: 'b', text: '好，老地方见。' },
    ],
});

beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRecentMessagesByCharId.mockImplementation(async (charId: string) =>
        charId === 'a' ? directMessages : []);
    mocks.listAssetKeys.mockResolvedValue([roleChatKey]);
    mocks.getAsset.mockResolvedValue(roleChatSnapshot);
});

describe('查手机真实私聊镜像', () => {
    it('机主手机里会出现和玩家的一定私聊以及角色间私聊', async () => {
        const records = await loadCheckPhoneRealChats('a', characters, '小明');

        const ownChat = records.find(record => record.id === `${CHECK_PHONE_REAL_CHAT_PREFIX}player:a`);
        const roleChat = records.find(record => record.id.includes('role:'));

        expect(ownChat).toMatchObject({
            type: 'chat',
            title: '小明',
            detail: '我: 我到家了。\n对方: 路上还好吗？',
            timestamp: 2000,
        });
        expect(roleChat).toMatchObject({
            type: 'chat',
            title: '陆砚辞',
            detail: '我: 今晚一起吃饭吗？\n对方: 好，老地方见。',
            timestamp: 3000,
        });
        expect(records.every(isCheckPhoneRealChatRecord)).toBe(true);
    });

    it('同一段角色私聊在双方手机里都能读到，内容一致、视角各自翻转', async () => {
        const aRecords = await loadCheckPhoneRealChats('a', characters, '小明');
        const bRecords = await loadCheckPhoneRealChats('b', characters, '小明');
        const fromA = aRecords.find(record => record.id.includes('role:'));
        const fromB = bRecords.find(record => record.id.includes('role:'));

        expect(fromA?.title).toBe('陆砚辞');
        expect(fromB?.title).toBe('枕书');
        expect(fromA?.detail).toContain('今晚一起吃饭吗？');
        expect(fromA?.detail).toContain('好，老地方见。');
        expect(fromB?.detail).toContain('今晚一起吃饭吗？');
        expect(fromB?.detail).toContain('好，老地方见。');
        expect(fromA?.detail).not.toBe(fromB?.detail);
    });

    it('合并时去掉同对象的旧生成聊天，但保留没有真实私聊的人', async () => {
        const realChats = await loadCheckPhoneRealChats('a', characters, '小明');
        const stored = [
            { id: 'keep-social', type: 'social', title: '今天的朋友圈', detail: '天气不错', timestamp: 5000 },
            { id: 'drop-player', type: 'chat', title: '小明', detail: '旧的生成记录', timestamp: 4000 },
            { id: 'drop-role', type: 'chat', title: '陆砚辞', detail: '旧的生成记录', timestamp: 4001 },
            { id: 'keep-npc', type: 'chat', title: '便利店店员', detail: '欢迎光临', timestamp: 4002 },
        ];
        const merged = mergeCheckPhoneRealChats(stored as any, realChats);
        expect(merged.map(record => record.id)).toEqual(expect.arrayContaining([
            'keep-social', 'keep-npc',
            `${CHECK_PHONE_REAL_CHAT_PREFIX}player:a`,
            expect.stringContaining(`${CHECK_PHONE_REAL_CHAT_PREFIX}role:`),
        ]));
        expect(merged.find(record => record.id === 'drop-player')).toBeUndefined();
        expect(merged.find(record => record.id === 'drop-role')).toBeUndefined();
    });
});
