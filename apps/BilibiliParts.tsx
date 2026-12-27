import React, { useEffect, useMemo, useState } from 'react';
import { CaretRight, Gift, Pause, Play, Users, X } from '@phosphor-icons/react';
import TokenImg from '../components/os/TokenImg';
import { useOS } from '../context/OSContext';
import type { CharacterProfile } from '../types';
import { useBlobRefUrl } from '../utils/blobRef';
import { openDB } from '../utils/db';
import { createEconomy, createIndexedDbEconomyStore, type EconomyChannel } from '../utils/xiaoshoujiEconomy';
import { syncEconomyGiftEvent } from '../utils/xiaoshoujiEconomy/memoryBridge';
import { WALLET_CHANNELS } from '../utils/walletView';
import type { BilibiliLive, BilibiliVideo } from '../utils/bilibili';
import { bilibiliPlaceholderCover } from '../utils/bilibili';
import { scenePortrait } from './a02/CharacterScene';

export function formatBilibiliCount(value: number): string {
    if (!Number.isFinite(value) || value <= 0) return '0';
    if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`;
    return String(Math.round(value));
}

export function formatBilibiliDate(value: number): string {
    return new Date(value).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

export function BilibiliVideoCard({ video, onOpen }: { video: BilibiliVideo; onOpen: (video: BilibiliVideo) => void }) {
    return <button type="button" onClick={() => onOpen(video)} className="group min-w-0 text-left">
        <span className="relative block aspect-video overflow-hidden rounded-xl bg-slate-100">
            {video.cover ? <TokenImg value={video.cover} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center bg-gradient-to-br from-[#FB7299] to-[#57B7FF] text-4xl font-black text-white">b</span>}
            <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] text-white">{video.kind === 'slides' ? '图文视频' : '视频'}</span>
            {video.origin === 'ai' && <span className="absolute left-1.5 top-1.5 rounded-md bg-[#FB7299]/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">AI</span>}
            <span className="absolute left-1.5 bottom-1.5 flex items-center gap-1 text-[10px] text-white drop-shadow"><Play weight="fill" /> {formatBilibiliCount(video.views)}</span>
        </span>
        <span className="mt-1.5 line-clamp-2 block text-[13px] font-medium leading-5 text-slate-800">{video.title}</span>
        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400"><span className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-[#FB7299]/15 text-[8px] font-bold text-[#FB7299]">{video.authorName.slice(0, 1)}</span><span className="truncate">{video.authorName}</span></span>
    </button>;
}

export function BilibiliVideoRow({ video, onOpen, subtitle }: { video: BilibiliVideo; onOpen: (video: BilibiliVideo) => void; subtitle?: string }) {
    return <button type="button" onClick={() => onOpen(video)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-50">
        <span className="relative block h-[68px] w-[110px] shrink-0 overflow-hidden rounded-xl bg-slate-100">
            {video.cover ? <TokenImg value={video.cover} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center bg-gradient-to-br from-[#FB7299] to-[#57B7FF] text-2xl font-black text-white">b</span>}
            <span className="absolute bottom-1 right-1 rounded bg-black/65 px-1 text-[9px] text-white">{video.kind === 'slides' ? '图文视频' : '视频'}</span>
        </span>
        <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[13px] font-medium leading-5 text-slate-800">{video.title}</span><span className="mt-1 block truncate text-[11px] text-slate-400">{video.authorName} · {formatBilibiliCount(video.views)}播放</span>{subtitle && <span className="mt-0.5 block truncate text-[11px] text-pink-400">{subtitle}</span>}</span>
        <CaretRight className="shrink-0 text-slate-300" size={16} />
    </button>;
}

export function BilibiliLiveCard({ live, hostPortrait, onOpen }: { live: BilibiliLive; hostPortrait?: string; onOpen: (live: BilibiliLive) => void }) {
    return <button type="button" onClick={() => onOpen(live)} className="min-w-0 text-left">
        <span className="relative block aspect-video overflow-hidden rounded-xl bg-gradient-to-br from-slate-900 to-[#3b2635]">
            {hostPortrait ? <img src={hostPortrait} alt="" className="h-full w-full object-cover opacity-90" /> : <span className="grid h-full w-full place-items-center bg-gradient-to-br from-[#FB7299] to-[#57B7FF] text-4xl font-black text-white">{live.hostName.slice(0, 1)}</span>}
            <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-md bg-[#FB7299] px-1.5 py-0.5 text-[10px] font-bold text-white"><span className="h-1.5 w-1.5 rounded-full bg-white" /> LIVE</span>
            <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] text-white"><Users size={11} /> {formatBilibiliCount(live.viewers)}</span>
        </span>
        <span className="mt-1.5 line-clamp-2 block text-[13px] font-medium leading-5 text-slate-800">{live.title}</span>
        <span className="mt-1 block truncate text-[11px] text-slate-400">{live.hostName}</span>
    </button>;
}

export function BilibiliLiveStage({ host, speaking }: { host?: CharacterProfile; speaking: boolean }) {
    const portrait = host ? scenePortrait(host) : undefined;
    return <div className={`relative flex h-full w-full items-end justify-center overflow-hidden rounded-[22px] bg-[radial-gradient(circle_at_50%_20%,#5f374b,#17121f_72%)] ${speaking ? 'animate-pulse' : ''}`}>
        {portrait ? <TokenImg value={portrait} alt={host?.name || ''} className="h-[92%] max-w-full object-contain object-bottom" /> : <span className="mb-10 grid h-24 w-24 place-items-center rounded-full bg-white/15 text-4xl font-bold text-white">{host?.name.slice(0, 1) || '播'}</span>}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/45 to-transparent" />
    </div>;
}

function SlideshowPlayer({ cover, slides, title }: { cover?: string; slides: string[]; title: string }) {
    const [index, setIndex] = useState(0);
    const [playing, setPlaying] = useState(false);
    useEffect(() => { setIndex(0); setPlaying(false); }, [title, slides.length]);
    useEffect(() => {
        if (!playing || slides.length === 0) return;
        const timer = window.setTimeout(() => {
            setIndex(previous => {
                if (previous + 1 >= slides.length) { setPlaying(false); return previous; }
                return previous + 1;
            });
        }, 4200);
        return () => window.clearTimeout(timer);
    }, [playing, index, slides.length]);
    const line = slides[Math.min(index, Math.max(0, slides.length - 1))] || '';
    return <div className="relative aspect-video overflow-hidden rounded-2xl bg-black">
        {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <div className="h-full w-full bg-gradient-to-br from-slate-800 to-[#35203a]" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20" />
        <div className="absolute inset-x-3 bottom-11 rounded-xl bg-black/55 px-3 py-2 text-center text-sm leading-5 text-white backdrop-blur-sm">{line || '暂无字幕'}</div>
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/80 to-transparent px-3 pb-2 pt-8 text-white">
            <button type="button" aria-label={playing ? '暂停' : '播放'} onClick={() => setPlaying(value => !value)} className="grid h-8 w-8 place-items-center rounded-full bg-white/20">{playing ? <Pause weight="fill" /> : <Play weight="fill" />}</button>
            <div className="flex flex-1 gap-1">{slides.map((_, key) => <span key={key} className={`h-0.5 flex-1 rounded ${key <= index ? 'bg-[#FB7299]' : 'bg-white/25'}`} />)}</div>
            <span className="text-[10px] text-white/70">图文视频</span>
        </div>
    </div>;
}

export function BilibiliPlayer({ video }: { video: BilibiliVideo }) {
    const cover = useBlobRefUrl(video.cover);
    const source = useBlobRefUrl(video.kind === 'video' ? video.video : undefined);
    if (video.kind === 'video' && source) {
        return <div className="aspect-video overflow-hidden rounded-2xl bg-black"><video src={source} poster={cover} controls playsInline preload="metadata" className="h-full w-full object-contain" /></div>;
    }
    if (video.kind === 'video') {
        return <div className="relative aspect-video overflow-hidden rounded-2xl bg-black">{cover ? <img src={cover} alt="" className="h-full w-full object-cover opacity-70" /> : null}<span className="absolute inset-0 grid place-items-center text-sm text-white/75">视频加载中…</span></div>;
    }
    return <SlideshowPlayer cover={cover} slides={video.slides || []} title={video.title} />;
}

export const BILIBILI_GIFTS = [
    { id: 'flower', name: '小花花', symbol: '🌸', amountCents: 100 },
    { id: 'battery', name: '充电', symbol: '🔋', amountCents: 500 },
    { id: 'tv', name: '小电视', symbol: '📺', amountCents: 1000 },
    { id: 'rocket', name: '火箭', symbol: '🚀', amountCents: 5000 },
];

export function BilibiliGiftSheet({ authorId, authorName, onClose }: { authorId: string; authorName: string; onClose: () => void }) {
    const { addToast } = useOS();
    const economy = useMemo(() => createEconomy(createIndexedDbEconomyStore(openDB)), []);
    const [giftId, setGiftId] = useState('flower');
    const [channel, setChannel] = useState<EconomyChannel>('alipay');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const gift = BILIBILI_GIFTS.find(item => item.id === giftId) || BILIBILI_GIFTS[0];
    async function send() {
        if (busy) return;
        if (!authorId || authorId === 'player') { setError('这是你自己的作品，不需要给自己打赏。'); return; }
        setBusy(true); setError('');
        try {
            const result = await economy.execute({
                type: 'send-gift', actor: { kind: 'player' }, fromChannel: channel,
                to: { owner: { kind: 'character', characterId: authorId }, channel: 'wechat' },
                amountCents: gift.amountCents, note: `哔哩哔哩打赏 · ${gift.name}`, commandId: crypto.randomUUID(), at: Date.now(),
            });
            try { await syncEconomyGiftEvent(result.event); } catch { /* 账本已入账，角色记忆允许稍后补写 */ }
            addToast(`已打赏 ${authorName}：${gift.name}`, 'success');
            onClose();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '打赏失败，请稍后重试');
        } finally { setBusy(false); }
    }
    return <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-label="打赏" onClick={onClose}>
        <div className="w-full max-w-lg rounded-t-[28px] bg-white px-5 pb-7 pt-5 shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">打赏 {authorName}</h2><p className="mt-1 text-xs text-slate-400">打赏将进入角色的虚拟钱包，可在账单中查看。</p></div><button type="button" aria-label="关闭打赏" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-500"><X size={18} /></button></div>
            <div className="mt-4 grid grid-cols-4 gap-2">{BILIBILI_GIFTS.map(item => <button key={item.id} type="button" aria-pressed={giftId === item.id} onClick={() => setGiftId(item.id)} className={`flex flex-col items-center gap-1 rounded-2xl border-2 py-3 text-xs ${giftId === item.id ? 'border-[#FB7299] bg-pink-50 text-[#FB7299]' : 'border-transparent bg-slate-50 text-slate-600'}`}><span className="text-2xl">{item.symbol}</span>{item.name}<span className="text-[11px] font-semibold">¥{(item.amountCents / 100).toFixed(2)}</span></button>)}</div>
            <label className="mt-4 block text-sm text-slate-600">扣款账户<select value={channel} onChange={event => setChannel(event.target.value as EconomyChannel)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{WALLET_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
            <button type="button" disabled={busy} onClick={() => void send()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#FB7299] font-semibold text-white disabled:opacity-50"><Gift size={20} />{busy ? '正在打赏…' : `确认打赏 ¥${(gift.amountCents / 100).toFixed(2)}`}</button>
            <p className="mt-2 text-center text-[10px] text-slate-400">仅虚拟金额，不涉及真实支付</p>
        </div>
    </div>;
}

export function BilibiliCoverFallback({ title, className = '' }: { title: string; className?: string }) {
    return <img src={bilibiliPlaceholderCover(title || 'b')} alt="" className={className} />;
}
