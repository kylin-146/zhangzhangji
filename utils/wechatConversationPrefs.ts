import { DB } from './db';
import type { WeChatConversation } from './wechatConversations';

export const WECHAT_CONVERSATION_PREFS_KEY = 'wechat_conversation_prefs_v1';

export interface WeChatConversationPrefs {
    /** 置顶会话键，按置顶顺序排列。 */
    pinned: string[];
    /** 删除后先从列表隐藏；之后有新消息（timestamp 更晚）自动重新出现。 */
    hidden: Record<string, number>;
    /** 主界面置顶聊天分组是否收起；搜索和重新置顶时会展开显示。 */
    pinnedCollapsed: boolean;
}

export const emptyWeChatConversationPrefs = (): WeChatConversationPrefs => ({ pinned: [], hidden: {}, pinnedCollapsed: false });

export const conversationPrefKey = (item: Pick<WeChatConversation, 'kind' | 'id'>) => `${item.kind}:${item.id}`;

export function parseWeChatConversationPrefs(raw: string | null | undefined): WeChatConversationPrefs {
    if (!raw) return emptyWeChatConversationPrefs();
    try {
        const value = JSON.parse(raw) as { pinned?: unknown; hidden?: unknown; pinnedCollapsed?: unknown };
        const pinned = Array.isArray(value?.pinned)
            ? [...new Set(value.pinned.filter((key): key is string => typeof key === 'string' && key.length > 0))]
            : [];
        const hidden: Record<string, number> = {};
        if (value?.hidden && typeof value.hidden === 'object' && !Array.isArray(value.hidden)) {
            for (const [key, timestamp] of Object.entries(value.hidden as Record<string, unknown>)) {
                if (typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp >= 0) hidden[key] = timestamp;
            }
        }
        return { pinned, hidden, pinnedCollapsed: value.pinnedCollapsed === true };
    } catch {
        return emptyWeChatConversationPrefs();
    }
}

export async function loadWeChatConversationPrefs(): Promise<WeChatConversationPrefs> {
    return parseWeChatConversationPrefs(await DB.getAsset(WECHAT_CONVERSATION_PREFS_KEY));
}

export async function saveWeChatConversationPrefs(prefs: WeChatConversationPrefs): Promise<void> {
    await DB.saveAsset(WECHAT_CONVERSATION_PREFS_KEY, JSON.stringify(prefs));
}

export function toggleWeChatConversationPin(prefs: WeChatConversationPrefs, key: string): WeChatConversationPrefs {
    return prefs.pinned.includes(key)
        ? { ...prefs, pinned: prefs.pinned.filter(item => item !== key) }
        : { ...prefs, pinnedCollapsed: false, pinned: [key, ...prefs.pinned.filter(item => item !== key)] };
}

export function toggleWeChatPinnedCollapsed(prefs: WeChatConversationPrefs): WeChatConversationPrefs {
    return { ...prefs, pinnedCollapsed: !prefs.pinnedCollapsed };
}

export function hideWeChatConversation(prefs: WeChatConversationPrefs, key: string, at = Date.now()): WeChatConversationPrefs {
    return { ...prefs, pinned: prefs.pinned.filter(item => item !== key), hidden: { ...prefs.hidden, [key]: at } };
}

export function isWeChatConversationHidden(item: Pick<WeChatConversation, 'kind' | 'id' | 'timestamp'>, prefs: WeChatConversationPrefs): boolean {
    const key = conversationPrefKey(item);
    const hiddenAt = prefs.hidden[key];
    return typeof hiddenAt === 'number' && item.timestamp <= hiddenAt;
}
