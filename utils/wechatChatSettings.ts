import type { WeChatChatSettings } from '../types';

export interface ResolvedWeChatChatSettings {
    minReplySentencesEnabled: boolean;
    minReplySentences: number;
    maxReplySentencesEnabled: boolean;
    maxReplySentences: number;
    sendAllAtOnce: boolean;
    typingSpeedCustom: boolean;
    typingSpeedScale: number;
    autoReplyDelaySeconds: number;
}

export const DEFAULT_WECHAT_CHAT_SETTINGS: ResolvedWeChatChatSettings = {
    minReplySentencesEnabled: false,
    minReplySentences: 1,
    maxReplySentencesEnabled: false,
    maxReplySentences: 4,
    sendAllAtOnce: false,
    typingSpeedCustom: false,
    typingSpeedScale: 1,
    autoReplyDelaySeconds: 2,
};

const int = (value: unknown, fallback: number, min: number, max: number): number => {
    const parsed = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
    return Math.min(max, Math.max(min, parsed));
};
const float = (value: unknown, fallback: number, min: number, max: number): number => {
    const parsed = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, parsed));
};

export function resolveWeChatChatSettings(input: WeChatChatSettings | undefined | null): ResolvedWeChatChatSettings {
    const value = input || {};
    const min = int(value.minReplySentences, DEFAULT_WECHAT_CHAT_SETTINGS.minReplySentences, 1, 30);
    const max = int(value.maxReplySentences, DEFAULT_WECHAT_CHAT_SETTINGS.maxReplySentences, 1, 30);
    const minEnabled = value.minReplySentencesEnabled === true;
    const maxEnabled = value.maxReplySentencesEnabled === true;
    return {
        minReplySentencesEnabled: minEnabled,
        minReplySentences: min,
        maxReplySentencesEnabled: maxEnabled,
        // 只有两项都开启时才要求上限不小于下限；关闭最少句数后不应悄悄抬高上限。
        maxReplySentences: minEnabled && maxEnabled ? Math.max(min, max) : max,
        sendAllAtOnce: value.sendAllAtOnce === true,
        typingSpeedCustom: value.typingSpeedCustom === true,
        typingSpeedScale: float(value.typingSpeedScale, 1, 0.5, 2),
        autoReplyDelaySeconds: int(value.autoReplyDelaySeconds, 2, 0, 120),
    };
}

export function autoReplyDelayMs(settings: WeChatChatSettings | undefined | null): number {
    return resolveWeChatChatSettings(settings).autoReplyDelaySeconds * 1000;
}

export function typingSpeedScale(settings: WeChatChatSettings | undefined | null): number {
    const resolved = resolveWeChatChatSettings(settings);
    return resolved.typingSpeedCustom ? resolved.typingSpeedScale : 1;
}

/** 输出设定只负责“最少/最多句数”，最多句数不会截断副作用标签。 */
export function buildWeChatOutputInstruction(settings: WeChatChatSettings | undefined | null): string {
    const resolved = resolveWeChatChatSettings(settings);
    if (!resolved.minReplySentencesEnabled && !resolved.maxReplySentencesEnabled) return '';
    const range: string[] = [];
    if (resolved.minReplySentencesEnabled) range.push(`至少 ${resolved.minReplySentences} 句`);
    if (resolved.maxReplySentencesEnabled) range.push(`最多 ${resolved.maxReplySentences} 句`);
    return [
        '### 回复篇幅（本轮输出设定）',
        `本轮回复请控制在${range.join('、')}。一句指一个自然句或一条独立气泡；保持自然语气，不要为了凑句数重复，也不要把动作、系统指令或内心独白硬塞进正文。`,
        '如果同时有工具/卡片/语音等副作用，正文仍按这个句数范围写；优先保住真正需要说的话。',
    ].join('\n');
}
