import { DB } from './db';
import { buildRolePortraitPrompt, defaultRoleAppearance, readRoleAppearance } from './roleAppearance';

export const CARD_POOL_ASSET = 'xiaoshouji_character_card_pool_v1';
export type PoolCard = {
  id: string;
  characterId: string;
  name: string;
  description: string;
  obtainedAt: number;
  image?: string;
  video?: string;
};
export type PoolState = { version: 1; imageEnabled: boolean; cards: PoolCard[] };
export type CardCandidate = { id: string; name: string; description: string };
export const emptyPool = (): PoolState => ({ version: 1, imageEnabled: false, cards: [] });

const validMedia = (value: unknown): value is string => typeof value === 'string' && (/^https:\/\//i.test(value) || /^data:image\/(png|jpeg|webp);base64,/i.test(value));
const validVideo = (value: unknown): value is string => typeof value === 'string' && (/^https:\/\//i.test(value) || /^data:video\/(mp4|webm);base64,/i.test(value));
export function parsePool(raw: string | null): PoolState {
  if (!raw) return emptyPool();
  try {
    const value = JSON.parse(raw);
    return {
      version: 1,
      imageEnabled: value.imageEnabled === true,
      cards: Array.isArray(value.cards) ? value.cards.filter((card: PoolCard) => card && typeof card.id === 'string' && typeof card.characterId === 'string' && typeof card.name === 'string' && Number.isFinite(card.obtainedAt)).map((card: PoolCard) => ({
        id: card.id, characterId: card.characterId, name: card.name, description: typeof card.description === 'string' ? card.description : '', obtainedAt: card.obtainedAt,
        ...(validMedia(card.image) ? { image: card.image } : {}),
        ...(validVideo(card.video) ? { video: card.video } : {}),
      })) : [],
    };
  } catch { return emptyPool(); }
}
export const readPool = async () => parsePool(await DB.getAsset(CARD_POOL_ASSET));
export const savePool = async (state: PoolState) => DB.saveAsset(CARD_POOL_ASSET, JSON.stringify(state));

export function drawCards(state: PoolState, candidates: CardCandidate[], count: 1 | 10, random = Math.random, now = Date.now()): { state: PoolState; drawn: PoolCard[] } {
  if (!candidates.length) throw new Error('先创建至少一位角色，才能抽卡。');
  const drawn = Array.from({ length: count }, () => {
    const candidate = candidates[Math.min(candidates.length - 1, Math.max(0, Math.floor(random() * candidates.length)))];
    return { id: crypto.randomUUID(), characterId: candidate.id, name: candidate.name, description: candidate.description, obtainedAt: now };
  });
  return { drawn, state: { ...state, cards: [...drawn, ...state.cards] } };
}

/** A media failure leaves the existing card (including any previous successful media) intact. */
export function setCardMedia(state: PoolState, cardId: string, patch: Pick<PoolCard, 'image' | 'video'>): PoolState {
  return { ...state, cards: state.cards.map(card => card.id === cardId ? { ...card, ...patch } : card) };
}

export type GenerationConfig = { endpoint: string; apiKey: string; model: string };
export const CARD_POOL_MODELS_ASSET = 'xiaoshouji_character_card_pool_models_v1';
export type CardPoolModelSettings = { image: GenerationConfig; video: GenerationConfig };
const emptyGenerationConfig = (): GenerationConfig => ({ endpoint: '', apiKey: '', model: '' });
const cleanGenerationConfig = (value: any): GenerationConfig => ({
  endpoint: typeof value?.endpoint === 'string' ? value.endpoint.trim() : '',
  apiKey: typeof value?.apiKey === 'string' ? value.apiKey.trim() : '',
  model: typeof value?.model === 'string' ? value.model.trim() : '',
});
export const emptyCardPoolModelSettings = (): CardPoolModelSettings => ({ image: emptyGenerationConfig(), video: emptyGenerationConfig() });
export function parseCardPoolModelSettings(raw: string | null): CardPoolModelSettings {
  if (!raw) return emptyCardPoolModelSettings();
  try {
    const value = JSON.parse(raw);
    return { image: cleanGenerationConfig(value?.image), video: cleanGenerationConfig(value?.video) };
  } catch { return emptyCardPoolModelSettings(); }
}
export const readCardPoolModelSettings = async () => parseCardPoolModelSettings(await DB.getAsset(CARD_POOL_MODELS_ASSET) ?? null);
export const saveCardPoolModelSettings = async (config: CardPoolModelSettings) => DB.saveAsset(CARD_POOL_MODELS_ASSET, JSON.stringify(config));
async function videoDataUrl(blob: Blob): Promise<string> {
  if (!['video/mp4', 'video/webm'].includes(blob.type) || blob.size > 16 * 1024 * 1024 || blob.size === 0) throw new Error('视频格式或大小暂不支持（限 16 MB）。');
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('保存视频失败。')); reader.readAsDataURL(blob); });
}
const apiBase = (config: GenerationConfig) => {
  const url = new URL(config.endpoint);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('模型地址需使用 HTTPS。');
  return url;
};
const endpoint = (config: GenerationConfig, path: 'images/generations' | 'videos') => {
  const url = apiBase(config);
  url.pathname = `${url.pathname.replace(/\/$/, '')}/${path}`;
  return url;
};
/** 只读探测模型列表，确认地址、密钥和网络是否可用；不触发付费生成。 */
export async function testCardPoolModelConnection(config: GenerationConfig, signal?: AbortSignal): Promise<{ modelIds: string[] }> {
  if (!config.endpoint.trim() || !config.apiKey.trim() || !config.model.trim()) throw new Error('请先填写模型地址、密钥和模型 ID。');
  const url = apiBase(config);
  url.pathname = `${url.pathname.replace(/\/$/, '')}/models`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${config.apiKey.trim()}` }, signal });
  if (!response.ok) throw new Error(`模型连接失败（${response.status}），请检查地址、密钥和模型。`);
  let payload: any = null;
  try { payload = await response.json(); } catch { /* 有些服务不返回 JSON；状态码成功也算连接成功 */ }
  const modelIds = Array.isArray(payload?.data)
    ? payload.data.map((item: any) => typeof item?.id === 'string' ? item.id : '').filter(Boolean)
    : [];
  return { modelIds };
}
const headers = (config: GenerationConfig) => ({ Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' });
async function responseJson(response: Response) {
  if (!response.ok) throw new Error(`模型请求失败（${response.status}）`);
  return response.json();
}
export async function generateCardImage(card: PoolCard, config: GenerationConfig, signal?: AbortSignal): Promise<string> {
  const appearance = await readRoleAppearance(card.characterId).catch(() => defaultRoleAppearance());
  const built = buildRolePortraitPrompt({ name: card.name, description: '' }, appearance, `竖版人物收藏卡插画，设定：${card.description}。画面不含文字。`);
  const result = await responseJson(await fetch(endpoint(config, 'images/generations'), {
    method: 'POST', headers: headers(config), signal,
    body: JSON.stringify({ model: config.model, prompt: built.prompt, size: '1024x1536' }),
  }));
  const image = result?.data?.[0]?.url || (result?.data?.[0]?.b64_json && `data:image/png;base64,${result.data[0].b64_json}`);
  if (!validMedia(image)) throw new Error('模型没有返回可用的卡面。');
  return image;
}

/** OpenAI-style video jobs: POST /videos, then poll GET /videos/{id}. */
export async function generateCardVideo(card: PoolCard, config: GenerationConfig, signal?: AbortSignal, delay: (ms: number, signal?: AbortSignal) => Promise<void> = (ms, abort) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => { abort?.removeEventListener('abort', onAbort); resolve(); }, ms);
  const onAbort = () => { clearTimeout(timer); reject(new DOMException('已取消', 'AbortError')); };
  abort?.addEventListener('abort', onAbort, { once: true });
})): Promise<string> {
  const url = endpoint(config, 'videos');
  let result = await responseJson(await fetch(url, {
    method: 'POST', headers: headers(config), signal,
    body: JSON.stringify({ model: config.model, prompt: `一段竖屏人物动态短片：${card.name}。${card.description}。保持人物一致，不出现文字。` }),
  }));
  const videoUrl = (value: any) => value?.video_url || value?.output?.url || value?.data?.[0]?.url || value?.url;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (result?.status === 'failed' || result?.status === 'error') throw new Error(result?.error?.message || '视频生成失败。');
    const media = videoUrl(result);
    if (validVideo(media)) {
      if (/^data:/i.test(media)) return media;
      try {
        // Remote URLs can expire: cache accessible media locally. Never send the model key to this URL.
        const download = await fetch(media, { signal });
        if (download.ok) return await videoDataUrl(await download.blob());
      } catch (error) { if (signal?.aborted) throw error; }
      return media;
    }
    if (typeof result?.id !== 'string' || !result.id) throw new Error('模型没有返回视频任务编号或地址。');
    if (result.status === 'completed' || result.status === 'succeeded') {
      // OpenAI 视频任务返回 /videos/{id}/content；取回本机后离线存档可继续播放。
      const contentUrl = new URL(`${url.pathname.replace(/\/$/, '')}/${encodeURIComponent(result.id)}/content`, url);
      const response = await fetch(contentUrl, { headers: { Authorization: `Bearer ${config.apiKey}` }, signal });
      if (!response.ok) throw new Error(`视频下载失败（${response.status}）`);
      const blob = await response.blob();
      if (!['video/mp4', 'video/webm'].includes(blob.type) || blob.size > 16 * 1024 * 1024 || blob.size === 0) throw new Error('视频格式或大小暂不支持（限 16 MB）。');
      return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('保存视频失败。')); reader.readAsDataURL(blob); });
    }
    await delay(2000, signal);
    result = await responseJson(await fetch(new URL(`${url.pathname.replace(/\/$/, '')}/${encodeURIComponent(result.id)}`, url), { headers: headers(config), signal }));
  }
  throw new Error('视频生成等待超时，请稍后重试。');
}
