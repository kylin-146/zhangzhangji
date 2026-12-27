import type { APIConfig } from '../types';
import { extractContent, safeFetchJson } from './safeApi';
import { llmApiType, normalizeLlmBaseUrl } from './llmEndpoint';

/** 应用里的一次性文本生成：走用户当前的主对话 API，不写角色记忆、不写钱包流水。 */
export async function generateAiText(
    api: Pick<APIConfig, 'baseUrl' | 'apiKey' | 'model' | 'apiType' | 'temperature'>,
    systemPrompt: string,
    userPrompt: string,
    options?: { maxTokens?: number; signal?: AbortSignal },
): Promise<string> {
    if (!api.baseUrl?.trim() || !api.model?.trim()) throw new Error('请先在设置中配置对话模型。');
    const base = normalizeLlmBaseUrl(api.baseUrl.trim(), llmApiType(api as APIConfig));
    const data = await safeFetchJson(`${base}/chat/completions`, {
        method: 'POST',
        signal: options?.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.apiKey?.trim() || 'sk-none'}` },
        body: JSON.stringify({
            model: api.model,
            messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
            temperature: api.temperature ?? 0.85,
            max_tokens: options?.maxTokens ?? 1200,
            stream: false,
        }),
    });
    const text = extractContent(data).trim();
    if (!text) throw new Error('模型没有返回内容，请重试。');
    return text;
}

/** 模型经常输出 ```json 包裹或前后说明，尽量取出第一个 JSON 对象。 */
export function parseAiJson(text: string): unknown {
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```$/m, '').trim();
    for (const candidate of [cleaned, cleaned.match(/\{[\s\S]*\}/)?.[0]]) {
        if (!candidate) continue;
        try { return JSON.parse(candidate); } catch { /* try next */ }
    }
    return null;
}

/** 批量商品这类接口要求数组；出错时返回空数组，由调用方提示重试。 */
export function parseAiJsonArray(text: string): unknown[] {
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```$/m, '').trim();
    for (const candidate of [cleaned, cleaned.match(/\[[\s\S]*\]/)?.[0]]) {
        if (!candidate) continue;
        try {
            const value = JSON.parse(candidate);
            if (Array.isArray(value)) return value;
        } catch { /* try next */ }
    }
    return [];
}

export const aiJsonText = (value: unknown, maxLength: number): string => typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
