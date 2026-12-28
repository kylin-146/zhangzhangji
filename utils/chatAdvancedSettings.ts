import type { APIConfig, ChatActingMode, ChatAdvancedSettings, ChatStreamMode, CharacterProfile } from '../types';

/** 聊天设置 → 进阶控制。字段保存在角色本机资料，缺省时全部跟随原行为。 */
export const DEFAULT_CHAT_ADVANCED_TEMPERATURE = 0.85;

export interface ResolvedChatAdvancedSettings {
    temperatureEnabled: boolean;
    temperature: number;
    streamMode: ChatStreamMode;
    actingMode: ChatActingMode;
}

const clampTemperature = (value: unknown, fallback: number): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.round(Math.max(0, Math.min(2, value)) * 20) / 20;
};

export function resolveChatAdvancedSettings(input?: ChatAdvancedSettings | null): ResolvedChatAdvancedSettings {
    const value = input || {};
    const streamMode: ChatStreamMode = value.streamMode === 'on' || value.streamMode === 'off' ? value.streamMode : 'inherit';
    const actingMode: ChatActingMode = value.actingMode === 'light' || value.actingMode === 'director' ? value.actingMode : 'off';
    return {
        temperatureEnabled: value.temperatureEnabled === true,
        temperature: clampTemperature(value.temperature, DEFAULT_CHAT_ADVANCED_TEMPERATURE),
        streamMode,
        actingMode,
    };
}

/** 专属温度覆盖 API 解析后的 temperature；关闭时严格返回原对象。 */
export function applyChatTemperatureOverride<T extends Pick<APIConfig, 'temperature'>>(
    api: T,
    advanced: ChatAdvancedSettings | null | undefined,
): T {
    const resolved = resolveChatAdvancedSettings(advanced);
    return resolved.temperatureEnabled ? { ...api, temperature: resolved.temperature } : api;
}

/** 流式模式覆盖：跟随全局时不改，开/关时写 stream。 */
export function applyChatStreamOverride<T extends Pick<APIConfig, 'stream'>>(
    api: T,
    advanced: ChatAdvancedSettings | null | undefined,
): T {
    const { streamMode } = resolveChatAdvancedSettings(advanced);
    if (streamMode === 'inherit') return api;
    return { ...api, stream: streamMode === 'on' };
}

/** 提供给聊天请求的有角色表演指导；不改变调用次数，也不额外请求。 */
export function buildChatActingInstruction(mode: ChatActingMode | undefined | null): string {
    if (mode !== 'light' && mode !== 'director') return '';
    if (mode === 'light') {
        return [
            '',
            '### 演艺模式（轻量）',
            '回复前先看看当下是什么场景、对方是什么语气、你们的关系和之前发生了什么。按角色本人的性格、经历和相处方式自然反应；情绪会延续到之后的对话，不要因为对方哄一句就立刻当作什么都没发生。保持自然聊天，不需要写表演分析或括号旁白。',
        ].join('\n');
    }
    return [
        '',
        '### 演艺模式（导演）',
        '回复前先判断当下场景、双方关系、对方情绪和这段时间说过的话，再按角色本人的性格、经历、行为习惯和立场作出反应。保持情绪连续：生气、委屈、警惕或心动要延续到之后几轮，不会因为对方哄一句就立刻消气或翻篇。表达克制而有层次，让动作、语气和内容互相印证；不要解释自己在演戏，也不要写舞台说明，只输出角色真正会发出的内容。',
    ].join('\n');
}

/** 给聊天设置面板的默认草稿值：未开启专属温度时展示当前生效温度。 */
export function draftChatAdvancedSettings(character: Pick<CharacterProfile, 'chatAdvanced'> | null | undefined, fallbackTemperature: number): ResolvedChatAdvancedSettings {
    const resolved = resolveChatAdvancedSettings(character?.chatAdvanced);
    return { ...resolved, temperature: resolved.temperatureEnabled ? resolved.temperature : clampTemperature(fallbackTemperature, DEFAULT_CHAT_ADVANCED_TEMPERATURE) };
}
