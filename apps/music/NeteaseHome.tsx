import React, { useCallback, useEffect, useState } from 'react';
import {
    ChatCircleDots, Compass, DotsThree, Heart, List, ListBullets, MagnifyingGlass, Microphone,
    MusicNote, Pause, Play, Plus, Radio, Scan, User as UserIcon,
} from '@phosphor-icons/react';
import { useOS } from '../../context/OSContext';
import Modal from '../../components/os/Modal';
import TokenImg from '../../components/os/TokenImg';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { musicApi, toHttps, useMusic, type Song } from '../../context/MusicContext';
import { CoverArt } from './MusicUI';

type MainTab = 'recommend' | 'discover' | 'roam' | 'notes' | 'me';

interface PlaylistCard {
    id: number;
    name: string;
    cover: string;
    playCount?: number;
    trackCount?: number;
    creator?: string;
}

interface ChartCard {
    id: number;
    name: string;
    cover: string;
    updateFrequency?: string;
}

interface UserPlaylist {
    id: number;
    name: string;
    cover: string;
    trackCount: number;
    creator?: string;
}

const mapSong = (song: any): Song => ({
    id: song.id,
    name: song.name,
    artists: (song.ar || song.artists || []).map((artist: any) => artist.name).join(' / '),
    album: song.al?.name || song.album?.name || '',
    albumPic: toHttps(song.al?.picUrl || song.album?.picUrl || ''),
    duration: (song.dt || song.duration || 0) / 1000,
    fee: song.fee ?? 0,
});

const formatPlayCount = (count?: number) => {
    const value = count || 0;
    if (value >= 100000000) return `${(value / 100000000).toFixed(1)}亿`;
    if (value >= 10000) return `${Math.floor(value / 10000)}万`;
    return String(value);
};

const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 11) return '早上好';
    if (hour < 13) return '中午好';
    if (hour < 19) return '下午好';
    return '晚上好';
};

const NeteaseHome: React.FC<{
    closeApp: () => void;
    onOpenPlayer: () => void;
    onOpenSearch: () => void;
    onOpenSettings: () => void;
    onOpenLocal: () => void;
    onOpenProfile: () => void;
}> = ({ closeApp, onOpenPlayer, onOpenSearch, onOpenSettings, onOpenLocal, onOpenProfile }) => {
    const { userProfile, addToast } = useOS();
    const {
        cfg, profile, profileLoading, current, playing, liked, localAlbumSongs,
        playSong, togglePlay, nextSong, prevSong,
    } = useMusic();
    const [tab, setTab] = useState<MainTab>('recommend');
    const [discoverKind, setDiscoverKind] = useState<'音乐' | '播客' | '听书'>('音乐');
    const [discoverCategory, setDiscoverCategory] = useState('精选');
    const [noteTab, setNoteTab] = useState<'关注' | '推荐'>('推荐');
    const [mineTab, setMineTab] = useState<'音乐' | '播客' | '笔记'>('音乐');
    const [showMenu, setShowMenu] = useState(false);
    const [loading, setLoading] = useState(true);
    const [daily, setDaily] = useState<Song[]>([]);
    const [playlists, setPlaylists] = useState<PlaylistCard[]>([]);
    const [charts, setCharts] = useState<ChartCard[]>([]);
    const [userPlaylists, setUserPlaylists] = useState<UserPlaylist[]>([]);

    useLocalBackHandler(() => {
        if (tab === 'recommend') return false;
        setTab('recommend');
        return true;
    }, 10, true);

    useEffect(() => {
        if (profileLoading) return;
        let active = true;
        setLoading(true);
        const load = async () => {
            const [dailyResult, playlistResult, chartResult] = await Promise.allSettled([
                musicApi.recommendSongs(cfg),
                musicApi.call(cfg, '/personalized', { limit: 6 }),
                musicApi.call(cfg, '/toplist', {}),
            ]);
            if (!active) return;
            if (dailyResult.status === 'fulfilled') {
                const value = dailyResult.value as any;
                setDaily((value?.data?.dailySongs || value?.recommend || []).map(mapSong).slice(0, 8));
            } else setDaily([]);
            if (playlistResult.status === 'fulfilled') {
                const value = playlistResult.value as any;
                const rows = value?.result || value?.playlists || [];
                setPlaylists(rows.slice(0, 8).map((item: any) => ({
                    id: Number(item.id),
                    name: item.name || '推荐歌单',
                    cover: toHttps(item.picUrl || item.coverImgUrl || item.coverUrl || ''),
                    playCount: Number(item.playCount || item.playcount || 0),
                    trackCount: Number(item.trackCount || 0),
                    creator: item.creator?.nickname,
                })));
            } else setPlaylists([]);
            if (chartResult.status === 'fulfilled') {
                const value = chartResult.value as any;
                const rows = value?.list || [];
                setCharts(rows.slice(0, 3).map((item: any) => ({
                    id: Number(item.id),
                    name: item.name || '排行榜',
                    cover: toHttps(item.coverImgUrl || ''),
                    updateFrequency: item.updateFrequency,
                })));
            } else setCharts([]);
            setLoading(false);
        };
        void load();
        return () => { active = false; };
    }, [cfg.cookie, cfg.quality, cfg.workerUrl, profileLoading]);

    useEffect(() => {
        if (profileLoading || !cfg.cookie || !profile?.userId) { setUserPlaylists([]); return; }
        let active = true;
        const load = async () => {
            try {
                const result = await musicApi.userPlaylist(cfg, profile.userId);
                if (!active) return;
                const rows = result?.playlist || [];
                setUserPlaylists(rows.slice(0, 12).map((item: any) => ({
                    id: Number(item.id),
                    name: item.name || '我的歌单',
                    cover: toHttps(item.coverImgUrl || ''),
                    trackCount: Number(item.trackCount || 0),
                    creator: item.creator?.nickname,
                })));
            } catch {
                if (active) setUserPlaylists([]);
            }
        };
        void load();
        return () => { active = false; };
    }, [cfg.cookie, cfg.quality, cfg.workerUrl, profile?.userId, profileLoading]);

    const playQueue = useCallback((songs: Song[]) => {
        if (!songs.length) { addToast('暂时没有可播放的歌曲', 'info'); return; }
        void playSong(songs[0], { replaceQueue: songs, startIdx: 0 }).then(() => onOpenPlayer());
    }, [addToast, onOpenPlayer, playSong]);

    const openPlaylist = useCallback(async (id: number) => {
        try {
            const result = await musicApi.playlistTrackAll(cfg, id, 50, 0);
            const songs = (result?.songs || result?.data || []).map(mapSong);
            if (!songs.length) { addToast('这个歌单暂时没有可播放的歌曲', 'info'); return; }
            void playSong(songs[0], { replaceQueue: songs, startIdx: 0 }).then(() => onOpenPlayer());
        } catch (error: any) {
            addToast(error?.message || '歌单读取失败', 'error');
        }
    }, [addToast, cfg, onOpenPlayer, playSong]);

    const renderTop = () => {
        if (tab === 'me') return (
            <header className="shrink-0 text-white" style={{ paddingTop: 'var(--chrome-top)', background: 'linear-gradient(180deg,#4d735a,#6f8f74)' }}>
                <div className="flex h-12 items-center justify-between px-4">
                    <button type="button" aria-label="音乐菜单" onClick={() => setShowMenu(true)} className="grid h-9 w-9 place-items-center rounded-full active:bg-white/10"><List size={25} weight="bold" /></button>
                    <button type="button" className="text-[13px] text-white/80" onClick={() => addToast('添加状态入口', 'info')}>＋ 添加状态</button>
                    <div className="flex items-center gap-1.5"><button type="button" aria-label="搜索音乐" onClick={onOpenSearch} className="grid h-9 w-9 place-items-center rounded-full active:bg-white/10"><MagnifyingGlass size={21} weight="bold" /></button><button type="button" aria-label="更多" onClick={() => setShowMenu(true)} className="grid h-9 w-9 place-items-center rounded-full active:bg-white/10"><DotsThree size={25} weight="bold" /></button></div>
                </div>
            </header>
        );
        if (tab === 'discover') return (
            <header className="shrink-0 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex h-12 items-center gap-2 px-4">
                    <button type="button" aria-label="音乐菜单" onClick={() => setShowMenu(true)} className="relative grid h-9 w-9 place-items-center rounded-full text-slate-800 active:bg-slate-100"><List size={25} weight="bold" /><span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#c20c0c]" /></button>
                    <div className="flex flex-1 items-center justify-center gap-7 text-[16px]">
                        {(['音乐', '播客', '听书'] as const).map(label => <button key={label} type="button" onClick={() => setDiscoverKind(label)} className={`relative py-2 ${discoverKind === label ? 'font-black text-slate-900' : 'text-slate-400'}`}>{label}{discoverKind === label && <span className="absolute bottom-0 left-1/2 h-0.5 w-5 -translate-x-1/2 rounded-full bg-[#c20c0c]" />}</button>)}
                    </div>
                    <button type="button" aria-label="搜索音乐" onClick={onOpenSearch} className="grid h-9 w-9 place-items-center rounded-full text-slate-600 active:bg-slate-100"><MagnifyingGlass size={23} /></button>
                </div>
            </header>
        );
        if (tab === 'notes') return (
            <header className="shrink-0 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex h-12 items-center gap-2 px-4">
                    <button type="button" aria-label="音乐菜单" onClick={() => setShowMenu(true)} className="relative grid h-9 w-9 place-items-center rounded-full text-slate-800 active:bg-slate-100"><List size={25} weight="bold" /><span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#c20c0c]" /></button>
                    <div className="flex flex-1 justify-center gap-8 text-[17px]">
                        {(['关注', '推荐'] as const).map(label => <button key={label} type="button" onClick={() => setNoteTab(label)} className={`relative py-2 ${noteTab === label ? 'font-black text-slate-900' : 'text-slate-400'}`}>{label}{noteTab === label && <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-[#c20c0c]" />}</button>)}
                    </div>
                    <button type="button" aria-label="发布笔记" onClick={() => addToast('音乐笔记创作入口', 'info')} className="grid h-8 w-8 place-items-center rounded-full bg-[#c20c0c] text-white"><Plus size={20} weight="bold" /></button>
                </div>
            </header>
        );
        if (tab === 'roam') return (
            <header className="shrink-0 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex h-12 items-center justify-between px-4"><button type="button" aria-label="音乐菜单" onClick={() => setShowMenu(true)} className="grid h-9 w-9 place-items-center rounded-full active:bg-slate-100"><List size={25} weight="bold" /></button><span className="text-[17px] font-black">漫游</span><button type="button" aria-label="搜索音乐" onClick={onOpenSearch} className="grid h-9 w-9 place-items-center rounded-full active:bg-slate-100"><MagnifyingGlass size={22} /></button></div>
            </header>
        );
        return (
            <header className="shrink-0 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex items-center gap-2.5 px-3 pt-2">
                    <button type="button" aria-label="音乐菜单" onClick={() => setShowMenu(true)} className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full active:bg-slate-100"><List size={26} weight="bold" /><span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#c20c0c]" /></button>
                    <button type="button" onClick={onOpenSearch} className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full bg-[#f2f2f2] px-3 text-left"><MagnifyingGlass size={17} color="#8a8a8a" weight="bold" /><span className="truncate text-[13px] text-slate-500">冬天又来 罗言</span></button>
                    <button type="button" aria-label="扫一扫" onClick={() => addToast('扫一扫入口', 'info')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full active:bg-slate-100"><Scan size={21} /></button>
                    <button type="button" aria-label="语音搜索" onClick={() => addToast('语音搜索入口', 'info')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full active:bg-slate-100"><Microphone size={21} /></button>
                </div>
            </header>
        );
    };

    const renderBanner = () => (
        <button type="button" onClick={() => addToast('2026 年度听歌报告', 'info')} className="relative mx-3 mt-4 h-44 w-[calc(100%-1.5rem)] overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#e9d6ec,#f4e2d0_48%,#d9ecd9)] text-left">
            <div className="absolute inset-0 opacity-50 [background:radial-gradient(circle_at_15%_30%,rgba(173,112,143,.35),transparent_30%),radial-gradient(circle_at_80%_20%,rgba(250,188,150,.5),transparent_28%),radial-gradient(circle_at_55%_90%,rgba(116,166,122,.35),transparent_35%)]" />
            <div className="relative flex h-full flex-col items-center justify-center px-4 text-center text-slate-800"><div className="text-[13px] font-bold tracking-[.15em]">网易云音乐 · 19th 创意工作室</div><div className="mt-2 text-[32px] font-black leading-none">2026</div><div className="text-[28px] font-black leading-tight">年度听歌报告</div><div className="mt-1 text-[15px] font-bold">来啦</div><span className="mt-2 rounded-full border border-white/70 bg-white/40 px-2 py-1 text-[10px] text-slate-500">因为你 · 还喜欢</span></div>
        </button>
    );

    const renderRecommend = () => (
        <div className="pb-4">
            <div className="flex items-start justify-between px-4 pt-3"><div><div className="text-[22px] font-black text-slate-900">{greeting()}</div><div className="mt-1 text-[11px] text-slate-400">今天也来听听喜欢的歌</div></div><button type="button" onClick={() => addToast('开启免费听歌模式', 'info')} className="rounded-full border border-[#f3c5c2] bg-[#fff7f6] px-2.5 py-1.5 text-[10px] text-[#c20c0c]">免费听歌模式</button></div>
            <div className="mt-3 flex gap-3 overflow-x-auto px-3 pb-1 no-scrollbar">
                <button type="button" onClick={() => playQueue(daily)} className="relative aspect-[3/4] w-[116px] shrink-0 overflow-hidden rounded-2xl bg-[#f5e4a4] p-2.5 text-left">
                    {daily[0]?.albumPic ? <CoverArt value={daily[0].albumPic} className="absolute inset-0 h-full w-full object-cover opacity-80" iconSize={24} /> : null}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/40" />
                    <div className="relative flex h-full flex-col justify-between"><div><div className="text-[18px] font-black text-white drop-shadow">每日推荐</div><div className="mt-1 text-[10px] text-white/80">今日限定好歌推荐</div></div><span className="self-start rounded bg-black/20 px-1.5 py-0.5 text-[9px] text-white">免费听</span></div>
                </button>
                <button type="button" onClick={() => playQueue([...(daily.slice(1)), ...daily.slice(0, 1)])} className="relative aspect-[3/4] w-[116px] shrink-0 overflow-hidden rounded-2xl bg-[#25282d] p-2.5 text-left text-white">
                    <div className="flex items-center gap-1.5 text-[15px] font-bold"><span className="grid h-5 w-5 place-items-center rounded-full bg-white/15 text-[11px]">♥</span>心动模式</div><div className="mt-2 text-[10px] text-white/50">红心歌曲和相似推荐</div><div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/40 to-transparent" />
                </button>
                <button type="button" onClick={() => setTab('discover')} className="relative aspect-[3/4] w-[116px] shrink-0 overflow-hidden rounded-2xl bg-[#d5c7b7] p-2.5 text-left">
                    {playlists[0]?.cover ? <CoverArt value={playlists[0].cover} className="absolute inset-0 h-full w-full object-cover" iconSize={24} /> : null}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/45" />
                    <span className="relative text-[16px] font-black text-white drop-shadow">歌单推荐</span>
                    <span className="absolute bottom-2.5 left-2.5 text-[10px] text-white/80">拆开一首新歌</span>
                </button>
            </div>
            {renderBanner()}
            <section className="mt-4" aria-label="推荐歌曲">
                <div className="flex items-end justify-between px-4"><h2 className="text-[18px] font-black text-slate-900">节奏布鲁斯 绝美微醺氛围</h2><button type="button" onClick={() => setTab('discover')} className="text-[10px] text-slate-400">更多 ›</button></div>
                <div className="mt-1 px-3">
                    {loading ? Array.from({ length: 4 }).map((_, index) => <div key={index} className="flex items-center gap-3 px-1 py-2"><div className="h-12 w-12 animate-pulse rounded-lg bg-slate-200" /><div className="flex-1 space-y-2"><div className="h-3 w-1/2 animate-pulse rounded bg-slate-200" /><div className="h-2 w-1/3 animate-pulse rounded bg-slate-100" /></div></div>) : daily.slice(0, 5).map((song, index) => <button key={song.id} type="button" onClick={() => { void playSong(song, { replaceQueue: daily, startIdx: index }).then(() => onOpenPlayer()); }} className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left active:bg-slate-100">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-slate-200"><CoverArt value={song.albumPic} className="h-full w-full object-cover" iconSize={20} /></div>
                        <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-bold text-slate-800">{song.name}</div><div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">{song.fee > 0 && <span className="rounded bg-[#fff0ef] px-1 text-[#c20c0c]">VIP</span>}<span className="truncate">{song.artists}</span></div></div>
                        <Play size={19} weight="fill" color="#c20c0c" />
                    </button>)}
                    {!loading && !daily.length && <div className="rounded-2xl bg-white px-4 py-10 text-center text-xs text-slate-400">登录网易云后显示每日推荐</div>}
                </div>
            </section>
            {profileLoading && <div role="status" className="px-4 py-2 text-[11px] text-slate-500">正在读取网易云账号…</div>}
        </div>
    );

    const renderDiscover = () => (
        <div className="pb-4">
            <div className="flex gap-2 overflow-x-auto px-4 py-2 no-scrollbar">
                {['放松', '圣诞', '助眠', '精选', '热歌'].map(label => <button key={label} type="button" onClick={() => setDiscoverCategory(label)} className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] ${discoverCategory === label ? 'bg-[#e8e8e8] font-bold text-slate-900' : 'text-slate-500'}`}>{label}</button>)}
                <button type="button" aria-label="更多分类" onClick={() => addToast('更多分类', 'info')} className="shrink-0 rounded-full px-2 py-1.5 text-slate-400">⌄</button>
            </div>
            {renderBanner()}
            <section aria-label="甄选歌单">
                <div className="flex items-end justify-between px-4 pt-4"><h2 className="text-[18px] font-black text-slate-900">甄选歌单</h2><span className="text-[10px] text-slate-400">{discoverCategory}</span></div>
                <div className="mt-2 flex gap-3 overflow-x-auto px-3 pb-1 no-scrollbar">
                    {playlists.map(item => <button key={item.id} type="button" onClick={() => void openPlaylist(item.id)} className="w-[124px] shrink-0 text-left active:scale-[.98]">
                        <div className="relative aspect-square overflow-hidden rounded-xl bg-slate-200"><CoverArt value={item.cover} className="h-full w-full object-cover" iconSize={22} /><span className="absolute right-1.5 top-1.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[9px] text-white"><span className="mr-1">▶</span>{formatPlayCount(item.playCount)}</span><Play size={24} weight="fill" color="#fff" className="absolute bottom-2 left-2 opacity-90" /></div>
                        <span className="mt-1.5 line-clamp-2 block text-[12px] leading-4 text-slate-700">{item.name}</span>
                    </button>)}
                </div>
            </section>
            <section aria-label="新歌新碟">
                <div className="flex items-end justify-between px-4 pt-4"><h2 className="text-[18px] font-black text-slate-900">新歌新碟</h2><span className="text-[10px] text-slate-400">每日更新</span></div>
                <div className="mt-1 px-3">
                    {loading ? Array.from({ length: 3 }).map((_, index) => <div key={index} className="flex items-center gap-3 px-1 py-2"><div className="h-14 w-14 animate-pulse rounded-lg bg-slate-200" /><div className="flex-1 space-y-2"><div className="h-3 w-1/2 animate-pulse rounded bg-slate-200" /><div className="h-2 w-1/3 animate-pulse rounded bg-slate-100" /></div></div>) : daily.slice(0, 4).map(song => <button key={song.id} type="button" onClick={() => playQueue([song])} className="flex w-full items-center gap-3 px-1 py-2 text-left active:bg-slate-100">
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-200"><CoverArt value={song.albumPic} className="h-full w-full object-cover" iconSize={20} /></div>
                        <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-bold text-slate-800">{song.name}</div><div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">{song.fee > 0 && <span className="rounded border border-[#f2c7c5] px-1 text-[#c20c0c]">Hi-Res</span>}<span className="truncate">{song.artists}</span></div></div>
                        <Play size={19} weight="fill" color="#c20c0c" />
                    </button>)}
                    {!loading && !daily.length && <div className="rounded-2xl bg-white px-4 py-10 text-center text-xs text-slate-400">登录后查看新歌新碟</div>}
                </div>
            </section>
            {profileLoading && <div role="status" className="px-4 py-2 text-[11px] text-slate-500">正在读取网易云账号…</div>}
        </div>
    );

    const renderRoam = () => {
        const song = current || daily[0];
        return <div className="flex flex-col items-center px-5 pb-4 pt-8">
            <div className="relative h-64 w-64 rounded-full bg-[radial-gradient(circle_at_35%_30%,#7d8c6e,#26352f_65%,#0d1412)] shadow-[0_18px_50px_rgba(35,55,40,.28)]">
                <div className="absolute inset-0 grid place-items-center"><div className="grid h-36 w-36 place-items-center rounded-full bg-white/10 text-center text-white"><div><div className="text-[12px] tracking-[.2em] text-white/55">ROAM</div><div className="mt-1 text-[18px] font-black">私人漫游</div></div></div></div>
            </div>
            <div className="mt-6 text-center"><div className="text-[20px] font-black text-slate-900">{song?.name || '让音乐带你去未知的地方'}</div><div className="mt-1 text-[12px] text-slate-400">{song?.artists || '根据你的口味随机播放'}</div></div>
            <button type="button" onClick={() => playQueue(daily)} className="mt-6 flex items-center gap-2 rounded-full bg-[#c20c0c] px-7 py-3 text-[13px] font-bold text-white active:scale-95"><Play size={17} weight="fill" />开始漫游</button>
            <div className="mt-8 w-full space-y-1.5">
                {daily.slice(0, 4).map(song => <button key={song.id} type="button" onClick={() => playQueue([song])} className="flex w-full items-center gap-3 rounded-xl p-2 text-left active:bg-white"><div className="h-10 w-10 overflow-hidden rounded-lg bg-slate-200"><CoverArt value={song.albumPic} className="h-full w-full object-cover" iconSize={18} /></div><div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold text-slate-700">{song.name}</div><div className="truncate text-[10px] text-slate-400">{song.artists}</div></div><Play size={17} weight="fill" color="#c20c0c" /></button>)}
            </div>
        </div>;
    };

    const renderNotes = () => {
        const cards = [
            ...playlists.map((item, index) => ({ id: `pl-${item.id}`, cover: item.cover, title: item.name, author: item.creator || '网易云音乐', likes: item.playCount || 0, height: index % 3 === 0 ? 'aspect-[4/5]' : index % 3 === 1 ? 'aspect-square' : 'aspect-[5/6]', playlistId: item.id })),
            ...daily.slice(0, 3).map((song, index) => ({ id: `song-${song.id}`, cover: song.albumPic, title: `如果我也听${song.name}`, author: song.artists, likes: 80 + index * 121, height: index === 0 ? 'aspect-[4/5]' : 'aspect-square', playlistId: undefined })),
        ].slice(0, 8);
        return <div className="columns-2 gap-2 px-2 pb-4">
            {cards.map(card => <button key={card.id} type="button" onClick={() => { if (card.playlistId) void openPlaylist(card.playlistId); else addToast('音乐笔记入口', 'info'); }} className="mb-2 block w-full break-inside-avoid rounded-xl bg-white p-2 text-left shadow-[0_1px_5px_rgba(15,23,42,0.04)] active:scale-[.99]">
                <div className={`w-full overflow-hidden rounded-lg bg-slate-200 ${card.height}`}><CoverArt value={card.cover} className="h-full w-full object-cover" iconSize={22} /></div>
                <div className="mt-2 line-clamp-3 text-[14px] font-bold leading-5 text-slate-800">{card.title}</div>
                <div className="mt-2 flex items-center gap-1.5"><span className="grid h-5 w-5 place-items-center rounded-full bg-[#f3d4d1] text-[10px] text-[#c20c0c]">♪</span><span className="min-w-0 flex-1 truncate text-[10px] text-slate-400">{card.author}</span><span className="text-[10px] text-slate-400">♡ {formatPlayCount(card.likes)}</span></div>
            </button>)}
            {!cards.length && <div className="col-span-2 rounded-2xl bg-white px-4 py-16 text-center text-xs text-slate-400">登录后查看音乐笔记</div>}
        </div>;
    };

    const renderMe = () => {
        const loggedIn = !!cfg.cookie && !!profile;
        const vipLabel = (profile?.vipType || 0) >= 10 ? 'VIP' : loggedIn ? '普通用户' : '登录';
        return <div className="min-h-full bg-[#f5f5f5] pb-4">
            <div className="px-4 pb-4" style={{ background: 'linear-gradient(180deg,#4d735a,#6f8f74)' }}>
                <div className="flex items-center gap-3 pt-2">
                    {profile?.avatarUrl ? <TokenImg value={profile.avatarUrl} alt="" className="h-16 w-16 rounded-full border-2 border-white/70 object-cover" /> : <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-white/70 bg-white/15 text-2xl font-black text-white">{Array.from(profile?.nickname || '我')[0]}</span>}
                    <div className="min-w-0 flex-1"><div className="truncate text-[20px] font-black text-white">{profile?.nickname || (profileLoading ? '读取中…' : '点击登录')}</div><div className="mt-1 text-[11px] text-white/65">{profile?.signature || (loggedIn ? '暂无签名' : '登录后查看你的歌单、头像和听歌记录')}</div></div>
                    <button type="button" onClick={() => { if (!loggedIn) onOpenProfile(); }} className="rounded-full bg-white/15 px-2 py-1 text-[10px] font-bold text-white">{vipLabel}</button>
                </div>
                <div className="mt-4 flex items-center gap-5 text-[11px] text-white/80"><span>{profile?.follows || 0} 关注</span><span>{profile?.followeds || 0} 粉丝</span><span>Lv.{profile?.userId ? Math.min(10, (profile.userId % 7) + 3) : 1}</span><span>本地 {localAlbumSongs.length} 首</span></div>
                <div className="mt-4 flex gap-2 overflow-x-auto no-scrollbar">
                    {([['最近', onOpenProfile], ['本地', onOpenLocal], ['会员', () => addToast('会员中心', 'info')], ['装扮', () => addToast('装扮中心', 'info')], ['更多', onOpenProfile]] as Array<[string, () => void]>).map(([label, action]) => <button key={label} type="button" onClick={action} className="shrink-0 rounded-xl bg-white/10 px-3 py-2 text-[11px] text-white/85 active:bg-white/15">{label}</button>)}
                </div>
            </div>
            <div className="-mt-3 rounded-t-3xl bg-white px-4 pb-4 pt-3">
                <div className="flex items-center gap-6 border-b border-slate-100 text-[16px]">
                    {(['音乐', '播客', '笔记'] as const).map(label => <button key={label} type="button" onClick={() => setMineTab(label)} className={`relative pb-2 ${mineTab === label ? 'font-black text-slate-900' : 'text-slate-400'}`}>{label}{mineTab === label && <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-[#c20c0c]" />}</button>)}
                </div>
                {mineTab === '音乐' && <>
                    {!loggedIn && <button type="button" onClick={onOpenProfile} className="mt-3 w-full rounded-2xl bg-[#c20c0c] px-4 py-3 text-[13px] font-bold text-white">登录网易云</button>}
                    {loggedIn && <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[#fff5f4] p-3"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#f3d4d1] text-2xl text-[#c20c0c]">♥</span><div className="min-w-0 flex-1"><div className="text-[14px] font-bold text-slate-800">我喜欢的音乐</div><div className="mt-0.5 text-[10px] text-slate-400">{liked ? '当前歌曲已红心' : '红心歌曲与相似推荐'}</div></div><button type="button" onClick={() => addToast('心动模式', 'info')} className="rounded-full border border-[#ebc7c4] px-2 py-1 text-[10px] text-[#c20c0c]">心动模式</button></div>}
                    <button type="button" onClick={onOpenLocal} className="mt-2 flex w-full items-center gap-3 rounded-2xl bg-[#fff8ec] p-3 text-left"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#ffd56b] text-2xl text-white">♫</span><span className="min-w-0 flex-1"><span className="block text-[14px] font-bold text-slate-800">本地音乐</span><span className="mt-0.5 block text-[10px] text-slate-400">已导入 {localAlbumSongs.length} 首</span></span><span className="text-slate-300">›</span></button>
                    {loggedIn && <div className="mt-3 space-y-1">{userPlaylists.slice(1, 10).map(playlist => <button key={playlist.id} type="button" onClick={() => void openPlaylist(playlist.id)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left active:bg-slate-50"><div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-slate-200"><CoverArt value={playlist.cover} className="h-full w-full object-cover" iconSize={18} /></div><div className="min-w-0 flex-1"><div className="truncate text-[14px] font-semibold text-slate-700">{playlist.name}</div><div className="mt-0.5 text-[10px] text-slate-400">{playlist.trackCount} 首</div></div><span className="text-slate-300">›</span></button>)}</div>}
                </>}
                {mineTab === '播客' && <div className="py-12 text-center text-xs text-slate-400">播客内容暂时为空</div>}
                {mineTab === '笔记' && <div className="py-12 text-center text-xs text-slate-400">音乐笔记暂时为空</div>}
            </div>
        </div>;
    };

    return (
        <div className="relative flex h-full flex-col overflow-hidden bg-[#f7f7f7] text-[#1f1f1f]" data-netease-main>
            {renderTop()}
            <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
                {tab === 'recommend' && renderRecommend()}
                {tab === 'discover' && renderDiscover()}
                {tab === 'roam' && renderRoam()}
                {tab === 'notes' && renderNotes()}
                {tab === 'me' && renderMe()}
            </div>
            {current && <div className="flex shrink-0 items-center gap-2.5 border-t border-slate-100 bg-white px-3 py-2">
                <button type="button" onClick={onOpenPlayer} className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-black"><CoverArt value={current.albumPic} className="h-full w-full object-cover" iconSize={16} /></button>
                <button type="button" onClick={onOpenPlayer} className="min-w-0 flex-1 text-left"><div className="truncate text-[13px] text-slate-700">{current.name}</div><div className="truncate text-[10px] text-slate-400">{current.artists}</div></button>
                <button type="button" aria-label={playing ? '暂停' : '播放'} onClick={togglePlay} className="grid h-9 w-9 place-items-center rounded-full text-slate-600">{playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}</button>
                <button type="button" aria-label="播放队列" onClick={onOpenPlayer} className="grid h-9 w-9 place-items-center rounded-full text-slate-400"><ListBullets size={21} /></button>
            </div>}
            <nav className="grid shrink-0 grid-cols-5 border-t border-slate-100 bg-white pt-1" style={{ paddingBottom: 'var(--safe-bottom)' }} aria-label="网易云导航">
                {([
                    ['recommend', '推荐', <MusicNote key="r" size={22} weight={tab === 'recommend' ? 'fill' : 'regular'} />],
                    ['discover', '发现', <Compass key="d" size={22} weight={tab === 'discover' ? 'fill' : 'regular'} />],
                    ['roam', '漫游', <Radio key="m" size={22} weight={tab === 'roam' ? 'fill' : 'regular'} />],
                    ['notes', '笔记', <ChatCircleDots key="n" size={22} weight={tab === 'notes' ? 'fill' : 'regular'} />],
                    ['me', '我的', <UserIcon key="u" size={22} weight={tab === 'me' ? 'fill' : 'regular'} />],
                ] as const).map(([id, label, icon]) => <button key={id} type="button" aria-label={label} onClick={() => setTab(id)} className={`flex flex-col items-center gap-0.5 py-1 text-[10px] ${tab === id ? 'font-bold text-[#c20c0c]' : 'text-slate-400'}`}>{icon}<span>{label}</span></button>)}
            </nav>
            <Modal isOpen={showMenu} title="网易云音乐" onClose={() => setShowMenu(false)}>
                <div className="space-y-2">
                    <button type="button" onClick={() => { setShowMenu(false); onOpenSearch(); }} className="w-full rounded-2xl bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-700">搜索音乐</button>
                    <button type="button" onClick={() => { setShowMenu(false); onOpenSettings(); }} className="w-full rounded-2xl bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-700">音乐设置</button>
                    <button type="button" onClick={() => { setShowMenu(false); onOpenLocal(); }} className="w-full rounded-2xl bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-700">本地音乐</button>
                    <button type="button" onClick={() => { setShowMenu(false); onOpenProfile(); }} className="w-full rounded-2xl bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-700">完整资料与角色音乐角落</button>
                    <button type="button" onClick={() => { setShowMenu(false); closeApp(); }} className="w-full rounded-2xl bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-700">返回桌面</button>
                  </div>
            </Modal>
        </div>
    );
};

export default NeteaseHome;
