import { DB, openDB } from '../../utils/db';
import { SESSION_SPACE_ID } from '../../utils/userSpaces';
import { parseTranscript, runRealConversation, serializeTurns, topicText } from '../../utils/relationshipChat';
import type { APIConfig, CharacterProfile, GroupProfile, Message, UserProfile } from '../../types';
import { createRoleChatSession } from './role-chat.mjs';
import { ROLE_CHAT_ASSET_PREFIX, createRoleChatStorage } from './storage';
import { getLocalDateKey } from '../../utils/localDate';
import { resolveWeChatExperienceSettings } from '../../utils/wechatExperienceSettings';
import {
    readRoleChatAutoSettings, resolveRoleChatFrequency, roleChatFrequencyConfig, roleChatPairKey,
} from './autoSettings';

const AUTO_STATE_KEY = 'role_chat_auto_state_v1';
const GROUP_COOLDOWN_MS = 3 * 60_000;
const GROUP_PAIR_COOLDOWN_MS = 20 * 60_000;
const DAILY_LIMIT = 20;
const inFlight = new Set<string>();

type PairDay = { date: string; count: number };
type AutoState = {
    pairs: Record<string, number>;
    groups: Record<string, number>;
    days: Record<string, number>;
    pairDays: Record<string, PairDay>;
};

const emptyState = (): AutoState => ({ pairs: {}, groups: {}, days: {}, pairDays: {} });
const pairKey = roleChatPairKey;

async function readState(): Promise<AutoState> {
    try {
        const raw = await DB.getAsset(AUTO_STATE_KEY);
        if (!raw) return emptyState();
        const value = JSON.parse(raw) as Partial<AutoState>;
        const records = (input: unknown): Record<string, number> => {
            if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
            return Object.fromEntries(Object.entries(input as Record<string, unknown>)
                .filter(([, at]) => typeof at === 'number' && Number.isFinite(at) && at >= 0)) as Record<string, number>;
        };
        const pairDays: Record<string, PairDay> = {};
        if (value.pairDays && typeof value.pairDays === 'object' && !Array.isArray(value.pairDays)) {
            for (const [key, entry] of Object.entries(value.pairDays)) {
                if (entry && typeof entry === 'object' && typeof entry.date === 'string'
                    && typeof entry.count === 'number' && Number.isFinite(entry.count) && entry.count >= 0) {
                    pairDays[key] = { date: entry.date, count: entry.count };
                }
            }
        }
        return { pairs: records(value.pairs), groups: records(value.groups), days: records(value.days), pairDays };
    } catch {
        return emptyState();
    }
}

async function markAttempt(input: { pair?: string; group?: string; countPairDay?: boolean }): Promise<void> {
    const state = await readState();
    if (input.pair) state.pairs[input.pair] = Date.now();
    if (input.group) state.groups[input.group] = Date.now();
    const today = getLocalDateKey();
    state.days[today] = (state.days[today] || 0) + 1;
    if (input.pair && input.countPairDay) {
        const previous = state.pairDays[input.pair];
        state.pairDays[input.pair] = { date: today, count: previous?.date === today ? previous.count + 1 : 1 };
    }
    await DB.saveAsset(AUTO_STATE_KEY, JSON.stringify(state));
}

async function canTrigger(input: { pair?: string; group?: string; pairCooldownMs?: number; pairDailyLimit?: number }): Promise<boolean> {
    const state = await readState();
    const now = Date.now();
    const today = getLocalDateKey();
    if ((state.days[today] || 0) >= DAILY_LIMIT) return false;
    if (input.group && now - (state.groups[input.group] || 0) < GROUP_COOLDOWN_MS) return false;
    if (input.pair) {
        if (now - (state.pairs[input.pair] || 0) < (input.pairCooldownMs ?? GROUP_PAIR_COOLDOWN_MS)) return false;
        if (typeof input.pairDailyLimit === 'number') {
            const used = state.pairDays[input.pair];
            if (used?.date === today && used.count >= input.pairDailyLimit) return false;
        }
    }
    return true;
}

const contactOf = (owner: CharacterProfile, otherId: string) => owner.phoneState?.contacts?.find(contact =>
    contact.kind === 'real' && (contact.linkedCharId === otherId || contact.id === otherId));

const autoRoleChatEnabled = (a: CharacterProfile, b: CharacterProfile) =>
    resolveWeChatExperienceSettings(a.wechatExperienceSettings).scene.autoRoleChat
    && resolveWeChatExperienceSettings(b.wechatExperienceSettings).scene.autoRoleChat;
/** 群聊延伸联动还要求双方允许角色/NPC联动；普通关系主动私聊仍由自己的频率档位控制。 */
const npcLinkEnabled = (a: CharacterProfile, b: CharacterProfile) =>
    resolveWeChatExperienceSettings(a.wechatExperienceSettings).scene.npcLink
    && resolveWeChatExperienceSettings(b.wechatExperienceSettings).scene.npcLink;

const blocked = (a: CharacterProfile, b: CharacterProfile) => {
    const ab = contactOf(a, b.id);
    const ba = contactOf(b, a.id);
    return ab?.status === 'blocked' || ba?.status === 'blocked';
};

const roleChatAssetExists = async (a: CharacterProfile, b: CharacterProfile) => {
    try {
        return await DB.getAsset(ROLE_CHAT_ASSET_PREFIX + JSON.stringify([a.id, b.id].sort())) !== null;
    } catch {
        return false;
    }
};

async function runPairRound(input: {
    a: CharacterProfile;
    b: CharacterProfile;
    user: UserProfile;
    api: APIConfig;
    direction?: string;
}): Promise<boolean> {
    const { a, b, user, api } = input;
    if (!api.baseUrl || !api.apiKey || !api.model) return false;
    const aContact = a.phoneState?.contacts?.find(contact => contact.kind === 'real' && contact.linkedCharId === b.id);
    const bContact = b.phoneState?.contacts?.find(contact => contact.kind === 'real' && contact.linkedCharId === a.id);
    if (aContact?.status === 'blocked' || bContact?.status === 'blocked') return false;
    const session = createRoleChatSession({
        ...createRoleChatStorage(openDB),
        spaceId: SESSION_SPACE_ID,
        autoDelayMs: 0,
        async generate({ pair, messages, direction, signal }) {
            const current = await Promise.all([DB.getCharacter(pair.firstId), DB.getCharacter(pair.secondId)]);
            const [currentA, currentB] = current;
            signal.throwIfAborted();
            if (!currentA || !currentB) throw new Error('角色不存在');
            const existingDetail = serializeTurns(messages.slice(-40).flatMap(message =>
                message.text.split('\n').map(text => ({ isMe: message.speakerId === currentA.id, text }))));
            const previousCount = parseTranscript(existingDetail).length;
            const result = await runRealConversation({
                a: currentA, b: currentB, user, api, rounds: 1, existingDetail,
                direction: direction || input.direction, signal,
                affinityA: aContact?.affinity ?? 0, affinityB: bContact?.affinity ?? 0,
                aContact, bContact, bNote: aContact?.note, aNote: bContact?.note,
                aSummary: topicText(aContact?.topicBox), bSummary: topicText(bContact?.topicBox),
            });
            signal.throwIfAborted();
            return parseTranscript(result.aDetail).slice(previousCount).map(message => ({
                speakerId: message.isMe ? currentA.id : currentB.id,
                text: message.text,
            }));
        },
    });
    try {
        if (!await session.selectPair(a.id, b.id)) return false;
        if (input.direction?.trim()) session.setDirection(input.direction);
        return await session.continueOnce();
    } finally {
        session.dispose();
    }
}

function announce(pair: { firstId: string; secondId: string }) {
    try {
        window.dispatchEvent(new CustomEvent('role-chat-auto-updated', { detail: { pair } }));
    } catch { /* 测试环境没有 window */ }
}

function directionFromGroup(group: GroupProfile, messages: Message[], nameOf: (id: string) => string) {
    const lines = messages
        .filter(message => message.role === 'assistant' || message.role === 'user')
        .slice(-8)
        .map(message => `${message.role === 'user' ? '玩家' : nameOf(message.charId)}：${message.content.replace(/\s+/g, ' ').trim()}`)
        .filter(line => !line.endsWith('：'));
    return `这是从群聊「${group.name}」自然延伸出的两人私聊。刚才群里说到：\n${lines.join('\n')}\n请只写你们两人私下继续聊的内容，不要复述群聊全文，不要提到系统或提示词，不要让玩家参与。`;
}

/**
 * 群聊一轮结束后调用：从最近两位实际发言的角色里选一对，新增一轮角色私聊。
 * 群聊出口有冷却、每日上限；生成失败不提醒用户，避免打断群聊。
 */
export async function maybeTriggerRoleChatFromGroup(input: {
    group: GroupProfile;
    messages: Message[];
    characters: CharacterProfile[];
    user: UserProfile;
    api: APIConfig;
}): Promise<boolean> {
    const { group, messages, characters, user, api } = input;
    const memberIds = new Set(group.members);
    const recent = messages
        .filter(message => !!message.charId && memberIds.has(message.charId) && !!message.content?.trim())
        .sort((a, b) => a.timestamp - b.timestamp);
    const speakers: string[] = [];
    for (let index = recent.length - 1; index >= 0; index--) {
        if (!speakers.includes(recent[index].charId)) speakers.push(recent[index].charId);
    }
    if (speakers.length < 2) return false;
    if (!await canTrigger({ group: group.id })) return false;
    const settings = await readRoleChatAutoSettings();
    const byId = new Map(characters.map(character => [character.id, character]));

    let picked: { a: CharacterProfile; b: CharacterProfile; key: string } | null = null;
    for (let i = 0; i < speakers.length && !picked; i++) {
        for (let j = i + 1; j < speakers.length; j++) {
            const a = byId.get(speakers[i]);
            const b = byId.get(speakers[j]);
            if (!a || !b || blocked(a, b) || !autoRoleChatEnabled(a, b) || !npcLinkEnabled(a, b)) continue;
            const key = pairKey(a.id, b.id);
            if (!settings.autoCreateChat && !await roleChatAssetExists(a, b)) continue;
            if (inFlight.has(key) || !await canTrigger({ pair: key })) continue;
            picked = { a, b, key };
            break;
        }
    }
    if (!picked) return false;

    inFlight.add(picked.key);
    try {
        await markAttempt({ group: group.id, pair: picked.key });
        const ok = await runPairRound({
            a: picked.a, b: picked.b, user, api,
            direction: directionFromGroup(group, recent, id => byId.get(id)?.name || '角色'),
        });
        if (ok) announce({ firstId: picked.a.id, secondId: picked.b.id });
        return ok;
    } catch (error) {
        console.warn('[RoleChatAuto] 群聊触发的角色私聊失败:', error);
        return false;
    } finally {
        inFlight.delete(picked.key);
    }
}

/**
 * 关系好的角色主动私聊。每对角色读取自己的频率档位；未单独设置时：
 * 互为好友且双向好感 >= 60 默认“高”，其余默认关闭。手动设置优先于关系默认。
 * 每次只触发一对，群聊触发与频率档位分开计算。
 */
export async function maybeTriggerRelationshipRoleChats(input: {
    characters: CharacterProfile[];
    user: UserProfile;
    api: APIConfig;
}): Promise<boolean> {
    const { characters, user, api } = input;
    const settings = await readRoleChatAutoSettings();
    const candidates: Array<{
        a: CharacterProfile; b: CharacterProfile; affinity: number; key: string;
        mode: ReturnType<typeof resolveRoleChatFrequency>['mode'];
    }> = [];
    for (let i = 0; i < characters.length; i++) {
        for (let j = i + 1; j < characters.length; j++) {
            const a = characters[i], b = characters[j];
            if (blocked(a, b) || !autoRoleChatEnabled(a, b)) continue;
            const key = pairKey(a.id, b.id);
            if (inFlight.has(key)) continue;
            if (!settings.autoCreateChat && !await roleChatAssetExists(a, b)) continue;
            const resolved = resolveRoleChatFrequency(a, b, settings.pairs[key]);
            if (resolved.mode === 'off') continue;
            const ab = contactOf(a, b.id);
            const ba = contactOf(b, a.id);
            candidates.push({
                a, b, key, mode: resolved.mode,
                affinity: Math.min(ab?.affinity ?? 0, ba?.affinity ?? 0),
            });
        }
    }
    candidates.sort((left, right) => right.affinity - left.affinity);
    for (const candidate of candidates) {
        const config = roleChatFrequencyConfig(candidate.mode);
        if (!await canTrigger({
            pair: candidate.key, pairCooldownMs: config.intervalMs, pairDailyLimit: config.dailyLimit,
        })) continue;
        inFlight.add(candidate.key);
        try {
            await markAttempt({ pair: candidate.key, countPairDay: true });
            const ok = await runPairRound({
                a: candidate.a, b: candidate.b, user, api,
                direction: '你们是关系很好的朋友。请主动找对方聊起最近发生的一件小事，像平时私下聊天一样自然。不要提到群聊、玩家或系统。',
            });
            if (ok) {
                announce({ firstId: candidate.a.id, secondId: candidate.b.id });
                return true;
            }
        } catch (error) {
            console.warn('[RoleChatAuto] 关系主动私聊失败:', error);
        } finally {
            inFlight.delete(candidate.key);
        }
    }
    return false;
}
