import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { parseSnippetHtml } from '../utils/searchSnippet';
import { DB } from '../utils/db';
import { generateBrowserPage, generateBrowserSearch } from '../utils/browserAi';
import {
    browserOwnerData, parseBrowserState, readBrowserState, saveBrowserState,
    truncateOwnerData, updateBrowserOwner, type BrowserBookmark,
    type BrowserPageSnapshot, type BrowserSearchHit, type BrowserSearchRecord,
    type BrowserState, type BrowserVisit,
} from '../utils/browserStore';
import {
    ArrowLeft, ArrowRight, ArrowClockwise, BookmarkSimple, CheckCircle, ClockCounterClockwise, GlobeSimple, MagnifyingGlass,
    ShareNetwork, Sparkle, SpinnerGap, Star, Trash, WarningCircle, X,
} from '@phosphor-icons/react';

type BrowserTab = 'browse' | 'history' | 'bookmarks';
type BrowserScreen = 'tabs' | 'search' | 'page';

function isLikelyUrl(value: string): boolean {
    return /^https?:\/\//i.test(value) || (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(value) && !/\s/.test(value));
}

function normalizeUrl(value: string): string {
    return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

export default function BrowserApp() {
    const { closeApp, characters, apiConfig, addToast } = useOS();
    const [state, setState] = useState<BrowserState>(() => parseBrowserState(null));
    const stateRef = useRef(state);
    const [loaded, setLoaded] = useState(false);
    const [tab, setTab] = useState<BrowserTab>('browse');
    const [screen, setScreen] = useState<BrowserScreen>('tabs');
    const [returnScreen, setReturnScreen] = useState<'tabs' | 'search'>('tabs');
    const [queryInput, setQueryInput] = useState('');
    const [results, setResults] = useState<BrowserSearchHit[]>([]);
    const [currentPage, setCurrentPage] = useState<BrowserPageSnapshot | null>(null);
    const [loading, setLoading] = useState<'search' | 'page' | null>(null);
    const [error, setError] = useState('');
    const [shareOpen, setShareOpen] = useState(false);
    const [selectedCharacters, setSelectedCharacters] = useState<string[]>([]);
    const [shareBusy, setShareBusy] = useState(false);

    const owner = 'player';
    const ownerData = useMemo(() => browserOwnerData(state, owner), [state]);
    const currentBookmark = currentPage ? ownerData.bookmarks.find(bookmark => bookmark.url === currentPage.url) : undefined;

    const commit = useCallback(async (updater: (previous: BrowserState) => BrowserState) => {
        const next = updater(stateRef.current);
        stateRef.current = next;
        setState(next);
        await saveBrowserState(next);
    }, []);

    useEffect(() => {
        let alive = true;
        readBrowserState().then(next => {
            if (!alive) return;
            stateRef.current = next; setState(next); setLoaded(true);
        }).catch(() => { if (alive) setLoaded(true); });
        return () => { alive = false; };
    }, []);

    useLocalBackHandler(() => {
        if (shareOpen) { setShareOpen(false); return true; }
        if (screen === 'page') { setScreen(returnScreen); setError(''); return true; }
        if (screen === 'search') { setScreen('tabs'); setError(''); return true; }
        if (tab !== 'browse') { setTab('browse'); return true; }
        closeApp();
        return true;
    }, 35, true);

    function searchMessage(cause: unknown): string {
        return cause instanceof Error ? cause.message : '网页请求失败，请稍后重试';
    }

    async function addSearchRecord(query: string, hits: BrowserSearchHit[]): Promise<void> {
        const record: BrowserSearchRecord = { id: crypto.randomUUID(), ownerId: owner, query, createdAt: Date.now(), results: hits };
        await commit(previous => updateBrowserOwner(previous, owner, current => truncateOwnerData({ ...current, searches: [...current.searches, record] })));
    }

    async function runSearch(rawQuery?: string): Promise<void> {
        if (loading) return;
        const text = (rawQuery ?? queryInput).trim().slice(0, 120);
        if (!text) return;
        setQueryInput(text); setError(''); setScreen('search'); setResults([]); setLoading('search');
        try {
            const hits = await generateBrowserSearch(text, apiConfig);
            setResults(hits);
            await addSearchRecord(text, hits);
        } catch (cause) {
            setError(searchMessage(cause));
        } finally { setLoading(null); }
    }

    async function openUrl(rawUrl: string, title?: string, summary = ''): Promise<void> {
        if (loading) return;
        const url = normalizeUrl(rawUrl.trim());
        setError(''); setLoading('page'); setReturnScreen(screen === 'search' ? 'search' : 'tabs'); setCurrentPage(null); setScreen('page');
        try {
            const page = await generateBrowserPage({ title: title || url, url, domain: rawUrl.includes('://') ? new URL(url).hostname.replace(/^www\./, '') : rawUrl.split('/')[0], description: summary }, apiConfig);
            setCurrentPage(page);
            const visit: BrowserVisit = { id: crypto.randomUUID(), ownerId: owner, title: page.title, url: page.url, domain: page.domain, summary: page.summary, source: screen === 'search' ? 'search' : 'url', visitedAt: Date.now(), page };
            await commit(previous => updateBrowserOwner(previous, owner, current => truncateOwnerData({ ...current, visits: [...current.visits, visit] })));
        } catch (cause) {
            setError(searchMessage(cause));
            setScreen(returnScreen === 'search' && results.length ? 'search' : 'tabs');
        } finally { setLoading(null); }
    }

    async function openSearchHit(hit: BrowserSearchHit): Promise<void> {
        if (loading) return;
        setError(''); setLoading('page'); setReturnScreen('search'); setCurrentPage(null); setScreen('page');
        try {
            const page = await generateBrowserPage(hit, apiConfig);
            setCurrentPage(page);
            const visit: BrowserVisit = { id: crypto.randomUUID(), ownerId: owner, title: page.title, url: page.url, domain: page.domain, summary: page.summary, source: 'search', visitedAt: Date.now(), page };
            await commit(previous => updateBrowserOwner(previous, owner, current => truncateOwnerData({ ...current, visits: [...current.visits, visit] })));
        } catch (cause) {
            setError(searchMessage(cause));
            setScreen('search');
        } finally { setLoading(null); }
    }

    function openSearchRecord(record: BrowserSearchRecord) {
        setQueryInput(record.query); setResults(record.results); setError(''); setScreen('search');
    }

    async function openVisit(visit: BrowserVisit) {
        if (visit.page) {
            setCurrentPage(visit.page); setError(''); setReturnScreen('tabs'); setScreen('page');
            return;
        }
        setError(''); setLoading('page'); setReturnScreen('tabs'); setCurrentPage(null); setScreen('page');
        try {
            const page = await generateBrowserPage({ title: visit.title, url: visit.url, domain: visit.domain, description: visit.summary }, apiConfig);
            setCurrentPage(page);
            await commit(previous => updateBrowserOwner(previous, owner, current => truncateOwnerData({
                ...current, visits: current.visits.map(item => item.id === visit.id ? { ...item, page } : item),
            })));
        } catch (cause) { setError(searchMessage(cause)); setScreen('tabs'); } finally { setLoading(null); }
    }

    async function toggleBookmark(page: BrowserPageSnapshot): Promise<void> {
        const existing = ownerData.bookmarks.find(bookmark => bookmark.url === page.url);
        if (existing) {
            await commit(previous => updateBrowserOwner(previous, owner, current => truncateOwnerData({ ...current, bookmarks: current.bookmarks.filter(bookmark => bookmark.id !== existing.id) })));
            addToast('已取消收藏', 'success');
            return;
        }
        const bookmark: BrowserBookmark = { id: crypto.randomUUID(), ownerId: owner, title: page.title, url: page.url, domain: page.domain, summary: page.summary, savedAt: Date.now(), page };
        await commit(previous => updateBrowserOwner(previous, owner, current => truncateOwnerData({ ...current, bookmarks: [...current.bookmarks, bookmark] })));
        addToast('已收藏到浏览器', 'success');
    }

    async function openBookmark(bookmark: BrowserBookmark) {
        if (bookmark.page) { setCurrentPage(bookmark.page); setError(''); setReturnScreen('tabs'); setScreen('page'); return; }
        await openUrl(bookmark.url, bookmark.title, bookmark.summary);
    }

    async function removeBookmark(bookmarkId: string): Promise<void> {
        await commit(previous => updateBrowserOwner(previous, owner, current => truncateOwnerData({ ...current, bookmarks: current.bookmarks.filter(bookmark => bookmark.id !== bookmarkId) })));
        addToast('已删除收藏', 'success');
    }

    async function clearHistory(): Promise<void> {
        await commit(previous => updateBrowserOwner(previous, owner, current => ({ ...current, searches: [], visits: [] })));
        addToast('浏览器历史已清空', 'success');
    }

    function openShare() {
        if (!currentPage) return;
        setSelectedCharacters([]); setShareOpen(true);
    }

    async function sendShare(): Promise<void> {
        if (!currentPage || shareBusy || selectedCharacters.length === 0) return;
        setShareBusy(true);
        try {
            const page = currentPage;
            const sentAt = Date.now();
            for (const characterId of selectedCharacters) {
                const character = characters.find(item => item.id === characterId);
                if (!character) continue;
                const itemId = crypto.randomUUID();
                const content = `我在浏览器看到这个网站，分享给你：\n《${page.title}》\n${page.url}\n${page.summary}`;
                try {
                    await DB.saveMessageOnce(`browser-share:${itemId}:${characterId}`, {
                        charId: characterId, role: 'user', type: 'text', content, timestamp: sentAt,
                        metadata: { source: 'browser-share', browserShare: { title: page.title, url: page.url, domain: page.domain, summary: page.summary } },
                    });
                } catch {
                    addToast(`发给${character.name}的聊天消息保存失败`, 'error');
                    continue;
                }
                await commit(previous => updateBrowserOwner(previous, characterId, current => truncateOwnerData({
                    ...current,
                    inbox: [...current.inbox, { id: itemId, ownerId: characterId, fromId: owner, title: page.title, url: page.url, domain: page.domain, summary: page.summary, sentAt, page }],
                })));
            }
            addToast(`已分享给 ${selectedCharacters.length} 位角色`, 'success');
            setShareOpen(false);
        } finally { setShareBusy(false); }
    }

    function openTab(next: BrowserTab) {
        setTab(next); setScreen('tabs'); setError('');
    }

    function submitQuery() {
        if (loading) return;
        const text = queryInput.trim();
        if (!text) return;
        if (isLikelyUrl(text)) void openUrl(text);
        else void runSearch(text);
    }

    function renderHome() {
        return <div className="space-y-4 px-4 pb-6 pt-5">
            <section className="rounded-3xl bg-[linear-gradient(135deg,#EEF2FF_0%,#E0F2FE_100%)] p-5">
                <div className="flex items-center gap-2 text-indigo-500"><Sparkle size={21} weight="fill" /><span className="text-xs font-semibold uppercase tracking-[0.25em]">AI Browser</span></div>
                <h2 className="mt-2 text-[25px] font-semibold leading-tight text-slate-900">想搜什么，<br />让网页自己长出来。</h2>
                <p className="mt-2 text-xs leading-5 text-slate-500">输入一个词或网址，搜索结果和网页内容会由 AI 按场景生成；收藏和分享都会保存在这台手机里。</p>
                <form onSubmit={event => { event.preventDefault(); if (loaded) submitQuery(); }} className="mt-4 flex items-center gap-2 rounded-2xl bg-white p-2 shadow-sm">
                    <MagnifyingGlass size={18} className="ml-1 shrink-0 text-slate-400" />
                    <input value={queryInput} onChange={event => setQueryInput(event.target.value)} placeholder="搜索或输入网址" className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400" />
                    <button type="submit" aria-label="搜索" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-500 text-white"><ArrowRight size={18} /></button>
                </form>
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold">最近搜索</h3>
                {ownerData.searches.length === 0 ? <p className="mt-2 text-xs text-slate-400">还没有搜索记录，输入关键词开始。</p> : <div className="mt-3 flex flex-wrap gap-2">{ownerData.searches.slice(-6).reverse().map(record => <button key={record.id} type="button" onClick={() => openSearchRecord(record)} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600">{record.query}</button>)}</div>}
                <button type="button" onClick={() => { setTab('history'); setScreen('tabs'); }} className="mt-3 text-xs text-indigo-500">查看全部历史</button>
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold">最近收藏</h3>
                {ownerData.bookmarks.length === 0 ? <p className="mt-2 text-xs text-slate-400">打开一个网站后，点右上角的星标即可收藏。</p> : <div className="mt-2 space-y-2">{ownerData.bookmarks.slice(-3).reverse().map(bookmark => <button key={bookmark.id} type="button" onClick={() => void openBookmark(bookmark)} className="flex w-full items-center gap-3 rounded-xl bg-slate-50 p-3 text-left"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-indigo-500"><Star size={16} weight="fill" /></span><span className="min-w-0"><span className="block truncate text-xs font-medium text-slate-700">{bookmark.title}</span><span className="mt-0.5 block truncate text-[10px] text-slate-400">{bookmark.domain}</span></span></button>)}</div>}
            </section>
        </div>;
    }

    function renderHistory() {
        const searches = [...ownerData.searches].reverse().slice(0, 30);
        const visits = [...ownerData.visits].reverse().slice(0, 30);
        return <div className="space-y-4 px-4 pb-6 pt-4">
            {searches.length > 0 || visits.length > 0 ? <div className="flex justify-end"><button type="button" onClick={() => void clearHistory()} className="flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] text-slate-400 shadow-sm"><Trash size={13} />清空历史</button></div> : <div className="rounded-2xl bg-white px-4 py-10 text-center shadow-sm"><ClockCounterClockwise size={34} className="mx-auto text-slate-300" /><p className="mt-3 text-sm text-slate-500">还没有浏览历史</p></div>}
            {searches.length > 0 && <section className="rounded-2xl bg-white p-4 shadow-sm"><h3 className="flex items-center gap-2 text-sm font-semibold"><MagnifyingGlass size={17} className="text-indigo-500" />搜索记录</h3><div className="mt-2 space-y-1">{searches.map(record => <button key={record.id} type="button" onClick={() => openSearchRecord(record)} className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left active:bg-slate-50"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-500"><MagnifyingGlass size={15} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-700">{record.query}</span><span className="mt-0.5 block text-[10px] text-slate-400">{new Date(record.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {record.results.length} 条结果</span></span></button>)}</div></section>}
            {visits.length > 0 && <section className="rounded-2xl bg-white p-4 shadow-sm"><h3 className="flex items-center gap-2 text-sm font-semibold"><GlobeSimple size={17} className="text-indigo-500" />访问记录</h3><div className="mt-2 space-y-1">{visits.map(visit => <button key={visit.id} type="button" onClick={() => void openVisit(visit)} className="flex w-full items-start gap-3 rounded-xl px-1 py-2.5 text-left active:bg-slate-50"><span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-500"><GlobeSimple size={15} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-700">{visit.title}</span><span className="mt-0.5 block truncate text-[10px] text-slate-400">{visit.domain} · {new Date(visit.visitedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></span></button>)}</div></section>}
        </div>;
    }

    function renderBookmarks() {
        return <div className="space-y-3 px-4 pb-6 pt-4">
            {ownerData.bookmarks.length === 0 ? <div className="rounded-2xl bg-white px-4 py-10 text-center shadow-sm"><Star size={34} className="mx-auto text-slate-300" /><p className="mt-3 text-sm text-slate-500">还没有收藏网站</p><p className="mt-1 text-xs text-slate-400">打开网站后点星标，记录会出现在这里。</p></div> : ownerData.bookmarks.slice().reverse().map(bookmark => <div key={bookmark.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
                <button type="button" onClick={() => void openBookmark(bookmark)} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-medium text-slate-800">{bookmark.title}</span><span className="mt-1 block truncate text-[11px] text-indigo-500">{bookmark.domain}</span><span className="mt-1 block line-clamp-2 text-xs leading-5 text-slate-400">{bookmark.summary}</span></button>
                <button type="button" aria-label="删除收藏" onClick={() => void removeBookmark(bookmark.id)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-400"><X size={16} /></button>
            </div>)}
        </div>;
    }

    function renderSearch() {
        return <div className="pb-6">
            {loading === 'search' && <div className="flex items-center gap-2 px-4 pt-4 text-xs text-slate-400"><SpinnerGap size={16} className="animate-spin" />AI 正在生成搜索结果…</div>}
            {loading === 'page' && <div className="mx-4 mt-4 flex items-center gap-2 rounded-2xl bg-indigo-50 px-3 py-3 text-xs text-indigo-600"><SpinnerGap size={16} className="animate-spin" />AI 正在生成网页…</div>}
            {error && <div role="alert" className="mx-4 mt-4 flex items-start gap-2 rounded-2xl bg-rose-50 px-3 py-3 text-xs leading-5 text-rose-700"><WarningCircle size={17} className="mt-0.5 shrink-0" />{error}</div>}
            {!loading && results.length === 0 && <div className="px-4 py-10 text-center"><GlobeSimple size={34} className="mx-auto text-slate-300" /><p className="mt-3 text-sm text-slate-500">没有找到结果</p></div>}
            <div className="space-y-3 px-4 pt-4">{results.map(item => <button key={`${item.url}-${item.title}`} type="button" onClick={() => void openSearchHit(item)} className="block w-full rounded-2xl bg-white p-4 text-left shadow-sm active:bg-slate-50">
                <div className="flex items-center gap-2 text-[10px] text-slate-400"><span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-indigo-50 text-[8px] font-bold text-indigo-500">{item.domain.slice(0, 1).toUpperCase()}</span><span className="truncate text-slate-600">{item.domain}</span><span className="truncate text-slate-300">· {item.url}</span></div>
                <h3 className="mt-2 text-[15px] font-semibold leading-6 text-indigo-600">{item.title}</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">{parseSnippetHtml(item.description).map((seg, index) => seg.bold ? <strong key={index}>{seg.text}</strong> : seg.text)}</p>
            </button>)}</div>
            {!loading && results.length > 0 && <p className="px-4 pt-3 text-center text-[10px] text-slate-300">搜索结果由 AI 模拟生成</p>}
        </div>;
    }

    function renderPage() {
        if (!currentPage) {
            return <div className="flex flex-col items-center justify-center px-4 py-16 text-center"><SpinnerGap size={28} className="animate-spin text-indigo-500" /><p className="mt-3 text-sm text-slate-500">AI 正在生成网页…</p></div>;
        }
        const page = currentPage;
        return <div className="pb-8">
            <div className="border-b border-slate-100 bg-white px-4 py-4">
                <h1 className="text-[22px] font-semibold leading-8 text-slate-900">{page.title}</h1>
                <p className="mt-1 truncate text-[11px] text-indigo-500">{page.domain} · {page.url}</p>
                {page.summary && <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-500">{page.summary}</p>}
            </div>
            <article className="space-y-5 px-4 pt-5">
                {page.sections.map((section, index) => <section key={`${section.heading || 'section'}-${index}`}>
                    {section.heading && <h2 className="text-[17px] font-semibold leading-6 text-slate-900">{section.heading}</h2>}
                    {section.text && <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">{section.text}</p>}
                    {section.bullets && section.bullets.length > 0 && <ul className="mt-2 space-y-1.5">{section.bullets.map((bullet, bulletIndex) => <li key={bulletIndex} className="flex gap-2 text-sm leading-6 text-slate-600"><span className="text-indigo-400">•</span><span>{bullet}</span></li>)}</ul>}
                </section>)}
                {page.links.length > 0 && <section className="rounded-2xl bg-white p-4 shadow-sm"><h2 className="text-sm font-semibold text-slate-800">相关阅读</h2><div className="mt-2 divide-y divide-slate-100">{page.links.map(link => <button key={`${link.url}-${link.title}`} type="button" onClick={() => void openUrl(link.url, link.title)} className="flex w-full items-center gap-2 py-3 text-left text-sm text-indigo-600"><GlobeSimple size={15} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{link.title}</span></button>)}</div></section>}
            </article>
        </div>;
    }

    function renderContent() {
        if (!loaded) return <div className="flex flex-1 items-center justify-center gap-2 py-20 text-sm text-slate-400"><SpinnerGap size={18} className="animate-spin" />正在读取浏览器…</div>;
        if (screen === 'search') return renderSearch();
        if (screen === 'page') return renderPage();
        if (tab === 'history') return renderHistory();
        if (tab === 'bookmarks') return renderBookmarks();
        return renderHome();
    }

    const navItems: Array<{ id: BrowserTab; label: string }> = [
        { id: 'browse', label: '浏览' }, { id: 'history', label: '历史' }, { id: 'bookmarks', label: '收藏' },
    ];

    return <main className="flex h-full min-h-0 flex-col bg-[#F7F8FC] text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        {screen === 'search' ? <header className="flex shrink-0 items-center gap-2 border-b border-slate-100 bg-white px-2 py-2">
            <button type="button" aria-label="返回" onClick={() => { setScreen('tabs'); setError(''); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500"><ArrowLeft size={20} /></button>
            <form onSubmit={event => { event.preventDefault(); submitQuery(); }} className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5"><MagnifyingGlass size={16} className="shrink-0 text-slate-400" /><input value={queryInput} onChange={event => setQueryInput(event.target.value)} placeholder="搜索或输入网址" className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-slate-400" /></form>
            <button type="button" aria-label="重新搜索" disabled={loading !== null} onClick={() => void runSearch()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-indigo-500 disabled:opacity-40"><ArrowClockwise size={19} /></button>
        </header> : screen === 'page' ? <header className="flex shrink-0 items-center gap-1 border-b border-slate-100 bg-white px-2 py-2">
            <button type="button" aria-label="返回" onClick={() => { setScreen(returnScreen); setError(''); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500"><ArrowLeft size={20} /></button>
            <div className="min-w-0 flex-1 rounded-full bg-slate-100 px-3 py-2 text-xs text-slate-500"><span className="block truncate">{currentPage ? currentPage.url : '正在生成网页…'}</span></div>
            <button type="button" aria-label={currentBookmark ? '取消收藏' : '收藏网站'} disabled={!currentPage} onClick={() => currentPage && void toggleBookmark(currentPage)} className={`grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-30 ${currentBookmark ? 'text-amber-400' : 'text-slate-400'}`}><BookmarkSimple size={21} weight={currentBookmark ? 'fill' : 'regular'} /></button>
            <button type="button" aria-label="分享给角色" disabled={!currentPage} onClick={openShare} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-400 disabled:opacity-30"><ShareNetwork size={20} /></button>
        </header> : <header className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-white px-4 py-3">
            <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-500"><GlobeSimple size={19} /></span><div><h1 className="text-base font-semibold">{tab === 'browse' ? '浏览器' : tab === 'history' ? '历史' : '收藏'}</h1><p className="text-[10px] text-slate-400">{tab === 'browse' ? 'AI 自动生成搜索结果' : tab === 'history' ? '这台手机里留下的搜索与访问' : '收藏的网站和分享记录'}</p></div></div>

        </header>}
        <div className="min-h-0 flex-1 overflow-y-auto">{renderContent()}</div>
        {screen === 'tabs' && <nav className="grid shrink-0 grid-cols-3 border-t border-slate-200 bg-white px-4 pb-1 pt-1" aria-label="浏览器主导航">{navItems.map(item => <button key={item.id} type="button" aria-current={tab === item.id ? 'page' : undefined} onClick={() => openTab(item.id)} className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] ${tab === item.id ? 'font-semibold text-indigo-600' : 'text-slate-400'}`}>{item.id === 'browse' ? <GlobeSimple size={22} /> : item.id === 'history' ? <ClockCounterClockwise size={22} /> : <Star size={22} />}{item.label}</button>)}</nav>}
        {shareOpen && currentPage && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/35" role="dialog" aria-modal="true" aria-label="分享给角色" onClick={() => setShareOpen(false)}>
            <div className="w-full max-w-lg rounded-t-[28px] bg-white px-5 pb-7 pt-5 shadow-2xl" onClick={event => event.stopPropagation()}>
                <div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">分享给角色</h2><p className="mt-1 text-xs text-slate-400">网站会发送到角色私聊，并记在 TA 的浏览器收到记录里。</p></div><button type="button" aria-label="关闭分享" onClick={() => setShareOpen(false)} className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-500"><X size={18} /></button></div>
                <p className="mt-4 truncate rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">{currentPage.title}</p>
                {characters.length === 0 ? <p className="mt-4 text-sm text-slate-400">还没有可以分享的角色。</p> : <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">{characters.map(character => {
                    const selected = selectedCharacters.includes(character.id);
                    return <button key={character.id} type="button" aria-pressed={selected} onClick={() => setSelectedCharacters(previous => selected ? previous.filter(id => id !== character.id) : [...previous, character.id])} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${selected ? 'bg-indigo-50' : 'bg-slate-50'}`}><span className="grid h-9 w-9 place-items-center rounded-full bg-white text-xs font-bold text-indigo-500">{character.name.slice(0, 1)}</span><span className="min-w-0 flex-1 truncate text-sm text-slate-700">{character.name}</span><span className={`grid h-5 w-5 place-items-center rounded-full border ${selected ? 'border-indigo-500 bg-indigo-500 text-white' : 'border-slate-300 text-transparent'}`}><CheckCircle size={15} weight="fill" /></span></button>;
                })}</div>}
                <div className="mt-4 flex gap-2"><button type="button" onClick={() => setShareOpen(false)} className="min-h-11 flex-1 rounded-xl bg-slate-100 text-sm text-slate-600">取消</button><button type="button" disabled={shareBusy || selectedCharacters.length === 0} onClick={() => void sendShare()} className="min-h-11 flex-[2] rounded-xl bg-indigo-500 text-sm font-semibold text-white disabled:opacity-40">{shareBusy ? '正在分享…' : `分享给 ${selectedCharacters.length || ''} 位角色`}</button></div>
            </div>
        </div>}
    </main>;
}
