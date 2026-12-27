import { DB } from './db';

/** Independent Bilibili social state; the existing bilibili_v1 parser deliberately drops unknown keys. */
export const BILIBILI_SOCIAL_KEY = 'bilibili_social_v1';
export interface BilibiliSocialState {
    /** Character IDs explicitly marked as following the player. */
    fans: string[];
    /** Video IDs most recently opened by the player. */
    history: string[];
    watchLater: string[];
    messages: Record<string, Array<{ id: string; text: string; createdAt: number }>>;
}
export const emptyBilibiliSocialState = (): BilibiliSocialState => ({ fans: [], history: [], watchLater: [], messages: {} });

export function parseBilibiliSocialState(raw: string | null): BilibiliSocialState {
    if (!raw) return emptyBilibiliSocialState();
    try {
        const value = JSON.parse(raw);
        if (!value || typeof value !== 'object') return emptyBilibiliSocialState();
        const ids = (input: unknown, limit: number) => Array.isArray(input)
            ? [...new Set(input.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 80))].slice(0, limit)
            : [];
        const messages: BilibiliSocialState['messages'] = {};
        if (value.messages && typeof value.messages === 'object' && !Array.isArray(value.messages)) {
            for (const [authorId, rows] of Object.entries(value.messages)) {
                if (!authorId || authorId.length > 80 || !Array.isArray(rows)) continue;
                messages[authorId] = rows.slice(-200).filter((row): row is { id: string; text: string; createdAt: number } =>
                    !!row && typeof row.id === 'string' && typeof row.text === 'string' && row.text.trim().length > 0 &&
                    typeof row.createdAt === 'number' && Number.isFinite(row.createdAt)
                ).map(row => ({ id: row.id.slice(0, 80), text: row.text.slice(0, 500), createdAt: row.createdAt }));
            }
        }
        return { fans: ids(value.fans, 300), history: ids(value.history, 200), watchLater: ids(value.watchLater, 200), messages };
    } catch { return emptyBilibiliSocialState(); }
}
export async function readBilibiliSocialState(): Promise<BilibiliSocialState> {
    return parseBilibiliSocialState(await DB.getAsset(BILIBILI_SOCIAL_KEY));
}
export async function saveBilibiliSocialState(value: BilibiliSocialState): Promise<void> {
    await DB.saveAsset(BILIBILI_SOCIAL_KEY, JSON.stringify(value));
}
export function recordBilibiliVisit(state: BilibiliSocialState, videoId: string): BilibiliSocialState {
    return { ...state, history: [videoId, ...state.history.filter(id => id !== videoId)].slice(0, 200) };
}
export function toggleBilibiliWatchLater(state: BilibiliSocialState, videoId: string): BilibiliSocialState {
    return { ...state, watchLater: state.watchLater.includes(videoId) ? state.watchLater.filter(id => id !== videoId) : [videoId, ...state.watchLater].slice(0, 200) };
}
export function toggleBilibiliFan(state: BilibiliSocialState, characterId: string): BilibiliSocialState {
    return { ...state, fans: state.fans.includes(characterId) ? state.fans.filter(id => id !== characterId) : [...state.fans, characterId] };
}
export function sendBilibiliMessage(state: BilibiliSocialState, authorId: string, text: string, at = Date.now()): BilibiliSocialState {
    const clean = text.trim().slice(0, 500);
    if (!clean || !authorId) return state;
    return { ...state, messages: { ...state.messages, [authorId]: [...(state.messages[authorId] || []), { id: crypto.randomUUID(), text: clean, createdAt: at }].slice(-200) } };
}
