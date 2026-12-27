import type { APIConfig, CharacterProfile, UserProfile } from '../types';
import { ContextBuilder } from './context';
import { resolveDialogueApi } from './characterApi';
import { llmApiType, normalizeLlmBaseUrl } from './llmEndpoint';
import { extractContent, safeFetchJson } from './safeApi';
import { aiJsonText, parseAiJson } from './aiTextGeneration';
import { generateAiImageForCharacter } from './aiImage';
import { bilibiliPlaceholderCover } from './bilibili';

export interface BilibiliVideoDraft {
    title: string;
    description: string;
    tags: string[];
    slides: string[];
    coverPrompt: string;
}

export interface BilibiliLiveDraft {
    title: string;
    description: string;
    script: string[];
}

async function askCharacterJson(
    character: CharacterProfile,
    userProfile: UserProfile,
    apiConfig: APIConfig,
    prompt: string,
    purpose: string,
    maxTokens = 1200,
): Promise<unknown> {
    const api = resolveDialogueApi(apiConfig, character);
    if (!api.baseUrl?.trim() || !api.model?.trim()) throw new Error('请先在设置中配置对话模型。');
    const base = normalizeLlmBaseUrl(api.baseUrl, llmApiType(api));
    const messages = await ContextBuilder.buildCharacterRequest({ char: character, user: userProfile, scene: 'apps.live' }, [
        { role: 'user', content: prompt },
    ]);
    const data = await safeFetchJson(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.apiKey?.trim() || 'sk-none'}` },
        body: JSON.stringify({ model: api.model, messages, temperature: api.temperature ?? 0.85, max_tokens: maxTokens, stream: false }),
    }, 0, 0, { appId: 'bilibili', appName: '哔哩哔哩', charId: character.id, charName: character.name, purpose });
    return parseAiJson(extractContent(data));
}

function text(value: unknown, maxLength: number): string {
    return aiJsonText(value, maxLength).replace(/\s+/g, ' ').trim();
}

function lines(value: unknown, count: number, maxLength: number): string[] {
    if (!Array.isArray(value)) return [];
    return value.map(item => text(item, maxLength)).filter(Boolean).slice(0, count);
}

/**
 * AI 主动投稿：用角色的口吻生成标题、简介、标签、分段字幕和封面描述。
 * 第一版用「封面 + 分段字幕」承载 AI 视频；用户手动上传的视频仍走真实 video 播放。
 */
export async function generateAiBilibiliVideoDraft(
    character: CharacterProfile,
    userProfile: UserProfile,
    apiConfig: APIConfig,
): Promise<BilibiliVideoDraft> {
    const raw = await askCharacterJson(
        character,
        userProfile,
        apiConfig,
        `现在是你自己的视频账号运营时间。请以${character.name}的身份和口吻，写一条准备发布的视频。
内容要符合你的人设、最近的生活和此刻的心情；可以聊日常、兴趣、吐槽或一个突然冒出来的念头。不是给用户写回复，不要提到“用户让我发”“系统”。
只输出一个 JSON 对象，不要 Markdown，不要代码块：
{"title":"不超过36个字","description":"不超过120个字","tags":["最多5个短标签"],"slides":["每行一条字幕，3到8行，每行不超过70字"],"coverPrompt":"用于生成封面的画面描述，不含文字"}`,
        '生成视频投稿',
        1200,
    ) as { title?: unknown; description?: unknown; tags?: unknown; slides?: unknown; coverPrompt?: unknown } | null;
    const title = text(raw?.title, 80);
    const slides = lines(raw?.slides, 8, 160);
    if (!title || slides.length === 0) throw new Error('模型没有返回完整的视频稿，请重试。');
    return {
        title,
        description: text(raw?.description, 300),
        tags: lines(raw?.tags, 5, 24),
        slides,
        coverPrompt: text(raw?.coverPrompt, 240) || `${character.name}的生活视频封面`,
    };
}

export async function generateAiBilibiliLiveDraft(
    character: CharacterProfile,
    userProfile: UserProfile,
    apiConfig: APIConfig,
): Promise<BilibiliLiveDraft> {
    const raw = await askCharacterJson(
        character,
        userProfile,
        apiConfig,
        `现在是你主动开直播的时间。请以${character.name}的身份，想一个自然、具体、符合你当前生活的直播主题，并写一段直播台词。
只输出一个 JSON 对象，不要 Markdown，不要代码块：
{"title":"不超过32个字的直播标题","description":"不超过80个字的直播简介","script":["每行一段直播台词，5到12段，每段不超过120字"]}`,
        '生成直播内容',
        1200,
    ) as { title?: unknown; description?: unknown; script?: unknown } | null;
    const title = text(raw?.title, 80);
    const script = lines(raw?.script, 12, 260);
    if (!title || script.length === 0) throw new Error('模型没有返回完整的直播台词，请重试。');
    return {
        title,
        description: text(raw?.description, 160),
        script,
    };
}

/**
 * 生成视频封面。图片模型不可用或角色外观不可读时退回角色头像/渐变占位图，
 * 不阻塞文字视频发布（角色头像由调用方作为 fallback 传入）。
 */
export async function generateBilibiliCover(
    character: CharacterProfile,
    prompt: string,
    fallback: string | undefined,
): Promise<string> {
    try {
        const result = await generateAiImageForCharacter({
            character,
            scene: prompt,
            intent: 'requested',
            allowRemote: false,
        });
        if (result.ok) return result.content;
    } catch {
        /* 没有生图模型或生图失败时使用头像/占位图 */
    }
    if (fallback?.trim()) return fallback;
    return bilibiliPlaceholderCover(character.name);
}
