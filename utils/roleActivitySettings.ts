/**
 * 设置 → 角色消息 → 后台活动：全局的本机主动搭话节奏。
 * 每个角色是否参与仍由 CharacterProfile.proactiveMessage 决定，这里管全局总开关、
 * 检测间隔、勿扰、离开后自动弹出、活动提示、封面图与每日随机抽取。
 */

export interface RoleActivitySettings {
    /** 后台活动总开关：关掉后本机的主动消息不再自动触发（立即试看仍可用）。 */
    enabled: boolean;
    /** 再扫一次角色主动消息至少要隔多少分钟。 */
    checkIntervalMinutes: number;
    /** 离开够久就自动弹出：离开够久后不等角色自己的固定间隔，立刻触发一次检查。 */
    awayPopupEnabled: boolean;
    /** 离开多久才算（分钟）。 */
    awayThresholdMinutes: number;
    /** 勿扰时间：这段时间内不自动生成主动消息。 */
    quietHoursEnabled: boolean;
    quietStartMinutes: number;
    quietEndMinutes: number;
    /** 主动消息到达时，显示提示气泡。 */
    showActivityTip: boolean;
    /** 主动消息里允许角色顺带发一张自动生图的封面。 */
    autoCoverImage: boolean;
    /** 随机抽人主动来找你。 */
    randomPickEnabled: boolean;
    randomPickPerDay: number;
    /** 随机抽取时排除的角色 id。 */
    randomPickExcludedIds: string[];
}

export const ROLE_ACTIVITY_SETTINGS_KEY = 'sully-role-activity-v1';
export const DEFAULT_ROLE_ACTIVITY_SETTINGS: RoleActivitySettings = {
    enabled: true,
    checkIntervalMinutes: 60,
    awayPopupEnabled: true,
    awayThresholdMinutes: 120,
    quietHoursEnabled: false,
    quietStartMinutes: 23 * 60,
    quietEndMinutes: 7 * 60,
    showActivityTip: true,
    autoCoverImage: false,
    randomPickEnabled: false,
    randomPickPerDay: 2,
    randomPickExcludedIds: [],
};

const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.max(min, Math.min(max, Math.round(value)));
};
const minuteOfDay = (value: unknown, fallback: number): number => clampInt(value, fallback, 0, 1439);

export function normalizeRoleActivitySettings(value: unknown): RoleActivitySettings {
    const saved = value && typeof value === 'object' ? value as Partial<RoleActivitySettings> : {};
    const excluded = Array.isArray(saved.randomPickExcludedIds)
        ? [...new Set(saved.randomPickExcludedIds.filter((id): id is string => typeof id === 'string' && id.length > 0))]
        : [];
    return {
        enabled: saved.enabled !== false,
        checkIntervalMinutes: clampInt(saved.checkIntervalMinutes, DEFAULT_ROLE_ACTIVITY_SETTINGS.checkIntervalMinutes, 5, 720),
        awayPopupEnabled: saved.awayPopupEnabled !== false,
        awayThresholdMinutes: clampInt(saved.awayThresholdMinutes, DEFAULT_ROLE_ACTIVITY_SETTINGS.awayThresholdMinutes, 10, 1440),
        quietHoursEnabled: saved.quietHoursEnabled === true,
        quietStartMinutes: minuteOfDay(saved.quietStartMinutes, DEFAULT_ROLE_ACTIVITY_SETTINGS.quietStartMinutes),
        quietEndMinutes: minuteOfDay(saved.quietEndMinutes, DEFAULT_ROLE_ACTIVITY_SETTINGS.quietEndMinutes),
        showActivityTip: saved.showActivityTip !== false,
        autoCoverImage: saved.autoCoverImage === true,
        randomPickEnabled: saved.randomPickEnabled === true,
        randomPickPerDay: clampInt(saved.randomPickPerDay, DEFAULT_ROLE_ACTIVITY_SETTINGS.randomPickPerDay, 1, 10),
        randomPickExcludedIds: excluded,
    };
}

export function loadRoleActivitySettings(): RoleActivitySettings {
    try {
        return normalizeRoleActivitySettings(JSON.parse(localStorage.getItem(ROLE_ACTIVITY_SETTINGS_KEY) || 'null'));
    } catch {
        return { ...DEFAULT_ROLE_ACTIVITY_SETTINGS };
    }
}

export function saveRoleActivitySettings(value: RoleActivitySettings): RoleActivitySettings {
    const next = normalizeRoleActivitySettings(value);
    try { localStorage.setItem(ROLE_ACTIVITY_SETTINGS_KEY, JSON.stringify(next)); } catch { /* WebView 存储不可用时只作用于当前会话 */ }
    return next;
}

/** 分钟数转 input[type=time] 的 HH:mm。 */
export function minutesToTimeInput(minutes: number): string {
    const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function timeInputToMinutes(value: string, fallback: number): number {
    const match = /^(\d{1,2}):(\d{2})$/.exec(value);
    if (!match) return fallback;
    const hour = Number(match[1]), minute = Number(match[2]);
    return hour >= 0 && hour < 24 && minute >= 0 && minute < 60 ? hour * 60 + minute : fallback;
}

/** 勿扰时段按用户设备当地时间判定，支持跨零点。 */
export function isRoleActivityQuietNow(settings: RoleActivitySettings, now: number): boolean {
    if (!settings.quietHoursEnabled) return false;
    if (settings.quietStartMinutes === settings.quietEndMinutes) return false;
    const date = new Date(now);
    const minutes = date.getHours() * 60 + date.getMinutes();
    return settings.quietStartMinutes < settings.quietEndMinutes
        ? minutes >= settings.quietStartMinutes && minutes < settings.quietEndMinutes
        : minutes >= settings.quietStartMinutes || minutes < settings.quietEndMinutes;
}

export function roleActivityDateKey(now: number): string {
    const date = new Date(now);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
