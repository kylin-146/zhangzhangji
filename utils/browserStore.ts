import { DB } from './db';

export const BROWSER_STORAGE_KEY = 'browser_v1';

export interface BrowserSearchHit {
    title: string;
    url: string;
    domain: string;
    description: string;
}

export interface BrowserSearchRecord {
    id: string;
    ownerId: string;
    query: string;
    createdAt: number;
    results: BrowserSearchHit[];
}

export interface BrowserPageSection {
    heading?: string;
    text?: string;
    bullets?: string[];
}

export interface BrowserPageLink {
    title: string;
    url: string;
}

export interface BrowserPageSnapshot {
    id: string;
    title: string;
    url: string;
    domain: string;
    summary: string;
    sections: BrowserPageSection[];
    links: BrowserPageLink[];
    generatedAt: number;
}

export interface BrowserVisit {
    id: string;
    ownerId: string;
    title: string;
    url: string;
    domain: string;
    summary: string;
    source: 'search' | 'url' | 'shared';
    visitedAt: number;
    page?: BrowserPageSnapshot;
}

export interface BrowserBookmark {
    id: string;
    ownerId: string;
    title: string;
    url: string;
    domain: string;
    summary: string;
    savedAt: number;
    page?: BrowserPageSnapshot;
}

export interface BrowserInboxItem {
    id: string;
    ownerId: string;
    fromId: string;
    title: string;
    url: string;
    domain: string;
    summary: string;
    sentAt: number;
    page?: BrowserPageSnapshot;
}

export interface BrowserOwnerData {
    searches: BrowserSearchRecord[];
    visits: BrowserVisit[];
    bookmarks: BrowserBookmark[];
    inbox: BrowserInboxItem[];
    generatedAt?: number;
}

export interface BrowserState {
    v: 1;
    owners: Record<string, BrowserOwnerData>;
}

export function defaultBrowserOwnerData(): BrowserOwnerData {
    return { searches: [], visits: [], bookmarks: [], inbox: [] };
}

export function defaultBrowserState(): BrowserState {
    return { v: 1, owners: {} };
}

export function browserOwnerData(state: BrowserState, ownerId: string): BrowserOwnerData {
    return state.owners[ownerId] || defaultBrowserOwnerData();
}

function text(value: unknown, max: number): string {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function normalizeHit(value: any): BrowserSearchHit | null {
    if (!value || typeof value !== 'object') return null;
    const title = text(value.title, 160);
    const url = text(value.url, 500);
    if (!title || !url) return null;
    return { title, url, domain: text(value.domain, 120) || domainOf(url), description: text(value.description ?? value.snippet, 500) };
}

export function domainOf(url: string): string {
    try { return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, ''); }
    catch { return url.replace(/^https?:\/\//, '').split('/')[0].slice(0, 80); }
}

function normalizePage(value: any): BrowserPageSnapshot | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const title = text(value.title, 160) || '网页';
    const url = text(value.url, 500);
    if (!url) return undefined;
    return {
        id: text(value.id, 80) || crypto.randomUUID(), title, url, domain: text(value.domain, 120) || domainOf(url),
        summary: text(value.summary, 500), generatedAt: typeof value.generatedAt === 'number' ? value.generatedAt : Date.now(),
        sections: Array.isArray(value.sections) ? value.sections.map((section: any) => ({
            heading: text(section?.heading, 160), text: text(section?.text, 2800),
            bullets: Array.isArray(section?.bullets) ? section.bullets.map((item: unknown) => text(item, 300)).filter(Boolean).slice(0, 16) : [],
        })).filter((section: BrowserPageSection) => section.heading || section.text || section.bullets?.length).slice(0, 20) : [],
        links: Array.isArray(value.links) ? value.links.map((link: any) => ({ title: text(link?.title, 160), url: text(link?.url, 500) })).filter((link: BrowserPageLink) => link.title && link.url).slice(0, 12) : [],
    };
}

function normalizeSearch(value: any): BrowserSearchRecord | null {
    if (!value || typeof value !== 'object') return null;
    const query = text(value.query, 200);
    if (!query) return null;
    return {
        id: text(value.id, 80) || crypto.randomUUID(), ownerId: text(value.ownerId, 80) || 'player', query,
        createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now(),
        results: Array.isArray(value.results) ? value.results.map(normalizeHit).filter(Boolean).slice(0, 12) as BrowserSearchHit[] : [],
    };
}

function normalizeVisit(value: any, ownerId: string): BrowserVisit | null {
    if (!value || typeof value !== 'object') return null;
    const url = text(value.url, 500);
    if (!url) return null;
    return {
        id: text(value.id, 80) || crypto.randomUUID(), ownerId: text(value.ownerId, 80) || ownerId,
        title: text(value.title, 160) || url, url, domain: text(value.domain, 120) || domainOf(url),
        summary: text(value.summary, 500), source: value.source === 'url' || value.source === 'shared' ? value.source : 'search',
        visitedAt: typeof value.visitedAt === 'number' ? value.visitedAt : Date.now(),
        ...(value.page ? { page: normalizePage(value.page) } : {}),
    };
}

function normalizeBookmark(value: any, ownerId: string): BrowserBookmark | null {
    if (!value || typeof value !== 'object') return null;
    const url = text(value.url, 500);
    if (!url) return null;
    return {
        id: text(value.id, 80) || crypto.randomUUID(), ownerId: text(value.ownerId, 80) || ownerId,
        title: text(value.title, 160) || url, url, domain: text(value.domain, 120) || domainOf(url),
        summary: text(value.summary, 500), savedAt: typeof value.savedAt === 'number' ? value.savedAt : Date.now(),
        ...(value.page ? { page: normalizePage(value.page) } : {}),
    };
}

function normalizeInbox(value: any, ownerId: string): BrowserInboxItem | null {
    if (!value || typeof value !== 'object') return null;
    const url = text(value.url, 500);
    if (!url) return null;
    return {
        id: text(value.id, 80) || crypto.randomUUID(), ownerId: text(value.ownerId, 80) || ownerId,
        fromId: text(value.fromId, 80) || 'player', title: text(value.title, 160) || url, url,
        domain: text(value.domain, 120) || domainOf(url), summary: text(value.summary, 500),
        sentAt: typeof value.sentAt === 'number' ? value.sentAt : Date.now(),
        ...(value.page ? { page: normalizePage(value.page) } : {}),
    };
}

export function parseBrowserState(raw: string | null): BrowserState {
    if (!raw) return defaultBrowserState();
    try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || !data.owners || typeof data.owners !== 'object') return defaultBrowserState();
        const owners: Record<string, BrowserOwnerData> = {};
        for (const [ownerId, value] of Object.entries(data.owners)) {
            const owner = value && typeof value === 'object' ? value as any : {};
            owners[text(ownerId, 80)] = {
                searches: Array.isArray(owner.searches) ? owner.searches.map(normalizeSearch).filter(Boolean).slice(-200) as BrowserSearchRecord[] : [],
                visits: Array.isArray(owner.visits) ? owner.visits.map((item: any) => normalizeVisit(item, ownerId)).filter(Boolean).slice(-200) as BrowserVisit[] : [],
                bookmarks: Array.isArray(owner.bookmarks) ? owner.bookmarks.map((item: any) => normalizeBookmark(item, ownerId)).filter(Boolean).slice(-100) as BrowserBookmark[] : [],
                inbox: Array.isArray(owner.inbox) ? owner.inbox.map((item: any) => normalizeInbox(item, ownerId)).filter(Boolean).slice(-100) as BrowserInboxItem[] : [],
                ...(typeof owner.generatedAt === 'number' ? { generatedAt: owner.generatedAt } : {}),
            };
        }
        return { v: 1, owners };
    } catch {
        return defaultBrowserState();
    }
}

export async function readBrowserState(): Promise<BrowserState> {
    return parseBrowserState(await DB.getAsset(BROWSER_STORAGE_KEY));
}

export async function saveBrowserState(state: BrowserState): Promise<void> {
    await DB.saveAsset(BROWSER_STORAGE_KEY, JSON.stringify(state));
}

export async function mutateBrowserState(updater: (state: BrowserState) => BrowserState): Promise<BrowserState> {
    const next = updater(await readBrowserState());
    await saveBrowserState(next);
    return next;
}

export function updateBrowserOwner(state: BrowserState, ownerId: string, updater: (owner: BrowserOwnerData) => BrowserOwnerData): BrowserState {
    const current = state.owners[ownerId] || defaultBrowserOwnerData();
    return { ...state, owners: { ...state.owners, [ownerId]: updater(current) } };
}

export function normalizeSearchHits(value: unknown): BrowserSearchHit[] {
    return Array.isArray(value) ? value.map(normalizeHit).filter(Boolean).slice(0, 12) as BrowserSearchHit[] : [];
}

export function normalizeGeneratedPage(value: unknown, fallback: { url?: string; title?: string; summary?: string } = {}): BrowserPageSnapshot {
    const raw = value && typeof value === 'object' ? value as any : {};
    const page = normalizePage({
        ...raw,
        url: raw.url || fallback.url || 'https://example.com/',
        title: raw.title || fallback.title || '网页',
        summary: raw.summary || raw.description || fallback.summary || '',
        generatedAt: Date.now(),
    });
    return page || { id: crypto.randomUUID(), title: fallback.title || '网页', url: fallback.url || 'https://example.com/', domain: domainOf(fallback.url || 'https://example.com/'), summary: fallback.summary || '', sections: [], links: [], generatedAt: Date.now() };
}

export function truncateOwnerData(owner: BrowserOwnerData): BrowserOwnerData {
    return {
        ...owner,
        searches: owner.searches.slice(-200),
        visits: owner.visits.slice(-200),
        bookmarks: owner.bookmarks.slice(-100),
        inbox: owner.inbox.slice(-100),
    };
}
