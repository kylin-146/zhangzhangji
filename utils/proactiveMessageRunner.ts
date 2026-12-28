/**
 * 「角色主动来找你」的本机调度。
 *
 * 打开页面、切回前台和页面可见的定时扫描会进来；每个角色按自己的档位 / 真人模式决定
 * 现在要不要主动搭话。生成复用 runLocalProactiveTurn：同一套提示词、同一套落库和未读提示。
 * 不看主动消息 2.0 的云端配置，也不需要 Worker。
 */
import type { APIConfig, CharacterProfile, GroupProfile, RealtimeConfig, UserProfile } from '../types';
import { DB } from './db';
import { resolveDialogueApi } from './characterApi';
import { runLocalProactiveTurn } from './awayMessage';
import { isCompanionPresent } from './companion/presence';
import { getAiImageInstructionForRole, readAiImagePolicy } from './aiImage';
import { appendWeChatFriendRequestMessage, readWeChatRelation } from './wechatRelations';
import { loadWeChatExperienceGlobal } from './wechatExperienceSettings';
import {
    buildProactiveMessageInstruction,
    countProactiveMessageStats,
    isProactiveSilentReply,
    PROACTIVE_MESSAGE_META_KEY,
    proactiveMessageDue,
} from './proactiveMessage';
import {
    isRoleActivityQuietNow,
    loadRoleActivitySettings,
    roleActivityDateKey,
    type RoleActivitySettings,
} from './roleActivitySettings';

const LAST_CHECK_PREFIX = 'sully-proactive-message-check-v1:';
const LAST_SWEEP_KEY = 'sully-proactive-message-last-sweep-v1';
const RANDOM_PICK_KEY = 'sully-proactive-message-random-pick-v1';
const FAILURE_COOLDOWN_MS = 10 * 60_000;
const RANDOM_RECENT_CHAT_MS = 30 * 24 * 60 * 60_000;

export interface LocalProactiveMessageDeps {
    getCharacters: () => CharacterProfile[];
    getApiConfig: () => APIConfig;
    getUserProfile: () => UserProfile | null | undefined;
    getGroups: () => GroupProfile[];
    getRealtimeConfig: () => RealtimeConfig;
    /** 用户正和这个角色见面 / 通话 / 同行，或正开着 TA 的聊天：这时不插话。 */
    isBusyWith: (charId: string) => boolean;
}

interface RandomPickState { dateKey: string; picked: string[]; done: string[]; }

let running = false;
const cooldownUntil = new Map<string, number>();

const readNumber = (key: string): number => {
    try {
        const value = Number(localStorage.getItem(key) || 0);
        return Number.isFinite(value) ? value : 0;
    } catch { return 0; }
};
const writeNumber = (key: string, value: number) => {
    try { localStorage.setItem(key, String(value)); } catch { /* 存储不可用时按本次会话继续 */ }
};
const readLastCheck = (charId: string): number => readNumber(LAST_CHECK_PREFIX + charId);
const writeLastCheck = (charId: string, at: number) => writeNumber(LAST_CHECK_PREFIX + charId, at);

function readRandomPickState(): RandomPickState | null {
    try {
        const value = JSON.parse(localStorage.getItem(RANDOM_PICK_KEY) || 'null');
        if (!value || typeof value.dateKey !== 'string' || !Array.isArray(value.picked) || !Array.isArray(value.done)) return null;
        return {
            dateKey: value.dateKey,
            picked: value.picked.filter((id: unknown): id is string => typeof id === 'string'),
            done: value.done.filter((id: unknown): id is string => typeof id === 'string'),
        };
    } catch { return null; }
}
function writeRandomPickState(state: RandomPickState) {
    try { localStorage.setItem(RANDOM_PICK_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

/** 扫一遍开了「角色主动来找你」的角色，给到点的角色生成一条主动消息。 */
export async function runLocalProactiveMessages(deps: LocalProactiveMessageDeps): Promise<void> {
    if (running) return;
    const activity = loadRoleActivitySettings();
    if (!activity.enabled) return;
    const now = Date.now();
    if (isRoleActivityQuietNow(activity, now)) return;
    // 全局「检测间隔」：页面上的定时器可以更勤，但真正扫角色不早于这个间隔。
    if (now - readNumber(LAST_SWEEP_KEY) < activity.checkIntervalMinutes * 60_000) return;
    writeNumber(LAST_SWEEP_KEY, now);
    running = true;
    try {
        const characters = deps.getCharacters();
        const apiConfig = deps.getApiConfig();
        for (const char of characters) {
            if (!char.proactiveMessage || char.isNpc) continue;
            if ((cooldownUntil.get(char.id) ?? 0) > now) continue;
            if (deps.isBusyWith(char.id) || isCompanionPresent(char.id)) continue;
            if (!resolveDialogueApi(apiConfig, char).baseUrl) continue;
            try {
                const recent = await DB.getRecentMessagesByCharId(char.id, 60, true);
                const stats = countProactiveMessageStats(recent, now);
                const lastMessageAt = recent.at(-1)?.timestamp ?? (char as any).createdAt ?? now;
                const lastCheckAt = readLastCheck(char.id);
                const gate = proactiveMessageDue({
                    settings: char.proactiveMessage,
                    lastMessageAt,
                    now,
                    unansweredCount: stats.unanswered,
                    todayCount: stats.today,
                    lastCheckAt,
                });
                // 「离开够久就自动弹出」：离开够久后不必等到角色自己的固定间隔；
                // 用全局检测间隔 + 每角色 lastCheck 防止同一次离开反复触发。
                let due = gate.due;
                if (!due && activity.awayPopupEnabled) {
                    const lastUserAt = [...recent].reverse().find(message => message.role === 'user')?.timestamp ?? null;
                    const awayFor = lastUserAt == null ? 0 : now - lastUserAt;
                    due = awayFor >= activity.awayThresholdMinutes * 60_000
                        && now - lastCheckAt >= activity.checkIntervalMinutes * 60_000;
                }
                if (!due) continue;
                // 先记下这次「问过 / 试过」，晚到的失败结果也不会让下一次扫描马上再问一遍。
                writeLastCheck(char.id, now);
                const relation = await readWeChatRelation(char.id);
                if (relation.status === 'blocked') continue;
                if (relation.status !== 'friend') {
                    // 陌生人想联系你时先发好友申请；只有开着「角色可以主动来加你」才这样做。
                    if (relation.status === 'stranger') {
                        const wechatGlobal = await loadWeChatExperienceGlobal();
                        if (wechatGlobal.relationship.allowStrangerRequests) {
                            await appendWeChatFriendRequestMessage(char.id, {
                                role: 'character',
                                text: `嗨，我是${char.name}，可以加个好友吗？`,
                                at: now,
                            });
                        }
                    }
                    continue;
                }
                await generateLocalProactiveMessage(char, deps, recent.at(-1)?.id ?? null, now, {
                    settings: char.proactiveMessage,
                    notice: activity.showActivityTip,
                    autoCover: activity.autoCoverImage,
                });
            } catch (error) {
                console.warn(`[ProactiveMessage] ${char.name} 的主动消息生成失败`, error);
                cooldownUntil.set(char.id, Date.now() + FAILURE_COOLDOWN_MS);
            }
        }
        await runRandomProactivePick(activity, deps, now);
    } finally {
        running = false;
    }
}

/** 「立即试看」：忽略总开关、检测间隔、勿扰和角色固定间隔，当场让这个角色发一条主动消息。 */
export async function previewLocalProactiveMessage(characterId: string, deps: LocalProactiveMessageDeps): Promise<boolean> {
    if (running) return false;
    const char = deps.getCharacters().find(item => item.id === characterId && !item.isNpc);
    if (!char) return false;
    if (!resolveDialogueApi(deps.getApiConfig(), char).baseUrl) return false;
    if (!deps.getUserProfile()) return false;
    running = true;
    try {
        const now = Date.now();
        const recent = await DB.getRecentMessagesByCharId(char.id, 5, true);
        writeLastCheck(char.id, now);
        const activity = loadRoleActivitySettings();
        return await generateLocalProactiveMessage(char, deps, recent.at(-1)?.id ?? null, now, {
            settings: char.proactiveMessage ?? {},
            notice: activity.showActivityTip,
            autoCover: activity.autoCoverImage,
            stillAllowed: () => true,
        });
    } catch (error) {
        console.warn('[ProactiveMessage] 立即试看生成失败', error);
        return false;
    } finally {
        running = false;
    }
}

async function generateLocalProactiveMessage(
    char: CharacterProfile,
    deps: LocalProactiveMessageDeps,
    baselineLastId: number | null,
    now: number,
    options: {
        settings: CharacterProfile['proactiveMessage'];
        notice: boolean;
        autoCover: boolean;
        stillAllowed?: () => boolean;
    },
): Promise<boolean> {
    const userProfile = deps.getUserProfile();
    if (!userProfile) return false;
    const apiConfig = deps.getApiConfig();
    let hint = buildProactiveMessageInstruction({
        userName: userProfile.name || '对方',
        settings: options.settings,
        now,
    });
    if (options.autoCover) {
        try {
            const policy = await readAiImagePolicy(char.id);
            if (policy.available && policy.proactiveAllowed) {
                const imageInstruction = await getAiImageInstructionForRole(char.id);
                if (imageInstruction) {
                    hint += '\n\n' + imageInstruction + '\n这条主动消息如果有适合的画面，可以在正文之后另起一行写 [[SEND_IMAGE_AUTO: 具体画面描述]]，作为这次主动消息的封面图；没有合适的画面就不写。';
                }
            }
        } catch { /* 生图配置读取失败就只发文字 */ }
    }
    return runLocalProactiveTurn(char, {
        apiConfig,
        userProfile,
        groups: deps.getGroups(),
        realtimeConfig: deps.getRealtimeConfig(),
        hint,
        renderAt: now,
        purpose: '角色主动消息',
        proactiveKind: 'self',
        meta: { [PROACTIVE_MESSAGE_META_KEY]: true },
        // 真人模式可以只输出 [[SILENT]]；这样的空结果不落库，也不产生未读提示。
        place: text => isProactiveSilentReply(text) ? [] : [{ text, at: now }],
        silentNotice: !options.notice,
        stillWanted: async () => {
            const latest = deps.getCharacters().find(item => item.id === char.id);
            if (!latest) return false;
            if (!(options.stillAllowed ? options.stillAllowed() : !!latest.proactiveMessage)) return false;
            if (deps.isBusyWith(char.id) || isCompanionPresent(char.id)) return false;
            const recent = await DB.getRecentMessagesByCharId(char.id, 5, true);
            return (recent.at(-1)?.id ?? null) === baselineLastId;
        },
    });
}

async function runRandomProactivePick(activity: RoleActivitySettings, deps: LocalProactiveMessageDeps, now: number): Promise<void> {
    if (!activity.randomPickEnabled) return;
    const dateKey = roleActivityDateKey(now);
    let state = readRandomPickState();
    const characters = deps.getCharacters();
    if (!state || state.dateKey !== dateKey) {
        const candidates: CharacterProfile[] = [];
        for (const character of characters) {
            if (character.isNpc || character.proactiveMessage) continue;
            if (activity.randomPickExcludedIds.includes(character.id)) continue;
            const recent = await DB.getRecentMessagesByCharId(character.id, 1, true);
            const last = recent.at(-1);
            if (last && now - last.timestamp <= RANDOM_RECENT_CHAT_MS) candidates.push(character);
        }
        // Fisher–Yates，避免每次排序都受原顺序影响。
        for (let i = candidates.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }
        state = { dateKey, picked: candidates.slice(0, activity.randomPickPerDay).map(character => character.id), done: [] };
        writeRandomPickState(state);
    }
    if (!state.picked.length) return;
    for (const id of state.picked) {
        if (state.done.includes(id)) continue;
        const character = characters.find(item => item.id === id);
        if (!character || character.isNpc || character.proactiveMessage || activity.randomPickExcludedIds.includes(id)) {
            state.done.push(id);
            writeRandomPickState(state);
            continue;
        }
        if ((cooldownUntil.get(id) ?? 0) > now) continue;
        if (deps.isBusyWith(id) || isCompanionPresent(id)) continue;
        if (!resolveDialogueApi(deps.getApiConfig(), character).baseUrl) continue;
        if (now - readLastCheck(id) < activity.checkIntervalMinutes * 60_000) continue;
        try {
            const recent = await DB.getRecentMessagesByCharId(id, 60, true);
            writeLastCheck(id, now);
            const sent = await generateLocalProactiveMessage(character, deps, recent.at(-1)?.id ?? null, now, {
                settings: {},
                notice: activity.showActivityTip,
                autoCover: activity.autoCoverImage,
                stillAllowed: () => {
                    const latest = loadRoleActivitySettings();
                    const latestState = readRandomPickState();
                    return latest.randomPickEnabled && !!latestState && latestState.dateKey === dateKey
                        && latestState.picked.includes(id) && !latestState.done.includes(id);
                },
            });
            if (!sent) continue;
            state.done.push(id);
            writeRandomPickState(state);
            break;
        } catch (error) {
            console.warn(`[ProactiveMessage] 随机抽到的 ${character.name} 主动消息生成失败`, error);
            cooldownUntil.set(id, Date.now() + FAILURE_COOLDOWN_MS);
        }
    }
}

/** 只给测试用。 */
export function resetLocalProactiveMessagesForTests(): void {
    running = false;
    cooldownUntil.clear();
    try {
        localStorage.removeItem(LAST_SWEEP_KEY);
        localStorage.removeItem(RANDOM_PICK_KEY);
    } catch { /* ignore */ }
}
