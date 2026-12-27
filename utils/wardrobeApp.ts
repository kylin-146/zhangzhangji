import { DB } from './db';
import { createLocalId } from './localId';
import { approvedPresets, cleanApprovedWardrobe, type ApprovedWardrobe, type WardrobeSlot } from '../apps/room3d/chibi/approvedWardrobe';
import { importOutfit, makeOutfit, type SavedOutfit } from '../apps/room3d/chibi/outfitLibrary';
import type { HairSettings } from '../apps/room3d/chibi/types';

/**
 * 独立衣柜 App 的每个身份的资料。
 *
 * 衣服本体仍保存在角色/玩家的 `chibiStudio.home3D.hair` 里，
 * 这里保存「每个身份自己的搭配收藏、随机自主搭配开关、素材图」。
 */

export type WardrobeOwner = { kind: 'player' } | { kind: 'character'; characterId: string };

export interface WardrobeLookbookItem {
    id: string;
    name: string;
    imageRef: string;
    createdAt: number;
}

export interface WardrobeOwnerState {
    outfits: SavedOutfit[];
    autoDress: boolean;
    lastAutoDate?: string;
    lookbook: WardrobeLookbookItem[];
}

interface WardrobeAppState {
    version: 1;
    owners: Record<string, WardrobeOwnerState>;
}

export const WARDROBE_STARTER_LIMIT = 40;
const WARDROBE_ASSET_KEY = 'xiaoshouji_wardrobe_app_v1';
const STARTER_PRESETS = ['original', 'sailor', 'summer'] as const;
const starterBaseHair: HairSettings = { layers: {}, extras: [], bodyShape: 'blank' };
let cache: WardrobeAppState | null = null;
let loadPromise: Promise<WardrobeAppState> | null = null;
let queue: Promise<unknown> = Promise.resolve();

export function wardrobeOwnerKey(owner: WardrobeOwner): string {
    return owner.kind === 'player' ? 'player' : `character:${owner.characterId}`;
}

export function starterOutfits(): SavedOutfit[] {
    return STARTER_PRESETS.map(id => {
        const preset = approvedPresets[id];
        if (!preset) return null;
        const base = makeOutfit(preset.label, { ...starterBaseHair, wardrobe: preset.items });
        return { ...base, id: `starter-${id}` };
    }).filter((item): item is SavedOutfit => !!item);
}

export function todayKey(date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function hashWardrobeSeed(value: string): number {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

/** 不依赖 Math.random：同一天同一个身份会选到同一套，便于跨打开保持一致。 */
export function pickDailyOutfit(outfits: SavedOutfit[], ownerKey: string, dateKey: string): SavedOutfit | null {
    if (!outfits.length) return null;
    return outfits[hashWardrobeSeed(`${ownerKey}:${dateKey}`) % outfits.length];
}

function randomOutfit(outfits: SavedOutfit[], random = Math.random): SavedOutfit | null {
    if (!outfits.length) return null;
    return outfits[Math.min(outfits.length - 1, Math.max(0, Math.floor(random() * outfits.length)))];
}

function emptyOwner(owner: WardrobeOwner): WardrobeOwnerState {
    return {
        outfits: starterOutfits(),
        autoDress: owner.kind === 'character',
        lookbook: [],
    };
}

function normalizeOutfit(value: unknown): SavedOutfit | null {
    if (!value || typeof value !== 'object') return null;
    const outfit = value as Partial<SavedOutfit>;
    if (typeof outfit.id !== 'string' || typeof outfit.name !== 'string' || !outfit.clothes || typeof outfit.clothes !== 'object') return null;
    const wardrobe = cleanApprovedWardrobe(outfit.clothes.wardrobe);
    return {
        id: outfit.id,
        name: outfit.name,
        clothes: {
            wardrobe,
            wardrobeFits: outfit.clothes.wardrobeFits ?? {},
            wardrobeColors: outfit.clothes.wardrobeColors ?? {},
            wardrobeLayering: outfit.clothes.wardrobeLayering !== false,
        },
    };
}

function normalizeLookbook(value: unknown): WardrobeLookbookItem[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap(item => {
        if (!item || typeof item !== 'object') return [];
        const entry = item as Partial<WardrobeLookbookItem>;
        if (typeof entry.id !== 'string' || typeof entry.imageRef !== 'string') return [];
        return [{
            id: entry.id,
            name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.slice(0, 40) : '素材',
            imageRef: entry.imageRef,
            createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : Date.now(),
        }];
    });
}

function normalizeOwner(value: unknown, owner: WardrobeOwner): WardrobeOwnerState {
    const fallback = emptyOwner(owner);
    if (!value || typeof value !== 'object') return fallback;
    const input = value as Partial<WardrobeOwnerState>;
    const outfits = (Array.isArray(input.outfits) ? input.outfits : [])
        .map(normalizeOutfit)
        .filter((item): item is SavedOutfit => !!item);
    // 每个身份的初始搭配始终在，不因旧数据丢失。
    for (const starter of fallback.outfits) {
        if (!outfits.some(outfit => outfit.id === starter.id)) outfits.push(starter);
    }
    return {
        outfits: outfits.slice(0, Math.max(WARDROBE_STARTER_LIMIT, fallback.outfits.length)),
        autoDress: typeof input.autoDress === 'boolean' ? input.autoDress : fallback.autoDress,
        ...(typeof input.lastAutoDate === 'string' ? { lastAutoDate: input.lastAutoDate } : {}),
        lookbook: normalizeLookbook(input.lookbook),
    };
}

async function readState(): Promise<WardrobeAppState> {
    if (cache) return cache;
    if (!loadPromise) loadPromise = (async () => {
        try {
            const raw = await DB.getAsset(WARDROBE_ASSET_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            const state: WardrobeAppState = { version: 1, owners: {} };
            if (parsed && typeof parsed === 'object' && parsed.owners && typeof parsed.owners === 'object') {
                for (const [key, value] of Object.entries(parsed.owners as Record<string, unknown>)) {
                    const owner = key === 'player' ? { kind: 'player' as const } : key.startsWith('character:') ? { kind: 'character' as const, characterId: key.slice('character:'.length) } : null;
                    if (owner) state.owners[key] = normalizeOwner(value, owner);
                }
            }
            cache = state;
            return state;
        } catch {
            const state: WardrobeAppState = { version: 1, owners: {} };
            cache = state;
            return state;
        }
    })();
    try { return await loadPromise; } catch (error) { loadPromise = null; throw error; }
}

async function persist(state: WardrobeAppState) {
    await DB.saveAsset(WARDROBE_ASSET_KEY, JSON.stringify(state));
    cache = state;
}

function serialize<T>(work: () => Promise<T>): Promise<T> {
    const run = queue.then(work, work);
    queue = run.then(() => undefined, () => undefined);
    return run;
}

async function ensureOwner(state: WardrobeAppState, owner: WardrobeOwner, migrateLegacy = true): Promise<WardrobeOwnerState> {
    const key = wardrobeOwnerKey(owner);
    if (state.owners[key]) return state.owners[key];
    const created = emptyOwner(owner);
    if (migrateLegacy && owner.kind === 'player') {
        try {
            const profile = await DB.getUserProfile();
            for (const legacy of profile?.wardrobeOutfits ?? []) {
                const normalized = normalizeOutfit(legacy);
                if (normalized && !created.outfits.some(item => item.id === normalized.id)) created.outfits.push(normalized);
            }
            created.outfits = created.outfits.slice(0, WARDROBE_STARTER_LIMIT);
        } catch {
            // 旧的全局搭配读不到时不影响新衣柜使用。
        }
    }
    state.owners[key] = created;
    return created;
}

export async function getWardrobeOwner(owner: WardrobeOwner): Promise<WardrobeOwnerState> {
    return serialize(async () => {
        const state = await readState();
        const existed = !!state.owners[wardrobeOwnerKey(owner)];
        const data = await ensureOwner(state, owner);
        if (!existed) await persist(state);
        return structuredClone(data);
    });
}

export async function saveOutfitForOwner(owner: WardrobeOwner, hair: HairSettings, name: string): Promise<{ outfits: SavedOutfit[]; outfit: SavedOutfit }> {
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        const outfit = makeOutfit(name.trim().slice(0, 40) || '未命名搭配', hair);
        if (data.outfits.length >= WARDROBE_STARTER_LIMIT) throw new Error('衣柜里的搭配已经满了，请先删除一些');
        data.outfits = [outfit, ...data.outfits];
        await persist(state);
        return { outfits: structuredClone(data.outfits), outfit };
    });
}

export async function importOutfitForOwner(owner: WardrobeOwner, text: string): Promise<{ outfits: SavedOutfit[]; outfit: SavedOutfit }> {
    const outfit = importOutfit(text);
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        if (data.outfits.length >= WARDROBE_STARTER_LIMIT) throw new Error('衣柜里的搭配已经满了，请先删除一些');
        const imported = { ...outfit, id: `import-${createLocalId()}` };
        data.outfits = [imported, ...data.outfits];
        await persist(state);
        return { outfits: structuredClone(data.outfits), outfit: imported };
    });
}

export async function removeOutfitForOwner(owner: WardrobeOwner, id: string): Promise<SavedOutfit[]> {
    if (id.startsWith('starter-')) throw new Error('初始搭配可以保留，不能删除');
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        data.outfits = data.outfits.filter(outfit => outfit.id !== id);
        await persist(state);
        return structuredClone(data.outfits);
    });
}

export async function setAutoDress(owner: WardrobeOwner, enabled: boolean): Promise<WardrobeOwnerState> {
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        data.autoDress = enabled;
        await persist(state);
        return structuredClone(data);
    });
}

/** 选出并记下今天的自主搭配；已有今日记录时返回 null。 */
export async function takeDailyOutfit(owner: WardrobeOwner, dateKey = todayKey()): Promise<SavedOutfit | null> {
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        if (!data.autoDress || data.lastAutoDate === dateKey) return null;
        const picked = pickDailyOutfit(data.outfits, wardrobeOwnerKey(owner), dateKey);
        data.lastAutoDate = dateKey;
        await persist(state);
        return picked ? structuredClone(picked) : null;
    });
}

export async function pickRandomOwnedOutfit(owner: WardrobeOwner): Promise<SavedOutfit | null> {
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        return structuredClone(randomOutfit(data.outfits));
    });
}

export async function addLookbookImage(owner: WardrobeOwner, name: string, imageRef: string): Promise<WardrobeLookbookItem[]> {
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        data.lookbook = [{ id: createLocalId(), name: name.trim().slice(0, 40) || '素材', imageRef, createdAt: Date.now() }, ...data.lookbook];
        await persist(state);
        return structuredClone(data.lookbook);
    });
}

export async function removeLookbookImage(owner: WardrobeOwner, id: string): Promise<WardrobeLookbookItem[]> {
    return serialize(async () => {
        const state = await readState();
        const data = await ensureOwner(state, owner, false);
        data.lookbook = data.lookbook.filter(item => item.id !== id);
        await persist(state);
        return structuredClone(data.lookbook);
    });
}

export function outfitWardrobeSlots(outfit: SavedOutfit): WardrobeSlot[] {
    return Object.keys(cleanApprovedWardrobe(outfit.clothes.wardrobe)) as WardrobeSlot[];
}

export function currentWardrobe(hair: HairSettings | undefined): ApprovedWardrobe {
    return cleanApprovedWardrobe(hair?.wardrobe ?? approvedPresets.original.items);
}
