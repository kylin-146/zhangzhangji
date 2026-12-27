import { AppID } from '../types';
import { DB } from './db';

/**
 * 自由首屏配置。
 *
 * 布局、立绘引用和背景图引用都写进 IndexedDB 的 assets 记录；
 * 立绘的图片本体（角色立绘 / 自定义上传）和背景图本体在 blob_assets。
 * 旧的网格桌面仍然保留在主题里，可在编辑器中切回「经典桌面」。
 */
export const DESKTOP_HOME_ASSET_ID = 'desktop_home_config_v1';
export const DESKTOP_HOME_MODE_KEY = 'os_home_mode_v1';

export type DesktopHomeMode = 'freeform' | 'classic';

export interface DesktopHomeButton {
    id: string;
    appId: string;
    x: number;
    y: number;
}

export interface DesktopHomeSprite {
    id: string;
    kind: 'character' | 'image';
    characterId?: string;
    imageRef?: string;
    x: number;
    y: number;
    scale: number;
    flip?: boolean;
}

export interface DesktopHomeFolder {
    id: string;
    name: string;
    appIds: string[];
    x: number;
    y: number;
}

export interface DesktopHomePage {
    id: string;
    background?: string;
    buttons: DesktopHomeButton[];
    sprites: DesktopHomeSprite[];
    folders: DesktopHomeFolder[];
}

export interface DesktopHomeConfig {
    version: 1;
    pages: DesktopHomePage[];
    updatedAt: number;
}

const COLUMNS = [14, 38, 62, 86];
const PAGE_ONE_ROWS = [22, 38];
const OTHER_ROWS = [18, 31, 44, 57, 70];
const APPS_PAGE_ONE = 8;
const APPS_OTHER_PAGE = 20;

const DEFAULT_PREFERRED_APPS: string[] = [
    AppID.WeChat,
    AppID.FriendFeed,
    AppID.Forum,
    AppID.XhsFreeRoam,
    AppID.CheckPhone,
    AppID.Music,
    AppID.Gallery,
    AppID.Settings,
];

export const desktopHomeId = (prefix: string) =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const percent = (value: unknown, fallback: number) => {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : fallback;
};

const normalizeButton = (value: any): DesktopHomeButton | null => {
    if (!value || typeof value !== 'object' || typeof value.appId !== 'string' || !value.appId) return null;
    return {
        id: typeof value.id === 'string' && value.id ? value.id : desktopHomeId('button'),
        appId: value.appId,
        x: percent(value.x, 50),
        y: percent(value.y, 50),
    };
};

const normalizeSprite = (value: any): DesktopHomeSprite | null => {
    if (!value || typeof value !== 'object') return null;
    if (value.kind === 'character') {
        if (typeof value.characterId !== 'string' || !value.characterId) return null;
        return {
            id: typeof value.id === 'string' && value.id ? value.id : desktopHomeId('sprite'),
            kind: 'character', characterId: value.characterId,
            x: percent(value.x, 50), y: percent(value.y, 50),
            scale: Number.isFinite(Number(value.scale)) ? Math.max(0.2, Math.min(3, Number(value.scale))) : 1,
            flip: value.flip === true,
        };
    }
    if (value.kind === 'image') {
        if (typeof value.imageRef !== 'string' || !value.imageRef) return null;
        return {
            id: typeof value.id === 'string' && value.id ? value.id : desktopHomeId('sprite'),
            kind: 'image', imageRef: value.imageRef,
            x: percent(value.x, 50), y: percent(value.y, 50),
            scale: Number.isFinite(Number(value.scale)) ? Math.max(0.2, Math.min(3, Number(value.scale))) : 1,
            flip: value.flip === true,
        };
    }
    return null;
};

const normalizeFolder = (value: any): DesktopHomeFolder | null => {
    if (!value || typeof value !== 'object' || !Array.isArray(value.appIds)) return null;
    const appIds = value.appIds.filter((id: unknown): id is string => typeof id === 'string' && !!id).slice(0, 64);
    if (appIds.length === 0) return null;
    const name = typeof value.name === 'string' ? value.name.trim().slice(0, 24) : '';
    return {
        id: typeof value.id === 'string' && value.id ? value.id : desktopHomeId('folder'),
        name: name || '文件夹',
        appIds,
        x: percent(value.x, 50),
        y: percent(value.y, 50),
    };
};

const normalizePage = (value: any): DesktopHomePage | null => {
    if (!value || typeof value !== 'object' || !Array.isArray(value.buttons) || !Array.isArray(value.sprites)) return null;
    return {
        id: typeof value.id === 'string' && value.id ? value.id : desktopHomeId('page'),
        ...(typeof value.background === 'string' && value.background ? { background: value.background } : {}),
        buttons: value.buttons.map(normalizeButton).filter((item: DesktopHomeButton | null): item is DesktopHomeButton => !!item),
        sprites: value.sprites.map(normalizeSprite).filter((item: DesktopHomeSprite | null): item is DesktopHomeSprite => !!item),
        folders: Array.isArray(value.folders)
            ? value.folders.map(normalizeFolder).filter((item: DesktopHomeFolder | null): item is DesktopHomeFolder => !!item)
            : [],
    };
};

export function normalizeDesktopHomeConfig(raw: unknown): DesktopHomeConfig | null {
    if (!raw || typeof raw !== 'object') return null;
    const candidate = raw as Partial<DesktopHomeConfig> & { pages?: unknown };
    if (!Array.isArray(candidate.pages)) return null;
    const pages = candidate.pages.map(normalizePage).filter((page): page is DesktopHomePage => !!page);
    if (pages.length === 0) return null;
    return { version: 1, pages, updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : Date.now() };
}

export function createDesktopHomePage(buttons: DesktopHomeButton[] = [], sprites: DesktopHomeSprite[] = []): DesktopHomePage {
    return { id: desktopHomeId('page'), buttons, sprites, folders: [] };
}

export function isEmptyDesktopHomePage(page: DesktopHomePage): boolean {
    return !page.background && page.buttons.length === 0 && page.sprites.length === 0 && page.folders.length === 0;
}

/** 只删没有按键、立绘和背景的空页；至少保留一页。 */
export function removeDesktopHomePage(config: DesktopHomeConfig, pageId: string): DesktopHomeConfig | null {
    if (config.pages.length <= 1) return null;
    const target = config.pages.find(page => page.id === pageId);
    if (!target || !isEmptyDesktopHomePage(target)) return null;
    return {
        ...config,
        pages: config.pages.filter(page => page.id !== pageId),
        updatedAt: Date.now(),
    };
}

export function createDefaultDesktopHomeConfig(appIds: readonly string[], characterId?: string): DesktopHomeConfig {
    const available = [...new Set(appIds)];
    const availableSet = new Set(available);
    const ordered = [
        ...DEFAULT_PREFERRED_APPS.filter(id => availableSet.has(id)),
        ...available.filter(id => !DEFAULT_PREFERRED_APPS.includes(id)),
    ];
    const first = ordered.slice(0, APPS_PAGE_ONE);
    const rest = ordered.slice(APPS_PAGE_ONE);

    const firstButtons = first.map((appId, index) => ({
        id: desktopHomeId('button'), appId,
        x: COLUMNS[index % COLUMNS.length],
        y: PAGE_ONE_ROWS[Math.floor(index / COLUMNS.length)] ?? 52,
    }));
    const pages: DesktopHomePage[] = [createDesktopHomePage(
        firstButtons,
        characterId ? [{ id: desktopHomeId('sprite'), kind: 'character', characterId, x: 76, y: 73, scale: 1.15 }] : [],
    )];

    for (let pointer = 0; pointer < rest.length; pointer += APPS_OTHER_PAGE) {
        const chunk = rest.slice(pointer, pointer + APPS_OTHER_PAGE);
        pages.push(createDesktopHomePage(chunk.map((appId, index) => ({
            id: desktopHomeId('button'), appId,
            x: COLUMNS[index % COLUMNS.length],
            y: OTHER_ROWS[Math.floor(index / COLUMNS.length)] ?? 84,
        }))));
    }
    return { version: 1, pages, updatedAt: Date.now() };
}

export async function loadDesktopHomeConfig(): Promise<DesktopHomeConfig | null> {
    const stored = await DB.getAsset(DESKTOP_HOME_ASSET_ID);
    if (!stored) return null;
    try {
        return normalizeDesktopHomeConfig(JSON.parse(stored));
    } catch {
        return null;
    }
}

export async function saveDesktopHomeConfig(config: DesktopHomeConfig): Promise<void> {
    await DB.saveAsset(DESKTOP_HOME_ASSET_ID, JSON.stringify(config));
}

export function readDesktopHomeMode(): DesktopHomeMode {
    if (typeof localStorage === 'undefined') return 'freeform';
    try {
        return localStorage.getItem(DESKTOP_HOME_MODE_KEY) === 'classic' ? 'classic' : 'freeform';
    } catch {
        return 'freeform';
    }
}

export function saveDesktopHomeMode(mode: DesktopHomeMode): void {
    if (typeof localStorage === 'undefined') return;
    try { localStorage.setItem(DESKTOP_HOME_MODE_KEY, mode); } catch { /* 存储不可用时保持当前模式 */ }
}
