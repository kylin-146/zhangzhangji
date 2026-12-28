/**
 * 手机通知中心的本机时间线。
 *
 * 与 MessageNoticeBanner 的单槽位横幅分开：横幅只负责当下 4 秒的一闪，
 * 这里保留最近 80 条消息，刷新或重新打开 蟑蟑机后仍可下拉查看。
 * 只存在当前设备 localStorage，不上云、不进用户备份。
 */

export type SystemNotificationKind = 'message' | 'system';
export type SystemNotificationTone = 'message' | 'success' | 'error' | 'info';

export interface SystemNotificationEntry {
    id: string;
    kind: SystemNotificationKind;
    title: string;
    body: string;
    at: number;
    appId?: string;
    appName?: string;
    charId?: string;
    tone: SystemNotificationTone;
    /** 同一角色/同一类系统提醒在短时间内合并，只保留最新一条。 */
    dedupeKey?: string;
    count: number;
    read: boolean;
}

export interface SystemNotificationInput {
    kind: SystemNotificationKind;
    title: string;
    body: string;
    at?: number;
    appId?: string;
    appName?: string;
    charId?: string;
    tone?: SystemNotificationTone;
    dedupeKey?: string;
}

export const SYSTEM_NOTIFICATION_STORAGE_KEY = 'sully.system-notifications.v1';
export const SYSTEM_NOTIFICATION_LIMIT = 80;
export const SYSTEM_NOTIFICATION_DEDUPE_WINDOW_MS = 10 * 60 * 1000;

const listeners = new Set<() => void>();
let sequence = 0;

function loadStored(): SystemNotificationEntry[] {
    if (typeof localStorage === 'undefined') return [];
    try {
        const parsed = JSON.parse(localStorage.getItem(SYSTEM_NOTIFICATION_STORAGE_KEY) || '[]');
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((item): item is SystemNotificationEntry =>
            !!item && typeof item.id === 'string' && typeof item.title === 'string'
            && typeof item.body === 'string' && typeof item.at === 'number'
            && (item.kind === 'message' || item.kind === 'system'),
        ).map(item => ({
            ...item,
            count: typeof item.count === 'number' && item.count > 0 ? item.count : 1,
            read: item.read === true,
            tone: item.tone || (item.kind === 'message' ? 'message' : 'info'),
        })).slice(0, SYSTEM_NOTIFICATION_LIMIT);
    } catch {
        return [];
    }
}

let items: SystemNotificationEntry[] = loadStored();

function emit() {
    for (const listener of [...listeners]) {
        try { listener(); } catch { /* 一个订阅者出错不能挡住别的界面刷新 */ }
    }
}

function persist() {
    if (typeof localStorage === 'undefined') return;
    try { localStorage.setItem(SYSTEM_NOTIFICATION_STORAGE_KEY, JSON.stringify(items)); } catch { /* 存储满/隐私模式时保留内存记录 */ }
}

function commit(next: SystemNotificationEntry[]) {
    items = next;
    persist();
    emit();
}

export function getSystemNotifications(): SystemNotificationEntry[] {
    return items;
}

export function subscribeSystemNotifications(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

/**
 * 记一条手机消息。成功只返回新增/合并后的条目；空正文不记。
 * dedupeKey 相同的连续提醒在 10 分钟内合并为最新一条，并累加 count。
 */
export function pushSystemNotification(input: SystemNotificationInput): SystemNotificationEntry | null {
    const title = (input.title || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const body = (input.body || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!title || !body) return null;
    const now = typeof input.at === 'number' && Number.isFinite(input.at) ? input.at : Date.now();
    const dedupeKey = input.dedupeKey?.trim()
        || (input.kind === 'message' && input.charId ? `char:${input.charId}` : undefined);
    if (dedupeKey) {
        const index = items.findIndex(item => item.dedupeKey === dedupeKey && Math.abs(now - item.at) <= SYSTEM_NOTIFICATION_DEDUPE_WINDOW_MS);
        if (index >= 0) {
            const previous = items[index];
            const merged: SystemNotificationEntry = {
                ...previous,
                ...input,
                id: previous.id,
                title,
                body,
                at: now,
                tone: input.tone || previous.tone,
                dedupeKey,
                count: (previous.count || 1) + 1,
                read: false,
            };
            commit([merged, ...items.filter((_, i) => i !== index)]);
            return merged;
        }
    }
    const entry: SystemNotificationEntry = {
        id: `${now}-${sequence++}`,
        kind: input.kind,
        title,
        body,
        at: now,
        appId: input.appId,
        appName: input.appName,
        charId: input.charId,
        tone: input.tone || (input.kind === 'message' ? 'message' : 'info'),
        dedupeKey,
        count: 1,
        read: false,
    };
    commit([entry, ...items].slice(0, SYSTEM_NOTIFICATION_LIMIT));
    return entry;
}

/** 打开通知中心时调用：清掉未读小点，但保留条目供回看。 */
export function markSystemNotificationsRead(): void {
    if (!items.some(item => !item.read)) return;
    commit(items.map(item => item.read ? item : { ...item, read: true }));
}

export function clearSystemNotifications(): void {
    if (!items.length) return;
    commit([]);
}

export function removeSystemNotification(id: string): void {
    if (!items.some(item => item.id === id)) return;
    commit(items.filter(item => item.id !== id));
}

export function resetSystemNotificationsForTests(): void {
    items = [];
    sequence = 0;
    if (typeof localStorage !== 'undefined') {
        try { localStorage.removeItem(SYSTEM_NOTIFICATION_STORAGE_KEY); } catch { /* ignore */ }
    }
    emit();
}

/** 给通知中心显示的时间：刚刚 / N 分钟前 / 今天 HH:mm / 昨天 / 几月几日。 */
export function formatSystemNotificationTime(at: number, now = Date.now()): string {
    const diff = Math.max(0, now - at);
    if (diff < 60_000) return '刚刚';
    if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)}分钟前`;
    const date = new Date(at);
    const today = new Date(now);
    const sameDay = date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
    const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    if (sameDay) return hhmm;
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate()) return '昨天';
    return `${date.getMonth() + 1}月${date.getDate()}日`;
}
