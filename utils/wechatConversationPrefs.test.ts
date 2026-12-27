import { describe, expect, it } from 'vitest';
import {
    conversationPrefKey, hideWeChatConversation, isWeChatConversationHidden, parseWeChatConversationPrefs,
    toggleWeChatConversationPin,
} from './wechatConversationPrefs';

describe('微信会话置顶与删除', () => {
    it('置顶可切换，删除后隐藏且把置顶移除；新消息晚于删除时间会重新出现', () => {
        const item = { kind: 'char' as const, id: 'a', timestamp: 1000 };
        const key = conversationPrefKey(item);
        let prefs = toggleWeChatConversationPin(parseWeChatConversationPrefs(null), key);
        expect(prefs.pinned).toEqual([key]);
        prefs = hideWeChatConversation(prefs, key, 5000);
        expect(prefs.pinned).toEqual([]);
        expect(isWeChatConversationHidden(item, prefs)).toBe(true);
        expect(isWeChatConversationHidden({ ...item, timestamp: 5001 }, prefs)).toBe(false);
    });

    it('损坏的偏好数据安全回退为空', () => {
        expect(parseWeChatConversationPrefs('{broken')).toEqual({ pinned: [], hidden: {} });
        expect(parseWeChatConversationPrefs(JSON.stringify({ pinned: [1, 'a', 'a'], hidden: { x: -1, y: 2 } }))).toEqual({ pinned: ['a'], hidden: { y: 2 } });
    });
});
