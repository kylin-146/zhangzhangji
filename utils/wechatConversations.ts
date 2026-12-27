import type { CharacterProfile, GroupProfile, Message } from '../types';
import { ROLE_CHAT_ASSET_PREFIX } from '../features/roleChat/storage';
import { DB } from './db';
import { chatPreviewText, isVisibleChatMessage } from './chatMessageVisibility';

export type WeChatConversationKind = 'char' | 'group' | 'roleChat';
export type RoleChatPair = { firstId: string; secondId: string };
export type WeChatConversation = {
    kind: WeChatConversationKind;
    id: string;
    name: string;
    avatar?: string;
    preview: string;
    timestamp: number;
    /** 仅 kind === 'roleChat' 时存在：角色与角色之间的私聊参与者。 */
    pair?: RoleChatPair;
};

const latest = (messages: Message[]): Message | undefined => messages.reduce<Message | undefined>(
    (best, message) => (!best || message.timestamp > best.timestamp ? message : best),
    undefined,
);

/** 角色私聊在 assets 表中的键就是角色 id 排序后的 JSON；返回列表展示用的一对角色。 */
export function roleChatPairFromAssetKey(key: string): RoleChatPair | null {
    if (!key.startsWith(ROLE_CHAT_ASSET_PREFIX)) return null;
    try {
        const value: unknown = JSON.parse(key.slice(ROLE_CHAT_ASSET_PREFIX.length));
        if (!Array.isArray(value) || value.length !== 2) return null;
        if (value.some(id => typeof id !== 'string' || !id) || value[0] === value[1]) return null;
        return { firstId: value[0] as string, secondId: value[1] as string };
    } catch {
        return null;
    }
}

/**
 * Convert one persisted role-chat asset into a WeChat conversation. Invalid history records and
 * threads whose characters were deleted are omitted; the original asset is never modified.
 */
export function roleChatConversationFromAsset(
    key: string,
    raw: string,
    charactersById: ReadonlyMap<string, CharacterProfile>,
): WeChatConversation | null {
    const pair = roleChatPairFromAssetKey(key);
    if (!pair) return null;
    const first = charactersById.get(pair.firstId);
    const second = charactersById.get(pair.secondId);
    if (!first || !second) return null;
    let data: unknown;
    try {
        data = JSON.parse(raw);
    } catch {
        return null;
    }
    const value = data as { messages?: unknown; updatedAt?: unknown };
    if (!Array.isArray(value?.messages)) return null;
    const messages: Array<{ speakerId: string; text: string; timestamp?: number }> = [];
    for (const message of value.messages) {
        if (!message || typeof message !== 'object') return null;
        const entry = message as { speakerId?: unknown; text?: unknown; timestamp?: unknown };
        if ((entry.speakerId !== pair.firstId && entry.speakerId !== pair.secondId)
            || typeof entry.text !== 'string' || !entry.text.trim()) return null;
        messages.push({
            speakerId: entry.speakerId,
            text: entry.text,
            timestamp: typeof entry.timestamp === 'number' && Number.isFinite(entry.timestamp) ? entry.timestamp : undefined,
        });
    }
    const last = messages[messages.length - 1];
    const lastName = last ? (last.speakerId === pair.firstId ? first.name : second.name) || '角色' : '';
    const preview = last ? `${lastName}：${last.text.replace(/\s+/g, ' ').trim().slice(0, 120)}` : '';
    const updatedAt = typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : last?.timestamp ?? 0;
    return {
        kind: 'roleChat',
        id: key,
        name: `${first.name || '角色'}与${second.name || '角色'}`,
        avatar: first.avatar,
        preview,
        timestamp: updatedAt,
        pair,
    };
}

async function loadRoleChatItems(characters: readonly CharacterProfile[]): Promise<WeChatConversation[]> {
    try {
        const keys = await DB.listAssetKeys(ROLE_CHAT_ASSET_PREFIX);
        if (!keys.length) return [];
        const charactersById = new Map(characters.map(character => [character.id, character]));
        const items = await Promise.all(keys.map(async key => {
            try {
                const raw = await DB.getAsset(key);
                return raw ? roleChatConversationFromAsset(key, raw, charactersById) : null;
            } catch {
                return null;
            }
        }));
        return items.filter((item): item is WeChatConversation => item !== null);
    } catch {
        return [];
    }
}

/** 角色↔用户私聊 + 群聊 + 角色↔角色私聊的最近消息，按最近消息合并排序。 */
export async function loadWeChatConversations(
    characters: readonly CharacterProfile[],
    groups: readonly GroupProfile[],
): Promise<WeChatConversation[]> {
    const privateItems = await Promise.all(characters.map(async (character): Promise<WeChatConversation> => {
        try {
            const messages = await DB.getRecentMessagesByCharId(character.id, 80);
            const message = latest(messages.filter(item => isVisibleChatMessage(item, true)));
            return {
                kind: 'char',
                id: character.id,
                name: character.name || '未命名角色',
                avatar: character.avatar,
                preview: message ? chatPreviewText(message) : '',
                timestamp: message?.timestamp ?? 0,
            };
        } catch {
            return { kind: 'char', id: character.id, name: character.name || '未命名角色', avatar: character.avatar, preview: '', timestamp: 0 };
        }
    }));
    const groupItems = await Promise.all(groups.map(async (group): Promise<WeChatConversation> => {
        try {
            const { messages } = await DB.getRecentGroupMessagesWithCount(group.id, 20);
            const message = latest(messages.filter(item => item.type !== 'secret_note'));
            return {
                kind: 'group',
                id: group.id,
                name: group.name || '未命名群聊',
                avatar: group.avatar,
                preview: message ? chatPreviewText(message) : '',
                timestamp: message?.timestamp ?? 0,
            };
        } catch {
            return { kind: 'group', id: group.id, name: group.name || '未命名群聊', avatar: group.avatar, preview: '', timestamp: 0 };
        }
    }));
    const roleChatItems = await loadRoleChatItems(characters);
    return [...privateItems, ...groupItems, ...roleChatItems].sort((a, b) =>
        b.timestamp - a.timestamp || a.name.localeCompare(b.name, 'zh-CN'),
    );
}
