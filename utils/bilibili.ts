import { DB } from './db';

export const BILIBILI_STORAGE_KEY = 'bilibili_v1';
export const BILIBILI_DEFAULT_INTERVAL_MINUTES = 360;
export const BILIBILI_DEFAULT_ACTIVE_START = '08:00';
export const BILIBILI_DEFAULT_ACTIVE_END = '23:00';

export interface BilibiliComment {
    id: string;
    authorId: string;
    authorName: string;
    text: string;
    createdAt: number;
}

export interface BilibiliVideo {
    id: string;
    authorId: string;
    authorName: string;
    title: string;
    description: string;
    tags: string[];
    cover: string;
    kind: 'video' | 'slides';
    video?: string;
    slides?: string[];
    createdAt: number;
    likes: number;
    favorites: number;
    views: number;
    likedBy: string[];
    favoritedBy: string[];
    comments: BilibiliComment[];
    origin: 'user' | 'ai';
}

export interface BilibiliLive {
    id: string;
    hostId: string;
    hostName: string;
    title: string;
    description: string;
    script: string[];
    createdAt: number;
    endsAt: number;
    status: 'live' | 'ended';
    viewers: number;
    danmaku: string[];
    origin: 'user' | 'ai';
}

export interface BilibiliCreatorSetting {
    autoVideo: boolean;
    autoLive: boolean;
    lastVideoAt?: number;
    lastLiveAt?: number;
}

export interface BilibiliState {
    v: 1;
    videos: BilibiliVideo[];
    lives: BilibiliLive[];
    following: string[];
    creators: Record<string, BilibiliCreatorSetting>;
    intervalMinutes: number;
    activeStart: string;
    activeEnd: string;
}

export interface BilibiliCreatorBrief {
    id: string;
    name: string;
}

export type BilibiliAutoAction = 'video' | 'live';

export function defaultBilibiliState(): BilibiliState {
    return {
        v: 1,
        videos: [],
        lives: [],
        following: [],
        creators: {},
        intervalMinutes: BILIBILI_DEFAULT_INTERVAL_MINUTES,
        activeStart: BILIBILI_DEFAULT_ACTIVE_START,
        activeEnd: BILIBILI_DEFAULT_ACTIVE_END,
    };
}

export function defaultCreatorSetting(): BilibiliCreatorSetting {
    return { autoVideo: true, autoLive: true };
}

export function creatorSettingFor(state: BilibiliState, charId: string): BilibiliCreatorSetting {
    return { ...defaultCreatorSetting(), ...(state.creators[charId] || {}) };
}

function safeNumber(value: unknown, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function safeText(value: unknown, maxLength: number): string {
    return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function normalizeComment(value: any): BilibiliComment | null {
    if (!value || typeof value !== 'object' || !safeText(value.text, 1)) return null;
    return {
        id: safeText(value.id, 80) || crypto.randomUUID(),
        authorId: safeText(value.authorId, 80) || 'player',
        authorName: safeText(value.authorName, 80) || '我',
        text: safeText(value.text, 500),
        createdAt: safeNumber(value.createdAt),
    };
}

function normalizeVideo(value: any): BilibiliVideo | null {
    if (!value || typeof value !== 'object') return null;
    const title = safeText(value.title, 120).trim();
    if (!title) return null;
    const slides = Array.isArray(value.slides) ? value.slides.map((line: unknown) => safeText(line, 300)).filter(Boolean).slice(0, 40) : [];
    return {
        id: safeText(value.id, 80) || crypto.randomUUID(),
        authorId: safeText(value.authorId, 80) || 'player',
        authorName: safeText(value.authorName, 80) || 'UP主',
        title,
        description: safeText(value.description, 1000),
        tags: Array.isArray(value.tags) ? value.tags.map((tag: unknown) => safeText(tag, 30)).filter(Boolean).slice(0, 12) : [],
        cover: safeText(value.cover, 2_000_000),
        kind: value.kind === 'slides' ? 'slides' : 'video',
        video: safeText(value.video, 2_000_000) || undefined,
        slides,
        createdAt: safeNumber(value.createdAt),
        likes: safeNumber(value.likes),
        favorites: safeNumber(value.favorites),
        views: safeNumber(value.views),
        likedBy: Array.isArray(value.likedBy) ? value.likedBy.map((id: unknown) => safeText(id, 80)).filter(Boolean) : [],
        favoritedBy: Array.isArray(value.favoritedBy) ? value.favoritedBy.map((id: unknown) => safeText(id, 80)).filter(Boolean) : [],
        comments: Array.isArray(value.comments) ? value.comments.map(normalizeComment).filter(Boolean).slice(-200) as BilibiliComment[] : [],
        origin: value.origin === 'ai' ? 'ai' : 'user',
    };
}

function normalizeLive(value: any, now: number): BilibiliLive | null {
    if (!value || typeof value !== 'object') return null;
    const title = safeText(value.title, 120).trim();
    if (!title) return null;
    const endsAt = safeNumber(value.endsAt);
    return {
        id: safeText(value.id, 80) || crypto.randomUUID(),
        hostId: safeText(value.hostId, 80) || 'player',
        hostName: safeText(value.hostName, 80) || '主播',
        title,
        description: safeText(value.description, 600),
        script: Array.isArray(value.script) ? value.script.map((line: unknown) => safeText(line, 400)).filter(Boolean).slice(0, 40) : [],
        createdAt: safeNumber(value.createdAt),
        endsAt,
        status: value.status === 'live' && (!endsAt || endsAt > now) ? 'live' : 'ended',
        viewers: safeNumber(value.viewers),
        danmaku: Array.isArray(value.danmaku) ? value.danmaku.map((line: unknown) => safeText(line, 120)).filter(Boolean).slice(-80) : [],
        origin: value.origin === 'ai' ? 'ai' : 'user',
    };
}

export function parseBilibiliState(raw: string | null, now = Date.now()): BilibiliState {
    const empty = defaultBilibiliState();
    if (!raw) return empty;
    try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return empty;
        const creators: Record<string, BilibiliCreatorSetting> = {};
        if (data.creators && typeof data.creators === 'object' && !Array.isArray(data.creators)) {
            for (const [charId, value] of Object.entries(data.creators)) {
                if (!value || typeof value !== 'object') continue;
                const entry = value as any;
                creators[safeText(charId, 80)] = {
                    autoVideo: entry.autoVideo !== false,
                    autoLive: entry.autoLive !== false,
                    lastVideoAt: safeNumber(entry.lastVideoAt) || undefined,
                    lastLiveAt: safeNumber(entry.lastLiveAt) || undefined,
                };
            }
        }
        return {
            v: 1,
            videos: Array.isArray(data.videos) ? data.videos.map(normalizeVideo).filter(Boolean).slice(-300) as BilibiliVideo[] : [],
            lives: Array.isArray(data.lives) ? data.lives.map((item: unknown) => normalizeLive(item, now)).filter(Boolean).slice(-100) as BilibiliLive[] : [],
            following: Array.isArray(data.following) ? data.following.map((id: unknown) => safeText(id, 80)).filter(Boolean) : [],
            creators,
            intervalMinutes: Math.min(10080, Math.max(60, safeNumber(data.intervalMinutes, BILIBILI_DEFAULT_INTERVAL_MINUTES))),
            activeStart: /^\d{2}:\d{2}$/.test(safeText(data.activeStart, 5)) ? safeText(data.activeStart, 5) : BILIBILI_DEFAULT_ACTIVE_START,
            activeEnd: /^\d{2}:\d{2}$/.test(safeText(data.activeEnd, 5)) ? safeText(data.activeEnd, 5) : BILIBILI_DEFAULT_ACTIVE_END,
        };
    } catch {
        return empty;
    }
}

export async function readBilibiliState(): Promise<BilibiliState> {
    return parseBilibiliState(await DB.getAsset(BILIBILI_STORAGE_KEY));
}

export async function saveBilibiliState(state: BilibiliState): Promise<void> {
    await DB.saveAsset(BILIBILI_STORAGE_KEY, JSON.stringify(state));
}

export async function mutateBilibiliState(updater: (state: BilibiliState) => BilibiliState): Promise<BilibiliState> {
    const next = updater(await readBilibiliState());
    await saveBilibiliState(next);
    return next;
}

export function isWithinActiveHours(start: string, end: string, at = Date.now()): boolean {
    const date = new Date(at);
    const minutes = date.getHours() * 60 + date.getMinutes();
    const parse = (value: string) => {
        const [hours, mins] = value.split(':').map(Number);
        return Number.isFinite(hours) && Number.isFinite(mins) ? hours * 60 + mins : 0;
    };
    const from = parse(start);
    const to = parse(end);
    if (from === to) return true;
    return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}

/** 每次只挑一条最久没有动过的 AI 内容；开启开关后不会因为两个类型同时到期而连续发。 */
export function pickDueCreatorAction(state: BilibiliState, creators: BilibiliCreatorBrief[], at = Date.now()): { charId: string; action: BilibiliAutoAction } | null {
    if (!isWithinActiveHours(state.activeStart, state.activeEnd, at)) return null;
    let best: { charId: string; action: BilibiliAutoAction; since: number } | null = null;
    for (const creator of creators) {
        const setting = creatorSettingFor(state, creator.id);
        const candidates: Array<{ action: BilibiliAutoAction; since: number }> = [];
        if (setting.autoVideo && (!setting.lastVideoAt || at - setting.lastVideoAt >= state.intervalMinutes * 60_000)) {
            candidates.push({ action: 'video', since: setting.lastVideoAt ?? 0 });
        }
        if (setting.autoLive && (!setting.lastLiveAt || at - setting.lastLiveAt >= state.intervalMinutes * 60_000)) {
            candidates.push({ action: 'live', since: setting.lastLiveAt ?? 0 });
        }
        const candidate = candidates.sort((a, b) => a.since - b.since || (a.action === 'video' ? -1 : 1))[0];
        if (candidate && (!best || candidate.since < best.since)) best = { charId: creator.id, action: candidate.action, since: candidate.since };
    }
    return best ? { charId: best.charId, action: best.action } : null;
}

export function bilibiliPlaceholderCover(name: string): string {
    const esc = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char] || char));
    const letter = esc((name || 'B').slice(0, 1));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FB7299"/><stop offset="1" stop-color="#57B7FF"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="530" cy="80" r="120" fill="white" opacity=".12"/><rect x="210" y="82" width="220" height="160" rx="32" fill="white" opacity=".95"/><path d="M265 62l33 30M375 62l-33 30" stroke="white" stroke-width="10" stroke-linecap="round" opacity=".95"/><text x="320" y="185" text-anchor="middle" dominant-baseline="middle" font-size="92" font-weight="700" font-family="system-ui,sans-serif" fill="#FB7299">${letter}</text><text x="24" y="330" font-size="20" font-family="system-ui,sans-serif" fill="white" opacity=".78">bilibili · 视频</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
