import type { Message } from '../types';
import { DB } from './db';
import { isVisibleChatMessage } from './chatMessageVisibility';
import { DEFAULT_WECHAT_EXPERIENCE_GLOBAL, type WeChatExperienceGlobal } from './wechatExperienceSettings';

const PREFIX = 'wechat_interaction_v1_';
const ICON_PREFIX = 'wechat_interaction_icons_v1_';
export type WeChatInteractionBadgeId = 'fire' | 'bigFire' | 'hot' | 'boat' | 'ship' | 'bond';
export type WeChatInteractionSettings = { enabled: boolean; fire: boolean; bigFire: boolean; hot: boolean; boat: boolean; ship: boolean; bond: boolean; roleAware: boolean };
export interface WeChatInteractionDay { date: string; user: number; character: number }
export interface WeChatInteractionStats {
    charId: string;
    days: WeChatInteractionDay[];
    currentStreak: number;
    longestStreak: number;
    todayUser: number;
    todayCharacter: number;
    /** 对话双方各自有消息的日期数。 */
    mutualDays: number;
    updatedAt: number;
}
export interface WeChatInteractionBadge { id: WeChatInteractionBadgeId; label: string; image?: string }

/** 真实消息时间采用用户设备本地日期；每一天双方均有至少一条消息才算连续日。 */
export function localInteractionDay(timestamp: number): string {
    const date = new Date(timestamp);
    if (!Number.isFinite(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
const dayOrdinal = (day: string): number => {
    const [year, month, date] = day.split('-').map(Number);
    return Math.floor(Date.UTC(year, month - 1, date) / 86_400_000);
};

export function countWeChatInteraction(messages: readonly Message[], charId: string, now = Date.now()): WeChatInteractionStats {
    const byDate = new Map<string, WeChatInteractionDay>();
    for (const message of messages) {
        if (message.charId !== charId || !isVisibleChatMessage(message) || (message.role !== 'user' && message.role !== 'assistant')) continue;
        // 自动搬运的记录与非聊天卡片不算双方主动互发消息。
        if (message.type !== 'text' && message.type !== 'image' && message.type !== 'emoji' && message.type !== 'voice') continue;
        const day = localInteractionDay(message.timestamp);
        if (!day) continue;
        const entry = byDate.get(day) ?? { date: day, user: 0, character: 0 };
        if (message.role === 'user') entry.user += 1;
        else entry.character += 1;
        byDate.set(day, entry);
    }
    const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    const mutual = days.filter(day => day.user > 0 && day.character > 0);
    let longestStreak = 0, run = 0, previous: number | undefined;
    for (const day of mutual) {
        const ordinal = dayOrdinal(day.date);
        run = previous === ordinal - 1 ? run + 1 : 1;
        longestStreak = Math.max(longestStreak, run);
        previous = ordinal;
    }
    const today = localInteractionDay(now);
    const todayOrdinal = dayOrdinal(today);
    const last = mutual[mutual.length - 1];
    // 昨天已完成的连续日不会因今天还没互发而归零。
    const currentStreak = last && dayOrdinal(last.date) >= todayOrdinal - 1 ? run : 0;
    const todayCounts = byDate.get(today);
    return {
        charId, days, currentStreak, longestStreak,
        todayUser: todayCounts?.user ?? 0, todayCharacter: todayCounts?.character ?? 0,
        mutualDays: mutual.length, updatedAt: now,
    };
}

/** 从消息事实重算并持久化统计；聊天删除与恢复后再次读取会得到准确结果。 */
export async function getWeChatInteractionStats(charId: string, now = Date.now()): Promise<WeChatInteractionStats> {
    if (!charId) throw new Error('缺少联系人编号');
    const stats = countWeChatInteraction(await DB.getMessagesByCharId(charId, true), charId, now);
    await DB.saveAsset(`${PREFIX}${charId}`, JSON.stringify(stats));
    return stats;
}

export async function readSavedWeChatInteractionStats(charId: string): Promise<WeChatInteractionStats | null> {
    const raw = await DB.getAsset(`${PREFIX}${charId}`);
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as WeChatInteractionStats;
        return parsed.charId === charId && Array.isArray(parsed.days) ? parsed : null;
    } catch { return null; }
}

/** 上传图标应保存项目图片池 token（或受支持的图片 URL），不把大块 data URL 塞进 assets JSON。 */
export function resolveWeChatInteractionBadges(
    stats: WeChatInteractionStats,
    settings: WeChatInteractionSettings,
    global: WeChatExperienceGlobal = DEFAULT_WECHAT_EXPERIENCE_GLOBAL,
    images: Partial<Record<WeChatInteractionBadgeId, string>> = {},
): WeChatInteractionBadge[] {
    if (!settings.enabled) return [];
    const thresholds = global.interaction.thresholds;
    const hasHot = stats.todayUser > 0 && stats.todayCharacter > 0
        && stats.todayUser + stats.todayCharacter >= global.interaction.hotMessagesPerDay;
    const candidates: Array<[WeChatInteractionBadgeId, string, boolean]> = [
        ['fire', '火花', stats.currentStreak >= thresholds.fire],
        ['bigFire', '大火花', stats.currentStreak >= thresholds.bigFire],
        ['hot', '聊得火热', hasHot],
        ['boat', '友谊的小船', stats.currentStreak >= thresholds.boat],
        ['ship', '友谊的巨轮', stats.currentStreak >= thresholds.ship],
        ['bond', '羁绊空间', stats.currentStreak >= thresholds.bond],
    ];
    return candidates.filter(([id, , earned]) => earned && settings[id]).map(([id, label]) => ({ id, label, image: images[id] }));
}

export function buildWeChatInteractionRoleContext(badges: readonly WeChatInteractionBadge[], settings: WeChatInteractionSettings): string {
    if (!settings.enabled || !settings.roleAware || !badges.length) return '';
    return `你和对方目前拥有这些微信互动标识：${badges.map(badge => badge.label).join('、')}。这是已发生消息的统计，不要假设尚未发生的聊天。`;
}

/** Per-character custom badge pictures, stored as blob tokens/data URLs. The map is local-only. */
export async function loadWeChatInteractionIcons(charId: string): Promise<Partial<Record<WeChatInteractionBadgeId, string>>> {
    if (!charId) return {};
    try {
        const raw = await DB.getAsset(`${ICON_PREFIX}${charId}`);
        const value = raw ? JSON.parse(raw) : {};
        if (!value || typeof value !== 'object') return {};
        const result: Partial<Record<WeChatInteractionBadgeId, string>> = {};
        for (const id of ['fire', 'bigFire', 'hot', 'boat', 'ship', 'bond'] as const) {
            if (typeof value[id] === 'string' && value[id].trim()) result[id] = value[id];
        }
        return result;
    } catch { return {}; }
}
export async function saveWeChatInteractionIcon(charId: string, badgeId: WeChatInteractionBadgeId, value: string | null): Promise<void> {
    if (!charId) return;
    const icons = await loadWeChatInteractionIcons(charId);
    if (value?.trim()) icons[badgeId] = value.trim(); else delete icons[badgeId];
    await DB.saveAsset(`${ICON_PREFIX}${charId}`, JSON.stringify(icons));
}
