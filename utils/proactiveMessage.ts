import type { Message, ProactiveMessageLevel, ProactiveMessageSettings } from '../types';
import { AMSG_SILENT_MARK } from './amsgFirePack';

/** 「角色主动来找你」的本机调节。开关就是 CharacterProfile.proactiveMessage 是否存在。 */
export interface ResolvedProactiveMessageSettings {
    level: ProactiveMessageLevel;
    realPersonMode: boolean;
    backoff: ProactiveMessageLevel;
    initiative: number;
    limitEnabled: boolean;
    limitPerDay: number;
}

export const PROACTIVE_MESSAGE_DEFAULTS: ResolvedProactiveMessageSettings = {
    level: 'normal',
    realPersonMode: false,
    backoff: 'normal',
    initiative: 0,
    limitEnabled: false,
    limitPerDay: 3,
};

export const PROACTIVE_MESSAGE_LEVELS: readonly ProactiveMessageLevel[] = ['low', 'normal', 'high'];
export const PROACTIVE_MESSAGE_INITIATIVE_STEPS = [-40, -20, 0, 20, 40] as const;
export const PROACTIVE_MESSAGE_META_KEY = 'proactiveMessage';

/** 固定频率：低 4 小时、中 2 小时、高 1 小时。数字只是给主动搭话定一个底，再按主动度和退让程度调整。 */
const LEVEL_GAP_MS: Record<ProactiveMessageLevel, number> = {
    low: 4 * 60 * 60_000,
    normal: 2 * 60 * 60_000,
    high: 60 * 60_000,
};

/** 真人模式每隔多久才向模型问一次「想不想主动找 TA」。避免每次扫都发一次请求。 */
export const REAL_PERSON_CHECK_INTERVAL_MS = 30 * 60_000;
/** 刚说过话时不打断，至少隔这么久才让真人模式判一次。 */
export const REAL_PERSON_MIN_MESSAGE_GAP_MS = 5 * 60_000;
export const MIN_PROACTIVE_MESSAGE_GAP_MS = 15 * 60_000;

const isLevel = (value: unknown): value is ProactiveMessageLevel =>
    value === 'low' || value === 'normal' || value === 'high';

export const normalizeProactiveInitiative = (value: unknown): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    const clamped = Math.max(-40, Math.min(40, value));
    return Math.round(clamped / 20) * 20;
};

export const normalizeProactiveLimitPerDay = (value: unknown): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return PROACTIVE_MESSAGE_DEFAULTS.limitPerDay;
    return Math.max(1, Math.min(20, Math.round(value)));
};

export function resolveProactiveMessageSettings(input?: ProactiveMessageSettings | null): ResolvedProactiveMessageSettings {
    const value = input || {};
    return {
        level: isLevel(value.level) ? value.level : PROACTIVE_MESSAGE_DEFAULTS.level,
        realPersonMode: value.realPersonMode === true,
        backoff: isLevel(value.backoff) ? value.backoff : PROACTIVE_MESSAGE_DEFAULTS.backoff,
        initiative: normalizeProactiveInitiative(value.initiative),
        limitEnabled: value.limitEnabled === true,
        limitPerDay: normalizeProactiveLimitPerDay(value.limitPerDay),
    };
}

/** 你不回的时候，按退让程度把下一次等得更久。低调退得最快，热情最不容易退。 */
export function proactiveBackoffFactor(backoff: ProactiveMessageLevel, unansweredCount: number): number {
    const unanswered = Math.max(0, Math.floor(unansweredCount));
    if (backoff === 'low') return 1 + 0.75 * unanswered;
    if (backoff === 'high') return 1 + 0.15 * unanswered;
    return 1 + 0.4 * unanswered;
}

/** 固定频率的等待时间：档位决定基础间隔，主动度调整快慢，退让程度按未回复次数拉长。 */
export function proactiveMessageGapMs(settings: ProactiveMessageSettings | undefined | null, unansweredCount = 0): number {
    const resolved = resolveProactiveMessageSettings(settings);
    const initiativeFactor = 1 - resolved.initiative / 100;
    const raw = LEVEL_GAP_MS[resolved.level] * initiativeFactor * proactiveBackoffFactor(resolved.backoff, unansweredCount);
    return Math.max(MIN_PROACTIVE_MESSAGE_GAP_MS, Math.round(raw));
}

/** 真人模式多久问一次模型；主动度同样影响快慢，退让程度按未回复次数拉长。 */
export function realPersonCheckGapMs(settings: ProactiveMessageSettings | undefined | null, unansweredCount = 0): number {
    const resolved = resolveProactiveMessageSettings(settings);
    const initiativeFactor = 1 - resolved.initiative / 100;
    return Math.max(MIN_PROACTIVE_MESSAGE_GAP_MS, Math.round(
        REAL_PERSON_CHECK_INTERVAL_MS * initiativeFactor * proactiveBackoffFactor(resolved.backoff, unansweredCount),
    ));
}

export const isLocalProactiveMessage = (message: Pick<Message, 'role' | 'metadata'>): boolean =>
    message.role === 'assistant' && message.metadata?.[PROACTIVE_MESSAGE_META_KEY] === true;

export interface ProactiveMessageStats {
    /** 上一条用户消息之后，角色主动发过来的次数（连续没回）。 */
    unanswered: number;
    /** 今天（本机日期）已经主动发过来的次数。 */
    today: number;
}

export function countProactiveMessageStats(messages: readonly Pick<Message, 'role' | 'timestamp' | 'metadata'>[], now: number): ProactiveMessageStats {
    let lastUserAt = -Infinity;
    for (const message of messages) {
        if (message.role === 'user' && message.timestamp > lastUserAt) lastUserAt = message.timestamp;
    }
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const startAt = start.getTime();
    let unanswered = 0;
    let today = 0;
    for (let i = 0; i < messages.length; i++) {
        const message = messages[i];
        if (!isLocalProactiveMessage(message)) continue;
        if (message.timestamp > lastUserAt) unanswered++;
        if (message.timestamp >= startAt && message.timestamp <= now) today++;
    }
    return { unanswered, today };
}

export interface ProactiveMessageGateInput {
    settings: ProactiveMessageSettings | undefined | null;
    lastMessageAt: number;
    now: number;
    unansweredCount?: number;
    todayCount?: number;
    /** 上一次向模型发问（真人模式）或生成尝试的时刻。 */
    lastCheckAt?: number;
}

export interface ProactiveMessageGateResult {
    due: boolean;
    /** 距上次消息所需的等待（固定模式为本次间隔，真人模式为两次检查的最短间隔）。 */
    gapMs?: number;
}

export function proactiveMessageDue(input: ProactiveMessageGateInput): ProactiveMessageGateResult {
    if (!input.settings) return { due: false };
    const settings = resolveProactiveMessageSettings(input.settings);
    if (settings.limitEnabled && (input.todayCount ?? 0) >= settings.limitPerDay) {
        return { due: false };
    }
    const sinceLastMessage = input.now - input.lastMessageAt;
    if (!settings.realPersonMode) {
        const gapMs = proactiveMessageGapMs(settings, input.unansweredCount ?? 0);
        return { due: sinceLastMessage >= gapMs, gapMs };
    }
    if (sinceLastMessage < REAL_PERSON_MIN_MESSAGE_GAP_MS) return { due: false };
    const gapMs = realPersonCheckGapMs(settings, input.unansweredCount ?? 0);
    const sinceCheck = input.now - (input.lastCheckAt ?? 0);
    return { due: sinceCheck >= gapMs, gapMs };
}

/** 角色在真人模式里决定这次不开口时的标记。 */
export function isProactiveSilentReply(text: string): boolean {
    return text.trim() === AMSG_SILENT_MARK;
}

export function buildProactiveMessageInstruction(input: {
    userName: string;
    settings: ProactiveMessageSettings | undefined | null;
    now: number;
}): string {
    const settings = resolveProactiveMessageSettings(input.settings);
    const name = input.userName || '对方';
    const lines: string[] = [
        '【你主动来找对方】',
        `现在${name}没有给你发来新消息。`,
    ];
    if (settings.realPersonMode) {
        lines.push(
            `要不要主动给${name}发消息、现在是不是合适的时机，都由你自己按人设、你们的关系和此刻的心情决定。`,
            '不想找、只是想安静一会儿，就整段只输出 ' + AMSG_SILENT_MARK + '，不要写别的字，也不要解释。',
            `真的想找时，用你平时的口吻自然发一条消息给${name}；不要提系统、排程、主动度或这段说明。`,
        );
    } else {
        lines.push(
            `此刻你忽然想起${name}，想主动和${name}说说话。用你平时的口吻自然发出这条消息，不要提系统、排程、主动度或这段说明。`,
        );
    }
    if (settings.initiative !== 0) {
        const signed = settings.initiative > 0 ? `+${settings.initiative}%` : `${settings.initiative}%`;
        lines.push(settings.initiative > 0
            ? `（此刻你的主动度是 ${signed}，比平时更容易主动联系对方，想说的话就自然说出来。）`
            : `（此刻你的主动度是 ${signed}，比平时更克制一些${settings.realPersonMode ? '；拿不准就选择不说。' : '，开口可以更简短。'}）`);
    }
    return lines.join('\n');
}
