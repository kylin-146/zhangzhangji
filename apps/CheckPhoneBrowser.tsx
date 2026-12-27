import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowClockwise, CaretLeft, GlobeSimple, MagnifyingGlass, ShareNetwork, Sparkle, SpinnerGap, WarningCircle } from '@phosphor-icons/react';
import type { APIConfig, CharacterProfile } from '../types';
import { generateCharacterBrowserHistory } from '../utils/browserAi';
import {
    browserOwnerData, defaultBrowserState, normalizeSearchHits, readBrowserState, saveBrowserState,
    truncateOwnerData, updateBrowserOwner, type BrowserSearchRecord, type BrowserState, type BrowserVisit,
} from '../utils/browserStore';

interface Props {
    targetChar: CharacterProfile;
    apiConfig: APIConfig;
    onBack: () => void;
}

const timeLabel = (timestamp: number) => new Date(timestamp).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function CheckPhoneBrowser({ targetChar, apiConfig, onBack }: Props) {
    const [state, setState] = useState<BrowserState>(() => defaultBrowserState());
    const [loaded, setLoaded] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const stateRef = useRef(state);
    const autoForRef = useRef('');

    useEffect(() => { stateRef.current = state; }, [state]);

    useEffect(() => {
        let alive = true;
        setLoaded(false); setError('');
        readBrowserState().then(next => {
            if (!alive) return;
            stateRef.current = next; setState(next); setLoaded(true);
        }).catch(() => {
            if (!alive) return;
            setLoaded(true); setError('角色浏览器记录读取失败');
        });
        return () => { alive = false; };
    }, [targetChar.id]);

    const ownerData = useMemo(() => browserOwnerData(state, targetChar.id), [state, targetChar.id]);

    async function generateHistory(append = false): Promise<void> {
        if (busy) return;
        setBusy(true); setError('');
        try {
            const draft = await generateCharacterBrowserHistory(targetChar, apiConfig);
            const now = Date.now();
            const searches: BrowserSearchRecord[] = draft.searches.map((item, index) => ({
                id: crypto.randomUUID(), ownerId: targetChar.id, query: item.query, createdAt: now - (index + 1) * 9 * 60 * 1000, results: [],
            }));
            const visits: BrowserVisit[] = draft.visits.map((item, index) => ({
                id: crypto.randomUUID(), ownerId: targetChar.id, title: item.title, url: item.url, domain: item.domain || item.url,
                summary: item.summary, source: 'search', visitedAt: now - (index + 1) * 17 * 60 * 1000,
            }));
            const next = updateBrowserOwner(stateRef.current, targetChar.id, current => truncateOwnerData({
                ...current,
                searches: append ? [...current.searches, ...searches] : searches,
                visits: append ? [...current.visits, ...visits] : visits,
                generatedAt: now,
            }));
            stateRef.current = next; setState(next);
            await saveBrowserState(next);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '生成角色浏览记录失败');
        } finally { setBusy(false); }
    }

    useEffect(() => {
        if (!loaded || busy || autoForRef.current === targetChar.id) return;
        if (ownerData.searches.length > 0 || ownerData.visits.length > 0) { autoForRef.current = targetChar.id; return; }
        autoForRef.current = targetChar.id;
        if (!apiConfig.baseUrl?.trim() || !apiConfig.model?.trim()) return;
        void generateHistory(false);
    }, [loaded, targetChar.id, ownerData.searches.length, ownerData.visits.length, apiConfig]);

    const hasData = ownerData.searches.length > 0 || ownerData.visits.length > 0;

    return <div className="absolute inset-0 flex flex-col overflow-hidden bg-white text-slate-900" data-checkphone-browser="true" data-statusbar-tone="dark">
        <header className="shrink-0 border-b border-slate-100 bg-white px-3" style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="relative flex h-12 items-center justify-center">
                <button type="button" aria-label="返回手机桌面" onClick={onBack} className="absolute left-0 grid h-9 w-9 place-items-center rounded-full text-slate-700 active:bg-slate-100"><CaretLeft size={24} /></button>
                <div className="flex items-center gap-1.5"><GlobeSimple size={19} className="text-indigo-500" /><h1 className="text-[18px] font-semibold">{targetChar.name} 的浏览器</h1></div>
                <button type="button" aria-label="刷新或生成浏览记录" disabled={busy} onClick={() => void generateHistory(hasData)} className="absolute right-0 grid h-9 w-9 place-items-center rounded-full text-indigo-500 active:bg-indigo-50 disabled:opacity-40">{busy ? <SpinnerGap size={19} className="animate-spin" /> : <ArrowClockwise size={20} />}</button>
            </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#f7f8fc] px-4 py-4 no-scrollbar" style={{ paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}>
            {!loaded ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400"><SpinnerGap size={18} className="animate-spin" />正在读取 TA 的浏览器…</div> : <>
                {error && <div role="alert" className="mb-3 flex items-start gap-2 rounded-2xl bg-rose-50 px-3 py-3 text-xs leading-5 text-rose-700"><WarningCircle size={17} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
                {busy && <div className="mb-3 flex items-center gap-2 rounded-2xl bg-indigo-50 px-3 py-3 text-xs text-indigo-600"><SpinnerGap size={16} className="animate-spin" />AI 正在按 {targetChar.name} 的人设生成最近浏览记录…</div>}
                {!hasData && !busy && <div className="rounded-2xl bg-white px-4 py-8 text-center shadow-sm"><GlobeSimple size={36} className="mx-auto text-slate-300" /><p className="mt-3 text-sm text-slate-500">TA 的浏览器里还没有记录</p><p className="mt-1 text-xs text-slate-400">可以按角色最近的生活生成一批搜索与访问记录。</p><button type="button" disabled={busy} onClick={() => void generateHistory(false)} className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-indigo-500 px-4 py-2 text-xs font-semibold text-white"><Sparkle size={15} />生成浏览记录</button></div>}
                {ownerData.searches.length > 0 && <section className="mb-3 rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="flex items-center gap-2 text-sm font-semibold"><MagnifyingGlass size={17} className="text-indigo-500" />搜索记录<span className="text-[11px] font-normal text-slate-400">{ownerData.searches.length}</span></h2>
                    <div className="mt-2 space-y-1">{ownerData.searches.slice().reverse().map(record => <div key={record.id} className="flex items-center gap-3 rounded-xl px-1 py-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-500"><MagnifyingGlass size={15} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm text-slate-700">{record.query}</p><p className="mt-0.5 text-[10px] text-slate-400">{timeLabel(record.createdAt)}</p></div></div>)}</div>
                </section>}
                {ownerData.visits.length > 0 && <section className="mb-3 rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="flex items-center gap-2 text-sm font-semibold"><GlobeSimple size={17} className="text-indigo-500" />访问记录<span className="text-[11px] font-normal text-slate-400">{ownerData.visits.length}</span></h2>
                    <div className="mt-2 space-y-1">{ownerData.visits.slice().reverse().map(visit => <div key={visit.id} className="flex items-start gap-3 rounded-xl px-1 py-2.5"><span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-500"><GlobeSimple size={15} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm text-slate-700">{visit.title}</p><p className="mt-0.5 truncate text-[10px] text-indigo-500">{visit.domain}</p><p className="mt-1 line-clamp-2 text-[11px] leading-5 text-slate-400">{visit.summary}</p><p className="mt-1 text-[10px] text-slate-300">{timeLabel(visit.visitedAt)}</p></div></div>)}</div>
                </section>}
                {ownerData.inbox.length > 0 && <section className="rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="flex items-center gap-2 text-sm font-semibold"><ShareNetwork size={17} className="text-indigo-500" />收到的分享<span className="text-[11px] font-normal text-slate-400">{ownerData.inbox.length}</span></h2>
                    <div className="mt-2 space-y-2">{ownerData.inbox.slice().reverse().map(item => <div key={item.id} className="rounded-xl bg-slate-50 p-3"><p className="text-sm font-medium text-slate-700">{item.title}</p><p className="mt-1 truncate text-[10px] text-indigo-500">{item.domain}</p><p className="mt-1 line-clamp-2 text-[11px] leading-5 text-slate-400">{item.summary}</p><p className="mt-1 text-[10px] text-slate-300">{timeLabel(item.sentAt)} · 来自玩家</p></div>)}</div>
                </section>}
                {hasData && <p className="mt-4 text-center text-[10px] leading-5 text-slate-400">浏览器搜索记录和收到的分享保存在角色自己的浏览器里，与玩家的浏览记录分开。</p>}
            </>}
        </div>
    </div>;
}
