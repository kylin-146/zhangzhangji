export interface MessageNotice {
    charId: string;
    charName: string;
    preview: string;
    count: number;
    at: number;
}

const AUTO_DISMISS_MS = 4200;
let current: MessageNotice | null = null;
let dismissTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const emit = () => {
    for (const listener of [...listeners]) {
        try { listener(); } catch { /* 一个订阅者不能阻断通知刷新 */ }
    }
};

export function getMessageNotice(): MessageNotice | null {
    return current;
}

export function subscribeMessageNotice(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function dismissMessageNotice(): void {
    if (dismissTimer) clearTimeout(dismissTimer);
    dismissTimer = undefined;
    if (!current) return;
    current = null;
    emit();
}

/**
 * 角色消息通知只有一个槽位：
 * - 同一个角色连续发消息，只刷新/累加这一条，不新增弹窗；
 * - 另一个角色发消息，直接替换上一条；
 * - 用户当前开着该角色聊天时，调用方不会调用这里。
 */
export function pushMessageNotice(input: { charId: string; charName?: string; preview?: string }): void {
    if (!input.charId) return;
    const previous = current;
    const sameCharacter = previous?.charId === input.charId;
    current = {
        charId: input.charId,
        charName: input.charName?.trim() || previous?.charName || '角色',
        preview: (input.preview || previous?.preview || '发来了一条消息').replace(/\s+/g, ' ').trim().slice(0, 120),
        count: sameCharacter ? (previous?.count || 1) + 1 : 1,
        at: Date.now(),
    };
    if (dismissTimer) clearTimeout(dismissTimer);
    dismissTimer = setTimeout(() => {
        dismissTimer = undefined;
        if (current?.charId === input.charId) {
            current = null;
            emit();
        }
    }, AUTO_DISMISS_MS);
    emit();
}

/** 测试用：清空单槽位与计时器，不影响生产逻辑。 */
export function resetMessageNoticeForTests(): void {
    if (dismissTimer) clearTimeout(dismissTimer);
    dismissTimer = undefined;
    current = null;
    listeners.clear();
}
