import type { APIConfig, CharacterProfile } from '../types';
import { generateAiText, parseAiJson } from './aiTextGeneration';
import { resolveDialogueApi } from './characterApi';
import {
    domainOf, normalizeGeneratedPage, normalizeSearchHits,
    type BrowserPageLink, type BrowserPageSection, type BrowserPageSnapshot, type BrowserSearchHit,
} from './browserStore';

function jsonObject(raw: string): any {
    const parsed = parseAiJson(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('模型没有返回有效的网页数据');
    return parsed;
}

function cleanText(value: unknown, max: number): string {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export async function generateBrowserSearch(query: string, apiConfig: APIConfig): Promise<BrowserSearchHit[]> {
    const raw = await generateAiText(apiConfig,
        `你是手机里的 AI 搜索助手。根据用户搜索词生成一个真实感的搜索结果页。只能输出 JSON 对象，不要 Markdown、不要代码块：
{"results":[{"title":"搜索结果标题","url":"https://...","domain":"域名","description":"80字以内的摘要"}]}
生成 5 到 8 条结果，覆盖不同角度的网页；网址可以是真实风格的模拟网址。不要编造用户个人信息。摘要不要使用 HTML。`,
        `搜索词：${query}`, { maxTokens: 1200 });
    const rawRows = jsonObject(raw).results;
    const results = normalizeSearchHits(rawRows);
    if (results.length < 3) throw new Error('搜索模型没有返回足够的结果，请重试');
    return results;
}

export async function generateBrowserPage(hit: Pick<BrowserSearchHit, 'title' | 'url' | 'domain' | 'description'>, apiConfig: APIConfig): Promise<BrowserPageSnapshot> {
    const raw = await generateAiText(apiConfig,
        `你在模拟一个手机浏览器的网站页面。请为下面这个搜索结果写一个可阅读的仿网页内容。只能输出 JSON 对象，不要 Markdown、不要代码块：
{"title":"页面标题","summary":"一段简介","sections":[{"heading":"小节标题","text":"正文段落，200到500字","bullets":["可选要点"]}],"links":[{"title":"相关阅读标题","url":"https://..."}]}
按域名和标题判断网站类型（新闻、百科、论坛、视频、商店或文档），使用相应语气。正文只输出纯文本、数组和 JSON；不要使用 HTML、脚本和真实用户隐私。`,
        `结果标题：${hit.title}\n网址：${hit.url}\n域名：${hit.domain}\n搜索结果摘要：${hit.description}`,
        { maxTokens: 1800 });
    const object = jsonObject(raw);
    const page = normalizeGeneratedPage({
        ...object,
        title: cleanText(object.title, 160) || hit.title,
        url: hit.url, domain: hit.domain,
        summary: cleanText(object.summary, 500) || hit.description,
        links: Array.isArray(object.links) ? object.links : [],
    }, { url: hit.url, title: hit.title, summary: hit.description });
    if (!page.sections.length) throw new Error('网页模型没有返回正文内容，请重试');
    return page;
}

export interface CharacterBrowserDraft {
    searches: Array<{ query: string }>;
    visits: Array<{ title: string; url: string; domain: string; summary: string }>;
}

export async function generateCharacterBrowserHistory(character: CharacterProfile, apiConfig: APIConfig): Promise<CharacterBrowserDraft> {
    const api = resolveDialogueApi(apiConfig, character);
    const recent = [
        ...(character.phoneState?.records || []).slice(-4).map(record => `${record.title}：${record.detail}`),
        ...(character.memories || []).slice(-3).map(memory => memory.summary),
    ].filter(Boolean).slice(-7).join('\n');
    const persona = [
        `角色名：${character.name}`,
        character.description ? `简介：${character.description}` : '',
        character.systemPrompt ? `核心设定：${character.systemPrompt.slice(0, 3000)}` : '',
        recent ? `最近生活片段：\n${recent}` : '',
    ].filter(Boolean).join('\n');
    const raw = await generateAiText(api,
        `你正在根据角色的人设、近期生活和兴趣，生成这个角色自己的手机浏览器记录。记录要像 TA 真实会搜索和阅读的东西，不要写用户让 TA 做的事。只能输出 JSON 对象，不要 Markdown、不要代码块：
{"searches":[{"query":"搜索关键词"}],"visits":[{"title":"网页标题","url":"https://...","domain":"域名","summary":"一句话说明 TA 为什么看这个页面"}]}
生成 4 到 6 条搜索记录、3 到 5 条访问记录，关键词自然、领域分散，和角色生活有关。`,
        persona, { maxTokens: 1200 });
    const object = jsonObject(raw);
    const searches = Array.isArray(object.searches)
        ? object.searches.map((item: any) => ({ query: cleanText(typeof item === 'string' ? item : item?.query, 80) })).filter((item: { query: string }) => item.query).slice(0, 8)
        : [];
    const visits = Array.isArray(object.visits)
        ? object.visits.map((item: any) => ({
            title: cleanText(item?.title, 160), url: cleanText(item?.url, 500),
            domain: cleanText(item?.domain, 120) || domainOf(cleanText(item?.url, 500)),
            summary: cleanText(item?.summary, 300),
        })).filter((item: { title: string; url: string }) => item.title && item.url).slice(0, 8)
        : [];
    if (searches.length === 0 && visits.length === 0) throw new Error('模型没有返回这个角色的浏览记录，请重试');
    return { searches, visits };
}
