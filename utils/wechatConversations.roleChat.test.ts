import { describe, expect, it } from 'vitest';
import { ROLE_CHAT_ASSET_PREFIX } from '../features/roleChat/storage';
import { roleChatConversationFromAsset, roleChatPairFromAssetKey } from './wechatConversations';

const characters = new Map([
    ['a', { id: 'a', name: '小青', avatar: 'avatar-a' } as any],
    ['b', { id: 'b', name: '小雨', avatar: 'avatar-b' } as any],
]);
const key = ROLE_CHAT_ASSET_PREFIX + JSON.stringify(['a', 'b']);

describe('角色与角色私聊进入微信会话列表', () => {
    it('从存档键读取固定顺序的一对角色，标题为名字组合并带角色对信息', () => {
        expect(roleChatPairFromAssetKey(key)).toEqual({ firstId: 'a', secondId: 'b' });
        expect(roleChatPairFromAssetKey(ROLE_CHAT_ASSET_PREFIX + JSON.stringify(['a', 'a']))).toBeNull();
        expect(roleChatPairFromAssetKey('other_asset')).toBeNull();
    });

    it('转换最近一条私聊和排序时间，供微信列表显示', () => {
        const raw = JSON.stringify({
            version: 1,
            revision: 'r1',
            messages: [
                { speakerId: 'a', text: '早' },
                { speakerId: 'b', text: '早上好\n今天见' },
            ],
            updatedAt: 123456,
        });
        expect(roleChatConversationFromAsset(key, raw, characters)).toMatchObject({
            kind: 'roleChat',
            id: key,
            name: '小青与小雨',
            avatar: 'avatar-a',
            preview: '小雨：早上好 今天见',
            timestamp: 123456,
            pair: { firstId: 'a', secondId: 'b' },
        });
    });

    it('空会话也保留列表项；损坏记录和已删除角色的会话不显示', () => {
        const empty = JSON.stringify({ version: 1, revision: 'r1', messages: [], updatedAt: 99 });
        expect(roleChatConversationFromAsset(key, empty, characters)).toMatchObject({
            name: '小青与小雨', preview: '', timestamp: 99,
        });
        expect(roleChatConversationFromAsset(key, JSON.stringify({ messages: [{ speakerId: 'a', text: '' }] }), characters)).toBeNull();
        expect(roleChatConversationFromAsset(key, 'bad-json', characters)).toBeNull();
        expect(roleChatConversationFromAsset(key, empty, new Map())).toBeNull();
    });
});
