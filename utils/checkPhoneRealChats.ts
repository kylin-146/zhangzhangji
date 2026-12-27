import type { CharacterProfile, Message, PhoneContact, PhoneEvidence } from '../types';
import { DB } from './db';
import { ROLE_CHAT_ASSET_PREFIX } from '../features/roleChat/storage';
import { chatPreviewText, isVisibleChatMessage } from './chatMessageVisibility';
import { serializeTurns } from './relationshipChat';

export const CHECK_PHONE_REAL_CHAT_PREFIX = 'check-phone-real-chat:';

type RoleChatMessageLike = {
    speakerId: string;
    text: string;
    timestamp?: number;
};

const normalizeName = (value: unknown): string => String(value || '').trim().toLowerCase();

export function isCheckPhoneRealChatRecord(record: Pick<PhoneEvidence, 'id'>): boolean {
    return record.id.startsWith(CHECK_PHONE_REAL_CHAT_PREFIX);
}

function roleChatPairFromStorageKey(key: string): [string, string] | null {
    if (!key.startsWith(ROLE_CHAT_ASSET_PREFIX)) return null;
    try {
        const value: unknown = JSON.parse(key.slice(ROLE_CHAT_ASSET_PREFIX.length));
        if (!Array.isArray(value) || value.length !== 2) return null;
        if (!value.every(id => typeof id === 'string' && id.trim()) || value[0] === value[1]) return null;
        return [value[0] as string, value[1] as string];
    } catch {
        return null;
    }
}

function readRoleChatSnapshot(raw: string | null): { messages: RoleChatMessageLike[]; updatedAt: number } | null {
    if (!raw) return null;
    try {
        const data: unknown = JSON.parse(raw);
        if (!data || typeof data !== 'object') return null;
        const value = data as { messages?: unknown; updatedAt?: unknown };
        if (!Array.isArray(value.messages)) return null;
        const messages: RoleChatMessageLike[] = [];
        for (const entry of value.messages) {
            if (!entry || typeof entry !== 'object') continue;
            const row = entry as Record<string, unknown>;
            if (typeof row.speakerId !== 'string' || typeof row.text !== 'string' || !row.text.trim()) continue;
            messages.push({
                speakerId: row.speakerId,
                text: row.text,
                ...(typeof row.timestamp === 'number' && Number.isFinite(row.timestamp) ? { timestamp: row.timestamp } : {}),
            });
        }
        const updatedAt = typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? value.updatedAt : 0;
        return { messages, updatedAt };
    } catch {
        return null;
    }
}

function buildPlayerChatRecord(
    targetId: string,
    userName: string,
    messages: Message[],
    contacts: readonly PhoneContact[],
): PhoneEvidence | null {
    const visible = messages.filter(message =>
        message.role !== 'system'
        && !message.groupId
        && isVisibleChatMessage(message, true));
    if (!visible.length) return null;

    const turns = visible.map(message => ({
        isMe: message.role === 'assistant',
        text: chatPreviewText(message),
    })).filter(turn => turn.text);
    if (!turns.length) return null;

    const latest = visible.reduce((timestamp, message) =>
        Math.max(timestamp, Number.isFinite(message.timestamp) ? message.timestamp : 0), 0);
    const displayName = userName.trim() || '我';
    const contact = contacts.find(item => normalizeName(item.name) === normalizeName(displayName));
    return {
        id: `${CHECK_PHONE_REAL_CHAT_PREFIX}player:${targetId}`,
        type: 'chat',
        title: displayName,
        detail: serializeTurns(turns),
        timestamp: latest,
        ...(contact ? { contactId: contact.id } : {}),
    };
}

function buildRoleChatRecord(
    targetId: string,
    pairKey: string,
    pair: [string, string],
    snapshot: { messages: RoleChatMessageLike[]; updatedAt: number },
    characters: readonly CharacterProfile[],
    contacts: readonly PhoneContact[],
): PhoneEvidence | null {
    const otherId = pair[0] === targetId ? pair[1] : pair[0];
    const other = characters.find(character => character.id === otherId);
    if (!other) return null;

    const messages = snapshot.messages.slice(-200);
    const turns = messages
        .filter(message => message.speakerId === targetId || message.speakerId === otherId)
        .map(message => ({ isMe: message.speakerId === targetId, text: message.text }))
        .filter(turn => turn.text.trim());
    if (!turns.length) return null;

    const contact = contacts.find(item => item.linkedCharId === otherId)
        || contacts.find(item => normalizeName(item.name) === normalizeName(other.name));
    const timestamp = snapshot.updatedAt
        || messages.reduce((latest, message) => Math.max(latest, message.timestamp ?? 0), 0);
    return {
        id: `${CHECK_PHONE_REAL_CHAT_PREFIX}role:${pairKey}`,
        type: 'chat',
        title: contact?.name || other.name || '角色私聊',
        detail: serializeTurns(turns),
        timestamp,
        ...(contact ? { contactId: contact.id } : {}),
    };
}

/**
 * Collect the conversations that actually exist in the user's chat software for one character:
 * 1) the user's private chat with that character;
 * 2) all character-to-character private chats that include that character.
 *
 * These records are derived, not written into phoneState. That keeps the phone's chat list in sync
 * when messages change and lets both sides of a role-chat pair see the same transcript.
 */
export async function loadCheckPhoneRealChats(
    targetId: string,
    characters: readonly CharacterProfile[],
    userName: string,
    contacts: readonly PhoneContact[] = [],
): Promise<PhoneEvidence[]> {
    const records: PhoneEvidence[] = [];
    try {
        const messages = await DB.getRecentMessagesByCharId(targetId, 200, true);
        const direct = buildPlayerChatRecord(targetId, userName, messages, contacts);
        if (direct) records.push(direct);
    } catch { /* keep whatever can still be read from role chats */ }

    try {
        const keys = await DB.listAssetKeys(ROLE_CHAT_ASSET_PREFIX);
        const relevant = keys
            .map(key => ({ key, pair: roleChatPairFromStorageKey(key) }))
            .filter((item): item is { key: string; pair: [string, string] } =>
                !!item.pair && (item.pair[0] === targetId || item.pair[1] === targetId));
        const loaded = await Promise.all(relevant.map(async ({ key, pair }) => {
            const raw = await DB.getAsset(key);
            const snapshot = readRoleChatSnapshot(raw);
            return snapshot ? buildRoleChatRecord(targetId, key, pair, snapshot, characters, contacts) : null;
        }));
        records.push(...loaded.filter((record): record is PhoneEvidence => record !== null));
    } catch { /* a missing role-chat store should not hide the user's own chat */ }

    return records;
}

/**
 * Replace generated/mirrored chat rows for the same real conversation with the authoritative rows.
 * Other phone-only chats stay visible so the character's fictional phone life is not lost.
 */
export function mergeCheckPhoneRealChats(
    records: PhoneEvidence[],
    realChats: PhoneEvidence[],
    contacts: readonly PhoneContact[] = [],
): PhoneEvidence[] {
    if (!realChats.length) return records;
    const realTitles = new Set(realChats.map(record => normalizeName(record.title)));
    const realContactIds = new Set(realChats.map(record => record.contactId).filter((id): id is string => !!id));
    for (const contact of contacts) {
        if (realTitles.has(normalizeName(contact.name))) realContactIds.add(contact.id);
    }
    const kept = records.filter(record => {
        if (record.type !== 'chat') return true;
        if (isCheckPhoneRealChatRecord(record)) return false;
        if (realTitles.has(normalizeName(record.title))) return false;
        if (record.contactId && realContactIds.has(record.contactId)) return false;
        return true;
    });
    return [...kept, ...realChats];
}
