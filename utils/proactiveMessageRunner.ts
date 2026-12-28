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
import {
    buildProactiveMessageInstruction,
    countProactiveMessageStats,
    isProactiveSilentReply,
    PROACTIVE_MESSAGE_META_KEY,
    proactiveMessageDue,
} from './proactiveMessage';

const LAST_CHECK_PREFIX = 'sully-proactive-message-check-v1:';
const FAILURE_COOLDOWN_MS = 10 * 60_000;

export interface LocalProactiveMessageDeps {
    getCharacters: () => CharacterProfile[];
    getApiConfig: () => APIConfig;
    getUserProfile: () => UserProfile | null | undefined;
    getGroups: () => GroupProfile[];
    getRealtimeConfig: () => RealtimeConfig;
    /** 用户正和这个角色见面 / 通话 / 同行，或正开着 TA 的聊天：这时不插话。 */
    isBusyWith: (charId: string) => boolean;
}

let running = false;
const cooldownUntil = new Map<string, number>();

const readLastCheck = (charId: string): number => {
    try {
        const value = Number(localStorage.getItem(LAST_CHECK_PREFIX + charId) || 0);
        return Number.isFinite(value) ? value : 0;
    } catch { return 0; }
};
const writeLastCheck = (charId: string, at: number) => {
    try { localStorage.setItem(LAST_CHECK_PREFIX + charId, String(at)); } catch { /* 存储不可用时按本次会话继续 */ }
};

/** 扫一遍开了「角色主动来找你」的角色，给到点的角色生成一条主动消息。 */
export async function runLocalProactiveMessages(deps: LocalProactiveMessageDeps): Promise<void> {
    if (running) return;
    running = true;
    try {
        for (const char of deps.getCharacters()) {
            if (!char.proactiveMessage || char.isNpc) continue;
            if ((cooldownUntil.get(char.id) ?? 0) > Date.now()) continue;
            if (deps.isBusyWith(char.id) || isCompanionPresent(char.id)) continue;
            const apiConfig = deps.getApiConfig();
            if (!resolveDialogueApi(apiConfig, char).baseUrl) continue;
            try {
                const recent = await DB.getRecentMessagesByCharId(char.id, 60, true);
                const now = Date.now();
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
                if (!gate.due) continue;
                // 先记下这次「问过 / 试过」，晚到的失败结果也不会让下一次扫描马上再问一遍。
                writeLastCheck(char.id, now);
                await generateLocalProactiveMessage(char, deps, recent.at(-1)?.id ?? null, now);
            } catch (error) {
                console.warn(`[ProactiveMessage] ${char.name} 的主动消息生成失败`, error);
                cooldownUntil.set(char.id, Date.now() + FAILURE_COOLDOWN_MS);
            }
        }
    } finally {
        running = false;
    }
}

async function generateLocalProactiveMessage(
    char: CharacterProfile,
    deps: LocalProactiveMessageDeps,
    baselineLastId: number | null,
    now: number,
): Promise<boolean> {
    const userProfile = deps.getUserProfile();
    if (!userProfile) return false;
    const apiConfig = deps.getApiConfig();
    const hint = buildProactiveMessageInstruction({
        userName: userProfile.name || '对方',
        settings: char.proactiveMessage,
        now,
    });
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
        stillWanted: async () => {
            const latest = deps.getCharacters().find(item => item.id === char.id);
            if (!latest?.proactiveMessage) return false;
            if (deps.isBusyWith(char.id) || isCompanionPresent(char.id)) return false;
            const recent = await DB.getRecentMessagesByCharId(char.id, 5, true);
            return (recent.at(-1)?.id ?? null) === baselineLastId;
        },
    });
}

/** 只给测试用。 */
export function resetLocalProactiveMessagesForTests(): void {
    running = false;
    cooldownUntil.clear();
}
