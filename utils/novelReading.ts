import JSZip from 'jszip';
import { DB } from './db';
import { extractPdfText, isPdfFile } from './pdfText';
import { shareOrDownloadBlob } from './shareExport';

export const NOVEL_READING_BOOKS_KEY = 'novel_reading_books_v1';
export const NOVEL_APP_SETTINGS_KEY = 'novel_app_settings_v1';
export interface ReadingChapter { id: string; title: string; text: string; }
export interface ReadingReview { id: string; charId: string; chapterId: string; excerpt: string; text: string; createdAt: number; }
export interface ReadingBook {
    id: string; title: string; author: string; description: string; cover: string;
    format: 'txt' | 'md' | 'epub' | 'pdf' | 'bundle'; fileName?: string; sourceData?: string;
    chapters: ReadingChapter[]; createdAt: number; lastReadAt: number; lastChapter: number;
    collaboratorIds: string[]; reviews: ReadingReview[];
}
export interface NovelAppSettings {
    worldbookIds: string[];
    readApiPresetId: string;
    writeApiPresetId: string;
    viewMode: 'grid' | 'list';
    categories: Array<{ id: string; name: string }>;
    bookCategories: Record<string, string>;
}
export const DEFAULT_NOVEL_APP_SETTINGS: NovelAppSettings = {
    worldbookIds: [], readApiPresetId: '', writeApiPresetId: '',
    viewMode: 'grid', categories: [], bookCategories: {},
};
const normalizeSettings = (raw: unknown): NovelAppSettings => {
    const value = raw && typeof raw === 'object' ? raw as Partial<NovelAppSettings> : {};
    return {
        worldbookIds: Array.isArray(value.worldbookIds) ? [...new Set(value.worldbookIds.filter((id): id is string => typeof id === 'string' && !!id))] : [],
        readApiPresetId: typeof value.readApiPresetId === 'string' ? value.readApiPresetId : '',
        writeApiPresetId: typeof value.writeApiPresetId === 'string' ? value.writeApiPresetId : '',
        viewMode: value.viewMode === 'list' ? 'list' : 'grid',
        categories: Array.isArray(value.categories) ? value.categories.filter((item): item is { id: string; name: string } => !!item && typeof item.id === 'string' && typeof item.name === 'string' && !!item.name.trim()).slice(0, 80) : [],
        bookCategories: value.bookCategories && typeof value.bookCategories === 'object' ? Object.fromEntries(Object.entries(value.bookCategories).filter(([, category]) => typeof category === 'string')) : {},
    };
};
export async function loadNovelAppSettings(): Promise<NovelAppSettings> {
    try { return normalizeSettings(JSON.parse(await DB.getAsset(NOVEL_APP_SETTINGS_KEY) || 'null')); }
    catch { return { ...DEFAULT_NOVEL_APP_SETTINGS }; }
}
export async function saveNovelAppSettings(patch: Partial<NovelAppSettings>): Promise<NovelAppSettings> {
    const next = normalizeSettings({ ...await loadNovelAppSettings(), ...patch });
    await DB.saveAsset(NOVEL_APP_SETTINGS_KEY, JSON.stringify(next));
    return next;
}
const normalizeBook = (value: any): ReadingBook | null => {
    if (!value || typeof value !== 'object' || typeof value.title !== 'string') return null;
    const chapters = Array.isArray(value.chapters) ? value.chapters.filter((chapter: any) => chapter && typeof chapter.text === 'string').map((chapter: any, index: number) => ({
        id: typeof chapter.id === 'string' ? chapter.id : `ch-${index}`, title: typeof chapter.title === 'string' && chapter.title ? chapter.title : `第 ${index + 1} 章`, text: chapter.text,
    })) : [];
    if (!chapters.length) return null;
    return {
        id: typeof value.id === 'string' ? value.id : `reading-${Date.now()}-${Math.random()}`, title: value.title,
        author: typeof value.author === 'string' ? value.author : '', description: typeof value.description === 'string' ? value.description : '', cover: typeof value.cover === 'string' ? value.cover : '',
        format: ['txt', 'md', 'epub', 'pdf', 'bundle'].includes(value.format) ? value.format : 'txt',
        fileName: typeof value.fileName === 'string' ? value.fileName : undefined, sourceData: typeof value.sourceData === 'string' ? value.sourceData : undefined,
        chapters, createdAt: Number.isFinite(value.createdAt) ? value.createdAt : Date.now(), lastReadAt: Number.isFinite(value.lastReadAt) ? value.lastReadAt : 0,
        lastChapter: Number.isFinite(value.lastChapter) ? Math.max(0, Math.min(chapters.length - 1, value.lastChapter)) : 0,
        collaboratorIds: Array.isArray(value.collaboratorIds) ? value.collaboratorIds.filter((id: unknown): id is string => typeof id === 'string') : [],
        reviews: Array.isArray(value.reviews) ? value.reviews.filter((review: any) => review && typeof review.text === 'string' && typeof review.charId === 'string') : [],
    };
};
export async function loadReadingBooks(): Promise<ReadingBook[]> {
    try {
        const value = JSON.parse(await DB.getAsset(NOVEL_READING_BOOKS_KEY) || '[]');
        return Array.isArray(value) ? value.map(normalizeBook).filter((book): book is ReadingBook => !!book) : [];
    } catch { return []; }
}
export async function saveReadingBooks(books: ReadingBook[]): Promise<void> {
    await DB.saveAsset(NOVEL_READING_BOOKS_KEY, JSON.stringify(books));
}
export function splitReadingChapters(text: string): ReadingChapter[] {
    const normalized = text.replace(/\r\n?/g, '\n').trim();
    if (!normalized) return [];
    const lines = normalized.split('\n');
    const chapters: ReadingChapter[] = [];
    let heading = '第 1 章', body: string[] = [];
    const flush = () => { const content = body.join('\n').trim(); if (content || chapters.length === 0) chapters.push({ id: `chapter-${chapters.length + 1}`, title: heading, text: content || normalized }); body = []; };
    for (const line of lines) {
        if (/^(?:第.{1,12}[章节回卷部篇]|chapter\s+\d+)/i.test(line.trim()) && body.some(item => item.trim())) { flush(); heading = line.trim(); }
        else body.push(line);
    }
    flush();
    return chapters;
}
const htmlToText = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
export async function parseBookFile(file: File): Promise<{ title: string; author: string; format: ReadingBook['format']; chapters: ReadingChapter[] }> {
    const lower = file.name.toLowerCase();
    const format: ReadingBook['format'] = lower.endsWith('.epub') ? 'epub' : lower.endsWith('.pdf') || isPdfFile(file) ? 'pdf' : lower.endsWith('.md') ? 'md' : 'txt';
    const title = file.name.replace(/\.[^.]+$/, '') || '未命名书籍';
    if (format === 'pdf') {
        const result = await extractPdfText(await file.arrayBuffer());
        return { title, author: '', format, chapters: splitReadingChapters(result.text) };
    }
    if (format === 'epub') {
        const zip = await JSZip.loadAsync(await file.arrayBuffer());
        const chapters: ReadingChapter[] = [];
        const htmlFiles = Object.keys(zip.files).filter(name => /\.x?html?$/i.test(name)).sort();
        for (let index = 0; index < htmlFiles.length; index++) {
            const text = htmlToText(await zip.files[htmlFiles[index]].async('string')).trim();
            if (text) chapters.push({ id: `chapter-${index + 1}`, title: `第 ${index + 1} 章`, text });
        }
        return { title, author: '', format, chapters: chapters.length ? chapters : splitReadingChapters('') };
    }
    return { title, author: '', format, chapters: splitReadingChapters(await file.text()) };
}
export function readingBookAsNovelCard(book: ReadingBook) {
    return {
        bookTitle: book.title, subtitle: book.author || '', bookSummary: book.description || '',
        chapters: book.chapters.slice(0, 3).map((chapter, index) => ({ index: index + 1, summary: chapter.text.slice(0, 220) })),
        count: book.chapters.length, readingBookId: book.id,
    };
}
export async function exportReadingBook(book: ReadingBook): Promise<'shared' | 'downloaded' | 'cancelled'> {
    const body = book.chapters.map(chapter => `${chapter.title}\n\n${chapter.text}`).join('\n\n');
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    return shareOrDownloadBlob({ blob, fileName: `${book.title.replace(/[\\/:*?"<>|]/g, '_') || 'book'}.txt`, shareTitle: `导出《${book.title}》`, preferDownloadOnWeb: true });
}
export function buildReadingReviewPrompt(book: ReadingBook, chapter: ReadingChapter, characterName: string, worldSetting: string): string {
    return [
        `你是${characterName}。你正在和用户一起读《${book.title}》${book.author ? `（${book.author}）` : ''}。`,
        worldSetting ? `可用设定：\n${worldSetting}` : '',
        `当前章节：${chapter.title}\n${chapter.text.slice(0, 12000)}`,
        '请写一条自然的角色书评：可以谈感受、人物、细节或和读者交流；不要总结成百科条目，不要写系统提示，不要编造你读过的后续章节。300 字以内。',
    ].filter(Boolean).join('\n\n');
}
