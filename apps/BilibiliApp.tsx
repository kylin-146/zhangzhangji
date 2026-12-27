import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BackButton from '../components/os/BackButton';
import Modal from '../components/os/Modal';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { AppID, type CharacterProfile } from '../types';
import { emptyBilibiliSocialState, readBilibiliSocialState, recordBilibiliVisit, saveBilibiliSocialState, sendBilibiliMessage, toggleBilibiliFan, toggleBilibiliWatchLater, type BilibiliSocialState } from '../utils/bilibiliSocial';
import { putImageBlob, useBlobRefUrl } from '../utils/blobRef';
import { processImageToBlob } from '../utils/file';
import {
    BilibiliVideoCard, BilibiliVideoRow, BilibiliLiveCard, BilibiliPlayer, BilibiliLiveStage,
    BilibiliGiftSheet, formatBilibiliCount, formatBilibiliDate,
} from './BilibiliParts';
import { scenePortrait } from './a02/CharacterScene';
import {
    bilibiliPlaceholderCover, creatorSettingFor, defaultBilibiliState, pickDueCreatorAction,
    readBilibiliState, saveBilibiliState, type BilibiliLive, type BilibiliState, type BilibiliVideo,
} from '../utils/bilibili';
import {
    generateAiBilibiliLiveDraft, generateAiBilibiliVideoDraft, generateBilibiliCover,
} from '../utils/bilibiliAi';
import { recordBilibiliLiveMemory, recordBilibiliVideoMemory } from '../utils/bilibiliMemory';
import {
    Bell, Broadcast, CaretRight, ChatCircleDots, ClockCounterClockwise, FileVideo, GameController, Gift, Heart, House, MagnifyingGlass,
    Pause, Play, Plus, Presentation, ShareNetwork, ShoppingBag, SpinnerGap, Star, UploadSimple, UserCircle,
    Users, VideoCamera, Wallet, WarningCircle, X,
} from '@phosphor-icons/react';

type Page = 'video' | 'live' | 'publish' | 'search' | 'ai' | 'golive' | 'following' | 'fans' | 'favorites' | 'history' | 'messages' | 'inbox' | 'offline' | 'watchLater' | null;
type Tab = 'home' | 'dynamic' | 'shop' | 'me';
type Feed = 'recommend' | 'hot' | 'live' | 'channel';
type PublishKind = 'video' | 'slides';
type AiAction = 'video' | 'live';

const BILIBILI_SHOP_CATEGORIES = ['全部', '手办雕像', '盲盒', '漫展演出', '惊喜赏'] as const;
const BILIBILI_SHOP_ITEMS = [
    { id: 'figure-2233', title: '2233娘 春日手办', category: '手办雕像', price: 129, detail: '春日野餐系列 · 限定底座', cover: 'from-[#ffd8e6] to-[#ffb6cd]', emoji: '🎀' },
    { id: 'figure-tv', title: '小电视桌面摆件', category: '手办雕像', price: 69, detail: 'Q版搪胶摆件 · 约 11cm', cover: 'from-[#d9efff] to-[#a8d8ff]', emoji: '📺' },
    { id: 'blind-box', title: '会员购限定盲盒', category: '盲盒', price: 59, detail: '随机隐藏款 · 整盒 6 只', cover: 'from-[#ffe6bd] to-[#ffd086]', emoji: '🎁' },
    { id: 'plush', title: '小电视毛绒挂件', category: '盲盒', price: 39, detail: '软萌挂件 · 可挂书包', cover: 'from-[#ffe3f0] to-[#ffc3de]', emoji: '🧸' },
    { id: 'bml-ticket', title: 'BML 2026 漫展门票', category: '漫展演出', price: 188, detail: '上海站 · 电子票入场', cover: 'from-[#d9f5e7] to-[#a9e4c6]', emoji: '🎫' },
    { id: 'lucky-badge', title: '惊喜赏 限定徽章', category: '惊喜赏', price: 29, detail: '随机角色徽章 · 共 12 款', cover: 'from-[#e7dcff] to-[#c4adff]', emoji: '✨' },
] as const;

function CreatorAvatar({ character, size = 'h-12 w-12' }: { character: CharacterProfile; size?: string }) {
    const portrait = useBlobRefUrl(scenePortrait(character) || character.avatar);
    return portrait ? <img src={portrait} alt="" className={`${size} shrink-0 rounded-full object-cover`} onError={event => { event.currentTarget.style.display = 'none'; }} /> : <span className={`${size} grid shrink-0 place-items-center rounded-full bg-pink-100 font-semibold text-[#FB7299]`}>{character.name.slice(0, 1)}</span>;
}

function HostLiveCard({ live, host, onOpen }: { live: BilibiliLive; host?: CharacterProfile; onOpen: (live: BilibiliLive) => void }) {
    const portrait = useBlobRefUrl(host ? scenePortrait(host) || host.avatar : undefined);
    return <BilibiliLiveCard live={live} hostPortrait={portrait} onOpen={onOpen} />;
}

function LiveRoomView({ live, host, isLive, onEnd, onDanmaku, onGift }: {
    live: BilibiliLive;
    host?: CharacterProfile;
    isLive: boolean;
    onEnd: () => void;
    onDanmaku: (text: string) => void;
    onGift: () => void;
}) {
    const [segment, setSegment] = useState(0);
    const [playing, setPlaying] = useState(isLive);
    const [draft, setDraft] = useState('');
    useEffect(() => { setSegment(0); setPlaying(isLive); }, [live.id, isLive]);
    useEffect(() => {
        if (!playing || !isLive || live.script.length === 0) return;
        const timer = window.setTimeout(() => {
            if (segment + 1 >= live.script.length) { setPlaying(false); return; }
            setSegment(value => value + 1);
        }, 4600);
        return () => window.clearTimeout(timer);
    }, [playing, segment, isLive, live.script.length]);
    const line = live.script[Math.min(segment, Math.max(0, live.script.length - 1))];
    const progress = live.script.length ? Math.round(((segment + 1) / live.script.length) * 100) : 0;
    function submit(event: React.FormEvent) {
        event.preventDefault();
        const text = draft.trim().slice(0, 80);
        if (!text) return;
        onDanmaku(text);
        setDraft('');
    }
    return <div className="pb-8">
        <div className="relative mx-4 mt-4 h-[380px] overflow-hidden rounded-[26px] bg-black">
            <BilibiliLiveStage host={host} speaking={playing && isLive} />
            <div className="absolute left-3 top-3 flex items-center gap-2">
                <span className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-white ${isLive ? 'bg-[#FB7299]' : 'bg-slate-600'}`}><span className="h-1.5 w-1.5 rounded-full bg-white" />{isLive ? 'LIVE' : '已结束'}</span>
                <span className="flex items-center gap-1 rounded-lg bg-black/45 px-2 py-1 text-[11px] text-white"><Users size={12} />{formatBilibiliCount(live.viewers)}</span>
            </div>
            {isLive && <button type="button" onClick={onEnd} className="absolute right-3 top-3 rounded-lg bg-black/45 px-2.5 py-1 text-[11px] text-white">结束直播</button>}
            <div className="pointer-events-none absolute left-3 right-16 top-12 grid max-h-28 gap-1 overflow-hidden">{live.danmaku.slice(-6).map((text, index) => <span key={`${index}-${text}`} className="max-w-full justify-self-start truncate rounded-full bg-black/45 px-2.5 py-1 text-[11px] text-white/90">{text}</span>)}</div>
            <div className="absolute inset-x-3 bottom-12 rounded-2xl bg-black/55 px-3 py-2 text-center text-sm leading-6 text-white backdrop-blur-sm">{line || '主播正在准备中…'}</div>
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 text-white">
                <button type="button" aria-label={playing ? '暂停直播' : '继续播放'} onClick={() => setPlaying(value => !value)} disabled={!isLive} className="grid h-8 w-8 place-items-center rounded-full bg-white/20 disabled:opacity-40">{playing ? <Pause weight="fill" /> : <Play weight="fill" />}</button>
                <div className="h-1 flex-1 overflow-hidden rounded bg-white/25"><div className="h-full rounded bg-[#FB7299] transition-all" style={{ width: `${progress}%` }} /></div>
                <span className="text-[10px] text-white/70">{Math.min(segment + 1, Math.max(1, live.script.length))}/{Math.max(1, live.script.length)}</span>
            </div>
        </div>
        <div className="mx-4 mt-4">
            <h1 className="text-lg font-semibold text-slate-900">{live.title}</h1>
            <div className="mt-2 flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-pink-50 text-xs font-bold text-[#FB7299]">{live.hostName.slice(0, 1)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{live.hostName}</span><span className="text-[11px] text-slate-400">UP 主 · {live.origin === 'ai' ? 'AI 主动开播' : '本机开播'}</span></span><button type="button" onClick={onGift} disabled={!host} className="flex items-center gap-1 rounded-full bg-pink-50 px-3 py-2 text-xs font-semibold text-[#FB7299] disabled:opacity-40"><Gift size={16} />打赏</button></div>
            {live.description && <p className="mt-3 rounded-2xl bg-white p-3 text-sm leading-6 text-slate-500">{live.description}</p>}
        </div>
        <form onSubmit={submit} className="mx-4 mt-3 flex items-center gap-2 rounded-2xl bg-white p-2 shadow-sm">
            <input value={draft} onChange={event => setDraft(event.target.value)} maxLength={80} disabled={!isLive} placeholder={isLive ? '发个弹幕…' : '直播已结束'} className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-slate-400" />
            <button type="submit" disabled={!isLive || !draft.trim()} className="rounded-xl bg-[#FB7299] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">发送</button>
        </form>
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-2xl bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800"><Broadcast size={16} className="mt-0.5 shrink-0" />直播是本机的角色舞台与台词演绎，不是真实视频推流；打赏会进入角色的虚拟钱包。</div>
    </div>;
}

export default function BilibiliApp() {
    const { closeApp, addToast, characters, userProfile, apiConfig, openApp, setActiveCharacterId } = useOS();
    const [state, setState] = useState<BilibiliState>(() => defaultBilibiliState());
    const stateRef = useRef(state);
    const [social, setSocial] = useState<BilibiliSocialState>(emptyBilibiliSocialState);
    const socialRef = useRef(social);
    const [socialLoaded, setSocialLoaded] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const [tab, setTab] = useState<Tab>('home');
    const [feed, setFeed] = useState<Feed>('recommend');
    const [channel, setChannel] = useState('');
    const [page, setPage] = useState<Page>(null);
    const [selectedVideoId, setSelectedVideoId] = useState('');
    const [selectedLiveId, setSelectedLiveId] = useState('');
    const [giftTarget, setGiftTarget] = useState<{ authorId: string; authorName: string } | null>(null);
    const [commentDraft, setCommentDraft] = useState('');
    const [messageTarget, setMessageTarget] = useState<{ id: string; name: string } | null>(null);
    const [messageDraft, setMessageDraft] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [publishKind, setPublishKind] = useState<PublishKind>('video');
    const [publishTitle, setPublishTitle] = useState('');
    const [publishDescription, setPublishDescription] = useState('');
    const [publishTags, setPublishTags] = useState('');
    const [publishSlides, setPublishSlides] = useState('');
    const [publishVideoFile, setPublishVideoFile] = useState<File | null>(null);
    const [publishCoverFile, setPublishCoverFile] = useState<File | null>(null);
    const [publishVideoPreview, setPublishVideoPreview] = useState('');
    const [publishCoverPreview, setPublishCoverPreview] = useState('');
    const [publishBusy, setPublishBusy] = useState(false);
    const [publishError, setPublishError] = useState('');
    const [liveHostId, setLiveHostId] = useState('');
    const [liveTitle, setLiveTitle] = useState('');
    const [liveScript, setLiveScript] = useState('');
    const [liveError, setLiveError] = useState('');
    const [liveBusy, setLiveBusy] = useState(false);
    const [shopCategory, setShopCategory] = useState<(typeof BILIBILI_SHOP_CATEGORIES)[number]>('全部');
    const [shopQuery, setShopQuery] = useState('');
    const [shopCart, setShopCart] = useState<Record<string, number>>({});
    const [shopCartOpen, setShopCartOpen] = useState(false);
    const [shopOrders, setShopOrders] = useState<Array<{ id: string; items: Array<{ title: string; price: number; count: number }>; total: number; createdAt: number }>>([]);
    const [reportOpen, setReportOpen] = useState(false);
    const [aiCharId, setAiCharId] = useState('');
    const [aiBusy, setAiBusy] = useState(false);
    const [aiStatus, setAiStatus] = useState('');
    const [aiError, setAiError] = useState('');
    const aiBusyRef = useRef(false);
    const autoTriedRef = useRef(false);

    const userName = userProfile.name || '我';
    const viewerId = 'player';
    const selectedVideo = state.videos.find(video => video.id === selectedVideoId);
    const selectedLive = state.lives.find(live => live.id === selectedLiveId);
    const liveIsLive = !!selectedLive && selectedLive.status === 'live' && selectedLive.endsAt > Date.now();
    const liveHost = selectedLive ? characters.find(character => character.id === selectedLive.hostId) : undefined;
    const aiCharacter = characters.find(character => character.id === aiCharId) || characters[0];

    useEffect(() => { stateRef.current = state; }, [state]);
    const commitSocial = useCallback(async (updater: (previous: BilibiliSocialState) => BilibiliSocialState) => {
        const next = updater(socialRef.current);
        socialRef.current = next;
        setSocial(next);
        try { await saveBilibiliSocialState(next); }
        catch { addToast('社交状态保存失败', 'error'); }
    }, [addToast]);

    const commit = useCallback(async (updater: (previous: BilibiliState) => BilibiliState) => {
        const next = updater(stateRef.current);
        stateRef.current = next;
        setState(next);
        await saveBilibiliState(next);
    }, []);

    useEffect(() => {
        let alive = true;
        readBilibiliState().then(next => {
            if (!alive) return;
            stateRef.current = next;
            setState(next);
            setLoaded(true);
        }).catch(() => {
            if (alive) { setLoaded(true); addToast('哔哩哔哩内容读取失败', 'error'); }
        });
        return () => { alive = false; };
    }, [addToast]);

    useEffect(() => {
        let alive = true;
        readBilibiliSocialState().then(next => {
            if (alive) { socialRef.current = next; setSocial(next); setSocialLoaded(true); }
        }).catch(() => { if (alive) { setSocialLoaded(true); addToast('关注和历史记录读取失败', 'error'); } });
        return () => { alive = false; };
    }, [addToast]);

    useEffect(() => {
        if (!aiCharId && characters[0]) setAiCharId(characters[0].id);
    }, [aiCharId, characters]);

    useEffect(() => {
        if (!publishVideoFile) { setPublishVideoPreview(''); return; }
        const url = URL.createObjectURL(publishVideoFile);
        setPublishVideoPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [publishVideoFile]);

    useEffect(() => {
        if (!publishCoverFile) { setPublishCoverPreview(''); return; }
        const url = URL.createObjectURL(publishCoverFile);
        setPublishCoverPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [publishCoverFile]);

    const sortedVideos = useMemo(() => [...state.videos].sort((a, b) => b.createdAt - a.createdAt), [state.videos]);
    const hotVideos = useMemo(() => [...state.videos].sort((a, b) => (b.likes + b.favorites * 2 + b.views / 25) - (a.likes + a.favorites * 2 + a.views / 25)), [state.videos]);
    const liveNow = useMemo(() => state.lives.filter(live => live.status === 'live' && live.endsAt > Date.now()).sort((a, b) => b.createdAt - a.createdAt), [state.lives]);

    useLocalBackHandler(() => {
        if (giftTarget) { setGiftTarget(null); return true; }
        if (page) { setPage(null); return true; }
        if (tab !== 'home') { setTab('home'); return true; }
        closeApp();
        return true;
    }, 50, true);

    function openVideo(id: string) {
        void commitSocial(previous => recordBilibiliVisit(previous, id));
        setSelectedVideoId(id);
        setCommentDraft('');
        setPage('video');
        void commit(previous => ({ ...previous, videos: previous.videos.map(video => video.id === id ? { ...video, views: video.views + 1 } : video) }));
    }

    function openLive(id: string) {
        setSelectedLiveId(id);
        setPage('live');
    }

    function toggleLike(id: string) {
        void commit(previous => ({ ...previous, videos: previous.videos.map(video => {
            if (video.id !== id) return video;
            const liked = video.likedBy.includes(viewerId);
            const likedBy = liked ? video.likedBy.filter(item => item !== viewerId) : [...video.likedBy, viewerId];
            return { ...video, likedBy, likes: likedBy.length };
        }) }));
    }

    function toggleFavorite(id: string) {
        void commit(previous => ({ ...previous, videos: previous.videos.map(video => {
            if (video.id !== id) return video;
            const favorited = video.favoritedBy.includes(viewerId);
            const favoritedBy = favorited ? video.favoritedBy.filter(item => item !== viewerId) : [...video.favoritedBy, viewerId];
            return { ...video, favoritedBy, favorites: favoritedBy.length };
        }) }));
        addToast(stateRef.current.videos.find(video => video.id === id)?.favoritedBy.includes(viewerId) ? '已取消收藏' : '已收藏', 'success');
    }

    function toggleFollow(authorId: string, authorName: string) {
        const following = stateRef.current.following.includes(authorId);
        void commit(previous => ({ ...previous, following: following ? previous.following.filter(id => id !== authorId) : [...previous.following, authorId] }));
        addToast(following ? `已取消关注 ${authorName}` : `已关注 ${authorName}`, 'success');
    }

    function openMessage(authorId: string, authorName: string) {
        if (authorId === viewerId) return;
        const character = characters.find(item => item.id === authorId);
        if (character) {
            // Existing role chats are the two-way inbox for characters; keep the Bilibili inbox in sync.
            setMessageTarget({ id: authorId, name: authorName });
            setMessageDraft('');
            setActiveCharacterId(authorId);
            openApp(AppID.Chat);
            return;
        }
        setMessageTarget({ id: authorId, name: authorName });
        setMessageDraft('');
        setPage('messages');
    }

    function openInboxThread(authorId: string, authorName: string) {
        const character = characters.find(item => item.id === authorId);
        if (character) {
            // Characters have the full existing chat thread with generated replies.
            setActiveCharacterId(authorId);
            openApp(AppID.Chat);
            return;
        }
        openMessage(authorId, authorName);
    }

    function toggleFan(character: CharacterProfile) {
        const wasFan = socialRef.current.fans.includes(character.id);
        void commitSocial(previous => toggleBilibiliFan(previous, character.id));
        addToast(wasFan ? `已移除 ${character.name}` : `${character.name} 已加入粉丝列表`, 'success');
    }

    function addComment(videoId: string) {
        const text = commentDraft.trim().slice(0, 300);
        if (!text) return;
        const comment = { id: crypto.randomUUID(), authorId: viewerId, authorName: userName, text, createdAt: Date.now() };
        void commit(previous => ({ ...previous, videos: previous.videos.map(video => video.id === videoId ? { ...video, comments: [...video.comments, comment] } : video) }));
        setCommentDraft('');
    }

    async function shareVideo(video: BilibiliVideo) {
        const link = `bilibili://video/${video.id}`;
        try { await navigator.clipboard.writeText(`${link}\n${video.title}`); addToast('视频链接已复制', 'success'); }
        catch { addToast('复制失败，请重试', 'error'); }
    }

    function sendDanmaku(liveId: string, text: string) {
        void commit(previous => ({ ...previous, lives: previous.lives.map(live => live.id === liveId ? { ...live, danmaku: [...live.danmaku, text].slice(-80) } : live) }));
    }

    function endLive(liveId: string) {
        void commit(previous => ({ ...previous, lives: previous.lives.map(live => live.id === liveId ? { ...live, status: 'ended', endsAt: Date.now() } : live) }));
        addToast('直播已结束', 'success');
    }

    function openGift(authorId: string, authorName: string) {
        if (authorId === 'player' || !characters.some(character => character.id === authorId)) {
            addToast('这个作品没有可打赏的角色', 'info');
            return;
        }
        setGiftTarget({ authorId, authorName });
    }

    function openPublish() {
        setPublishKind('video'); setPublishTitle(''); setPublishDescription(''); setPublishTags(''); setPublishSlides('');
        setPublishVideoFile(null); setPublishCoverFile(null); setPublishError('');
        setPage('publish');
    }

    function openGoLive() {
        setLiveHostId(characters[0]?.id || ''); setLiveTitle(''); setLiveScript(''); setLiveError('');
        setPage('golive');
    }

    function openAiSettings() {
        if (!aiCharId && characters[0]) setAiCharId(characters[0].id);
        setAiError('');
        setPage('ai');
    }

    async function submitPublish() {
        if (publishBusy) return;
        setPublishError('');
        const title = publishTitle.trim().slice(0, 80);
        if (!title) { setPublishError('请填写视频标题'); return; }
        if (publishKind === 'video' && !publishVideoFile) { setPublishError('请选择要发布的视频文件'); return; }
        if (publishKind === 'video' && publishVideoFile && !/^video\/(mp4|webm)$/i.test(publishVideoFile.type) && !/\.(mp4|webm)$/i.test(publishVideoFile.name)) { setPublishError('目前只支持 MP4 或 WebM 视频'); return; }
        if (publishKind === 'video' && publishVideoFile && publishVideoFile.size > 50 * 1024 * 1024) { setPublishError('视频不能超过 50 MB'); return; }
        const lines = publishSlides.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 40);
        if (publishKind === 'slides' && lines.length === 0) { setPublishError('请至少填写一行字幕'); return; }
        setPublishBusy(true);
        try {
            let video: string | undefined;
            if (publishKind === 'video' && publishVideoFile) video = await putImageBlob(publishVideoFile);
            let cover: string;
            if (publishCoverFile) {
                const processed = await processImageToBlob(publishCoverFile, { maxWidth: 1600, quality: 0.85 });
                cover = await putImageBlob(processed);
            } else {
                cover = bilibiliPlaceholderCover(title);
            }
            const tags = publishTags.split(/[,，\s#]+/u).map(tag => tag.trim()).filter(Boolean).slice(0, 10);
            const post: BilibiliVideo = {
                id: crypto.randomUUID(), authorId: viewerId, authorName: userName, title,
                description: publishDescription.trim().slice(0, 500), tags, cover,
                kind: publishKind, video, slides: publishKind === 'slides' ? lines : undefined,
                createdAt: Date.now(), likes: 0, favorites: 0, views: 0, likedBy: [], favoritedBy: [], comments: [], origin: 'user',
            };
            await commit(previous => ({ ...previous, videos: [post, ...previous.videos] }));
            setPublishTitle(''); setPublishDescription(''); setPublishTags(''); setPublishSlides(''); setPublishVideoFile(null); setPublishCoverFile(null);
            setSelectedVideoId(post.id); setPage('video');
            addToast('投稿成功', 'success');
        } catch (cause) {
            setPublishError(cause instanceof Error ? cause.message : '发布失败，请稍后重试');
        } finally { setPublishBusy(false); }
    }

    async function submitGoLive() {
        if (liveBusy) return;
        setLiveError('');
        const host = characters.find(character => character.id === liveHostId) || characters[0];
        if (!host) { setLiveError('还没有可选的角色，请先创建角色'); return; }
        if ((host.medical?.conditions || []).some(condition => condition.hospitalized)) { setLiveError(`${host.name} 正在住院，暂时不能开播`); return; }
        setLiveBusy(true);
        try {
            let lines = liveScript.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 20);
            let title = liveTitle.trim().slice(0, 60);
            let description = '';
            if (lines.length === 0) {
                const draft = await generateAiBilibiliLiveDraft(host, userProfile, apiConfig);
                lines = draft.script; description = draft.description;
                if (!title) title = draft.title;
            }
            if (!title) title = `${host.name}的直播`;
            const live: BilibiliLive = {
                id: crypto.randomUUID(), hostId: host.id, hostName: host.name, title, description,
                script: lines, createdAt: Date.now(), endsAt: Date.now() + 60 * 60 * 1000, status: 'live',
                viewers: 20 + Math.floor(Math.random() * 90), danmaku: [], origin: 'user',
            };
            await commit(previous => ({ ...previous, lives: [live, ...previous.lives] }));
            try { await recordBilibiliLiveMemory(live); } catch { /* 直播本机保存成功即可，角色记忆可稍后补齐 */ }
            setSelectedLiveId(live.id); setPage('live');
            setLiveTitle(''); setLiveScript('');
            addToast('直播已开始', 'success');
        } catch (cause) {
            setLiveError(cause instanceof Error ? cause.message : '开播失败，请重试');
        } finally { setLiveBusy(false); }
    }

    async function runAiFor(character: CharacterProfile, action: AiAction, mode: 'manual' | 'auto') {
        if (aiBusyRef.current) return;
        if ((character.medical?.conditions || []).some(condition => condition.hospitalized)) {
            if (mode === 'manual') addToast(`${character.name} 正在住院，暂时不能主动发视频或开直播`, 'info');
            return;
        }
        aiBusyRef.current = true; setAiBusy(true); setAiError('');
        setAiStatus(action === 'video' ? `${character.name} 正在准备视频…` : `${character.name} 正在准备直播…`);
        try {
            if (action === 'video') {
                const draft = await generateAiBilibiliVideoDraft(character, userProfile, apiConfig);
                const cover = await generateBilibiliCover(character, draft.coverPrompt, character.avatar);
                const post: BilibiliVideo = {
                    id: crypto.randomUUID(), authorId: character.id, authorName: character.name, title: draft.title,
                    description: draft.description, tags: draft.tags, cover, kind: 'slides', slides: draft.slides,
                    createdAt: Date.now(), likes: 0, favorites: 0, views: 0, likedBy: [], favoritedBy: [], comments: [], origin: 'ai',
                };
                await commit(previous => ({
                    ...previous, videos: [post, ...previous.videos],
                    creators: { ...previous.creators, [character.id]: { ...creatorSettingFor(previous, character.id), lastVideoAt: Date.now() } },
                }));
                try { await recordBilibiliVideoMemory(post); } catch { /* 记忆写入失败不撤回已发布的视频 */ }
                addToast(`${character.name} 发布了新视频`, 'success');
                if (mode === 'manual') { setSelectedVideoId(post.id); setPage('video'); }
            } else {
                const draft = await generateAiBilibiliLiveDraft(character, userProfile, apiConfig);
                const live: BilibiliLive = {
                    id: crypto.randomUUID(), hostId: character.id, hostName: character.name, title: draft.title,
                    description: draft.description, script: draft.script, createdAt: Date.now(),
                    endsAt: Date.now() + 30 * 60 * 1000, status: 'live',
                    viewers: 20 + Math.floor(Math.random() * 90), danmaku: [], origin: 'ai',
                };
                await commit(previous => ({
                    ...previous, lives: [live, ...previous.lives],
                    creators: { ...previous.creators, [character.id]: { ...creatorSettingFor(previous, character.id), lastLiveAt: Date.now() } },
                }));
                try { await recordBilibiliLiveMemory(live); } catch { /* 记忆写入失败不撤回已开始的直播 */ }
                addToast(`${character.name} 开播了`, 'success');
                if (mode === 'manual') { setSelectedLiveId(live.id); setPage('live'); }
            }
        } catch (cause) {
            if (mode === 'manual') {
                const message = cause instanceof Error ? cause.message : 'AI 内容生成失败';
                setAiError(message); addToast(message, 'error');
            }
        } finally {
            aiBusyRef.current = false; setAiBusy(false); setAiStatus('');
        }
    }

    useEffect(() => {
        if (!loaded || autoTriedRef.current) return;
        autoTriedRef.current = true;
        const hasApi = Boolean(apiConfig.baseUrl?.trim()) || characters.some(character => Boolean(character.dialogueApi?.baseUrl?.trim()));
        if (!hasApi || characters.length === 0) return;
        const timer = window.setTimeout(() => {
            const due = pickDueCreatorAction(stateRef.current, characters.map(character => ({ id: character.id, name: character.name })), Date.now());
            const character = due ? characters.find(item => item.id === due.charId) : undefined;
            if (due && character) void runAiFor(character, due.action, 'auto');
        }, 1600);
        return () => window.clearTimeout(timer);
    }, [loaded, characters, apiConfig]);

    function renderTopBar() {
        if (page) {
            const title = ({ video: '视频', live: '直播间', publish: '投稿', search: '搜索', ai: 'AI 主动内容', golive: '开始直播', following: '我的关注', fans: '我的粉丝', favorites: '我的收藏', history: '观看历史', offline: '离线缓存', watchLater: '稍后再看', messages: messageTarget?.name || '私信', inbox: '消息' } as const)[page];
            return <header className="flex min-h-12 shrink-0 items-center gap-1 border-b border-slate-100 bg-white px-2"><BackButton onClick={() => { setPage(null); setGiftTarget(null); }} className="min-h-10 min-w-10" /><h1 className="text-base font-semibold text-slate-800">{title}</h1></header>;
        }
        return <header className="flex h-14 shrink-0 items-center gap-3 bg-white px-4">
            <button type="button" aria-label="我的" onClick={() => setTab('me')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-pink-100 text-sm font-semibold text-[#FB7299]">{userName.slice(0, 1)}</button>
            <button type="button" onClick={() => setPage('search')} className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-[#F4F5F7] px-3 text-left text-xs text-slate-400"><MagnifyingGlass size={17} />搜索视频、UP 主和频道</button>
            <button type="button" aria-label="消息" onClick={() => setPage('inbox')} className="grid h-9 w-9 place-items-center text-[#FB7299]"><ChatCircleDots size={24} /></button>
        </header>;
    }

    function renderHome() {
        const feeds: { id: Feed; label: string }[] = [{ id: 'recommend', label: '推荐' }, { id: 'hot', label: '热门' }, { id: 'live', label: '直播' }, { id: 'channel', label: '频道' }];
        const channels = [...new Set(sortedVideos.flatMap(video => video.tags))].slice(0, 20);
        const videos = feed === 'hot' ? hotVideos : feed === 'channel' && channel ? sortedVideos.filter(video => video.tags.includes(channel)) : sortedVideos;
        return <div className="pb-6">
            <div className="flex items-center gap-6 border-b border-slate-100 bg-white px-4 pt-2">
                {feeds.map(item => <button key={item.id} type="button" aria-current={feed === item.id ? 'page' : undefined} onClick={() => setFeed(item.id)} className={`relative pb-2.5 text-sm ${feed === item.id ? 'font-semibold text-slate-900' : 'text-slate-400'}`}>{item.label}{feed === item.id && <span className="absolute inset-x-1/2 -bottom-px h-1 w-5 -translate-x-1/2 rounded-full bg-[#FB7299]" />}</button>)}
            </div>
            {feed === 'channel' && <div className="flex gap-2 overflow-x-auto bg-white px-4 py-3">{channels.length ? channels.map(tag => <button key={tag} type="button" aria-pressed={channel === tag} onClick={() => setChannel(value => value === tag ? '' : tag)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${channel === tag ? 'bg-[#FB7299] text-white' : 'bg-pink-50 text-[#FB7299]'}`}>{tag}</button>) : <span className="text-xs text-slate-400">投稿添加标签后，频道会出现在这里</span>}</div>}
            {feed === 'live' ? <div className="px-4 pt-4">
                <div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-semibold">正在直播</h2><p className="mt-1 text-[11px] text-slate-400">角色直播会显示在这里</p></div><button type="button" onClick={openGoLive} className="flex items-center gap-1 rounded-full bg-pink-50 px-3 py-2 text-xs font-semibold text-[#FB7299]"><VideoCamera size={15} />开播</button></div>
                {liveNow.length === 0 ? <EmptyState icon={<Broadcast size={34} />} title="暂时没有人开播" action="让角色开一场" onClick={openGoLive} /> : <div className="grid grid-cols-2 gap-x-3 gap-y-5">{liveNow.map(live => <HostLiveCard key={live.id} live={live} host={characters.find(character => character.id === live.hostId)} onOpen={item => openLive(item.id)} />)}</div>}
            </div> : <div className="px-4 pt-4">
                {videos.length === 0 ? <EmptyState icon={<VideoCamera size={34} />} title="还没有视频" hint="点右上角的 + 发布第一条视频，或者去「我的 → AI 主动内容」让角色自己发。" action="我来投稿" onClick={openPublish} /> : <div className="grid grid-cols-2 gap-x-3 gap-y-5">{videos.map(video => <BilibiliVideoCard key={video.id} video={video} onOpen={item => openVideo(item.id)} />)}</div>}
            </div>}
        </div>;
    }

    function renderDynamic() {
        const followed = new Set(state.following);
        const list = sortedVideos.filter(video => followed.has(video.authorId));
        const frequent = characters.filter(character => followed.has(character.id));
        return <div className="min-h-full bg-white pb-8">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><h2 className="text-lg font-bold">关注</h2><button type="button" onClick={() => setPage('following')} className="text-xs text-[#FB7299]">我的关注 <CaretRight size={13} className="inline" /></button></div>
            <div className="flex items-center gap-5 border-b border-slate-100 px-4 py-3"><span className="border-b-2 border-[#FB7299] pb-2 text-sm font-semibold text-[#FB7299]">全部视频</span><button type="button" onClick={() => { setFeed('live'); setTab('home'); }} className="pb-2 text-sm text-slate-500">直播</button></div>
            {frequent.length > 0 && <section className="border-b border-slate-100 px-4 py-4"><h3 className="mb-3 text-sm font-semibold">常访问</h3><div className="flex gap-4 overflow-x-auto">{frequent.map(character => <button type="button" key={character.id} onClick={() => openMessage(character.id, character.name)} className="flex max-w-16 shrink-0 flex-col items-center gap-1.5 text-xs text-slate-600"><CreatorAvatar character={character} /><span className="w-full truncate text-center">{character.name}</span></button>)}</div></section>}
            {list.length === 0 ? <div className="px-4 pt-5"><EmptyState icon={<Bell size={34} />} title="关注的 UP 主还没有视频" action="发现视频" onClick={() => setTab('home')} /></div> : <div className="divide-y divide-slate-100">{list.slice(0, 50).map(video => <BilibiliVideoRow key={video.id} video={video} onOpen={item => openVideo(item.id)} subtitle="来自关注" />)}</div>}
        </div>;
    }

    function renderMe() {
        const myVideos = sortedVideos.filter(video => video.authorId === viewerId);
        const fans = characters.filter(character => social.fans.includes(character.id));
        const tiles = [
            { label: '离线缓存', icon: <FileVideo size={23} />, onClick: () => setPage('offline') },
            { label: '历史记录', icon: <ClockCounterClockwise size={23} />, onClick: () => setPage('history') },
            { label: '我的收藏', icon: <Star size={23} />, onClick: () => setPage('favorites') },
            { label: '稍后再看', icon: <Play size={23} />, onClick: () => setPage('watchLater') },
        ];
        return <div className="pb-7">
            <section className="bg-white px-5 pb-5 pt-5">
                <div className="flex items-center gap-3"><span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-pink-100 text-2xl font-bold text-[#FB7299]">{userName.slice(0, 1)}</span><div className="min-w-0 flex-1"><h1 className="truncate text-xl font-semibold">{userName}</h1><p className="mt-1 text-xs text-slate-400">哔哩哔哩 UP 主</p></div><CaretRight size={20} className="text-slate-300" /></div>
                <div className="mt-5 grid grid-cols-3 text-center"><button type="button" onClick={() => setTab('dynamic')}><b className="block text-lg">{myVideos.length}</b><span className="text-xs text-slate-500">动态</span></button><button type="button" onClick={() => setPage('following')}><b className="block text-lg">{state.following.filter(id => characters.some(character => character.id === id) || sortedVideos.some(video => video.authorId === id)).length}</b><span className="text-xs text-slate-500">关注</span></button><button type="button" onClick={() => setPage('fans')}><b className="block text-lg">{fans.length}</b><span className="text-xs text-slate-500">粉丝</span></button></div>
            </section>
            <button type="button" onClick={() => setTab('shop')} className="mx-4 mt-3 flex w-[calc(100%-2rem)] items-center justify-between rounded-2xl bg-[linear-gradient(110deg,#FB7299,#FFA5C3)] p-4 text-left text-white"><span><b className="block text-base">开通大会员</b><span className="mt-1 block text-xs text-white/90">续享权益低至 4.0 折</span></span><span className="rounded-full bg-white/20 px-3 py-1.5 text-xs font-semibold">大会员中心</span></button>
            <div className="mt-3 grid grid-cols-4 bg-white py-4">{tiles.map(tile => <button type="button" key={tile.label} onClick={tile.onClick} className="flex flex-col items-center gap-2 text-[11px] text-slate-600"><span className="text-[#FB7299]">{tile.icon}</span>{tile.label}</button>)}</div>
            <button type="button" onClick={openPublish} className="mx-4 mt-3 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl border border-pink-100 bg-white p-4 text-left shadow-sm"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-pink-50 text-[#FB7299]"><UploadSimple size={24} /></span><span className="min-w-0 flex-1"><b className="block text-sm">发布你的第一个视频</b><small className="mt-1 block text-[11px] text-slate-400">领限定头像挂件，赢活动奖金</small></span><span className="shrink-0 rounded-full bg-[#FB7299] px-3 py-2 text-xs font-semibold text-white">有奖发布</span></button>
            <div className="mt-3 bg-white px-4 pb-4 pt-3"><h2 className="mb-4 text-sm font-semibold">更多服务</h2><div className="grid grid-cols-4 gap-y-5">{[
                { label: '投稿管理', icon: <UploadSimple size={23} />, action: openPublish },
                { label: 'AI 主动内容', icon: <VideoCamera size={23} />, action: openAiSettings },
                { label: '开始直播', icon: <Broadcast size={23} />, action: openGoLive },
                { label: '我的关注', icon: <Users size={23} />, action: () => setPage('following') },
                { label: '我的钱包', icon: <Wallet size={23} />, action: () => openApp(AppID.Wallet) },
                { label: '游戏中心', icon: <GameController size={23} />, action: () => openApp(AppID.Game) },
                { label: '社区中心', icon: <ChatCircleDots size={23} />, action: () => setPage('inbox') },
                { label: '年度报告', icon: <Presentation size={23} />, action: () => setReportOpen(true) },
            ].map(item => <button type="button" key={item.label} onClick={item.action} className="flex flex-col items-center gap-2 text-center text-[11px] text-slate-600"><span className="text-[#FB7299]">{item.icon}</span>{item.label}</button>)}</div></div>
            <div className="mt-3 px-4"><SectionList title="我的投稿" empty="还没有投稿" items={myVideos} onOpen={item => openVideo(item.id)} /></div>
        </div>;
    }

    function renderShop() {
        const items = BILIBILI_SHOP_ITEMS.filter(item => (shopCategory === '全部' || item.category === shopCategory) && (!shopQuery.trim() || `${item.title} ${item.detail}`.toLowerCase().includes(shopQuery.trim().toLowerCase())));
        const cartCount = Object.values(shopCart).reduce((sum, count) => sum + count, 0);
        const cartTotal = BILIBILI_SHOP_ITEMS.reduce((sum, item) => sum + item.price * (shopCart[item.id] || 0), 0);
        const changeCart = (id: string, delta: number) => {
            setShopCart(previous => {
                const next = { ...previous, [id]: Math.max(0, (previous[id] || 0) + delta) };
                if (!next[id]) delete next[id];
                return next;
            });
        };
        return <div className="min-h-full bg-[#FFF5F8] pb-8">
            <div className="sticky top-0 z-10 border-b border-pink-100 bg-white px-4 pb-2 pt-2">
                <div className="flex items-center gap-2"><h1 className="text-lg font-bold text-slate-900">会员购</h1><div className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-[#F4F5F7] px-3 text-xs text-slate-400"><MagnifyingGlass size={15} /><input aria-label="搜索会员购商品" value={shopQuery} onChange={event => setShopQuery(event.target.value)} placeholder="搜索手办、盲盒、演出" className="min-w-0 flex-1 bg-transparent py-2 text-slate-700 outline-none placeholder:text-slate-400" /></div><button type="button" aria-label="会员购购物车" onClick={() => setShopCartOpen(true)} className="relative grid h-9 w-9 place-items-center rounded-full bg-pink-50 text-[#FB7299]"><ShoppingBag size={21} />{cartCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#FB7299] px-1 text-[9px] font-bold text-white">{cartCount}</span>}</button></div>
                <div className="mt-2 flex gap-2 overflow-x-auto no-scrollbar">{BILIBILI_SHOP_CATEGORIES.map(category => <button key={category} type="button" aria-pressed={shopCategory === category} onClick={() => setShopCategory(category)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${shopCategory === category ? 'bg-[#FB7299] font-semibold text-white' : 'bg-pink-50 text-slate-500'}`}>{category}</button>)}</div>
            </div>
            <div className="mx-4 mt-3 overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#FB7299,#FF9EBB)] px-4 py-4 text-white">
                <div className="flex items-center justify-between gap-3"><div><div className="text-[11px] text-white/80">会员购 · 2026 夏日企划</div><h2 className="mt-1 text-lg font-black">把喜欢带回家</h2><p className="mt-1 text-xs text-white/85">手办、盲盒和演出周边一次逛够</p></div><span className="text-4xl">🛍️</span></div>
            </div>
            {shopOrders.length > 0 && <section className="mx-4 mt-4 rounded-2xl bg-white p-3 shadow-sm"><h2 className="text-sm font-bold">我的会员购订单</h2>{shopOrders.slice(0, 3).map(order => <div key={order.id} className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-xs"><span className="truncate text-slate-600">{order.items.map(item => `${item.title}×${item.count}`).join('、')}</span><b className="ml-2 shrink-0 text-[#FB7299]">¥{order.total}</b></div>)}</section>}
            <section className="mx-4 mt-4">
                <div className="mb-3 flex items-end justify-between"><div><h2 className="text-base font-bold">甄选周边</h2><p className="text-[11px] text-slate-400">角色同款 · 活动限定</p></div><span className="text-[11px] text-slate-400">{items.length} 件</span></div>
                <div className="grid grid-cols-2 gap-3">{items.map(item => <article key={item.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                    <div className={`relative grid aspect-[4/3] place-items-center bg-gradient-to-br ${item.cover} text-5xl`}><span aria-hidden="true">{item.emoji}</span><span className="absolute left-2 top-2 rounded-full bg-white/75 px-2 py-0.5 text-[10px] font-semibold text-[#FB7299]">{item.category}</span></div>
                    <div className="p-3"><h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-slate-800">{item.title}</h3><p className="mt-1 line-clamp-1 text-[11px] text-slate-400">{item.detail}</p><div className="mt-2 flex items-center justify-between"><span className="text-base font-black text-[#FB7299]">¥{item.price}</span>{shopCart[item.id] ? <div className="flex items-center gap-2"><button type="button" aria-label={`减少${item.title}`} onClick={() => changeCart(item.id, -1)} className="h-7 w-7 rounded-full bg-pink-50 text-sm text-[#FB7299]">−</button><span className="w-4 text-center text-xs font-bold">{shopCart[item.id]}</span><button type="button" aria-label={`增加${item.title}`} onClick={() => changeCart(item.id, 1)} className="h-7 w-7 rounded-full bg-[#FB7299] text-sm text-white">＋</button></div> : <button type="button" onClick={() => { changeCart(item.id, 1); addToast(`已加入会员购购物车：${item.title}`, 'success'); }} className="rounded-full bg-[#FB7299] px-3 py-1.5 text-[11px] font-semibold text-white">加入购物车</button>}</div></div>
                </article>)}</div>
                {items.length === 0 && <p className="rounded-2xl bg-white p-8 text-center text-sm text-slate-400">这个分类暂时没有商品</p>}
            </section>
            {shopCartOpen && <div className="fixed inset-0 z-[100] flex items-end bg-black/40" role="dialog" aria-modal="true" aria-label="会员购购物车" onClick={() => setShopCartOpen(false)}><div className="max-h-[75%] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-8" onClick={event => event.stopPropagation()}><div className="flex items-center justify-between"><h2 className="text-lg font-bold">会员购购物车</h2><button type="button" className="min-h-9 rounded-full bg-slate-100 px-3 text-xs text-slate-500" onClick={() => setShopCartOpen(false)}>关闭</button></div>{cartCount === 0 ? <p className="py-10 text-center text-sm text-slate-400">购物车还是空的，去挑一件周边吧。</p> : <><div className="mt-4 space-y-3">{BILIBILI_SHOP_ITEMS.filter(item => shopCart[item.id]).map(item => <div key={item.id} className="flex items-center gap-3 rounded-2xl bg-pink-50/60 p-3"><span className="text-2xl">{item.emoji}</span><span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.title}</b><small className="text-slate-500">¥{item.price} × {shopCart[item.id]}</small></span><div className="flex items-center gap-2"><button type="button" onClick={() => changeCart(item.id, -1)} className="h-7 w-7 rounded-full bg-white text-[#FB7299]">−</button><span className="w-4 text-center text-xs">{shopCart[item.id]}</span><button type="button" onClick={() => changeCart(item.id, 1)} className="h-7 w-7 rounded-full bg-[#FB7299] text-white">＋</button></div></div>)}</div><div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"><span className="text-sm text-slate-500">共 {cartCount} 件</span><b className="text-lg text-[#FB7299]">¥{cartTotal}</b></div><button type="button" className="mt-3 min-h-11 w-full rounded-2xl bg-[#FB7299] text-sm font-semibold text-white" onClick={() => { if (!cartCount) return; const order = { id: crypto.randomUUID(), items: BILIBILI_SHOP_ITEMS.filter(item => shopCart[item.id]).map(item => ({ title: item.title, price: item.price, count: shopCart[item.id] })), total: cartTotal, createdAt: Date.now() }; setShopOrders(previous => [order, ...previous]); setShopCart({}); setShopCartOpen(false); addToast('会员购订单已创建', 'success'); }}>确认下单</button></>}</div></div>}
        </div>;
    }

    function renderPeoplePage(kind: 'following' | 'fans') {
        const people = characters.filter(character => (kind === 'following' ? state.following : social.fans).includes(character.id));
        const guests = kind === 'following' ? state.following.filter(id => !characters.some(character => character.id === id)).map(id => ({ id, name: sortedVideos.find(video => video.authorId === id)?.authorName || 'UP 主' })) : [];
        return <div className="min-h-0 flex-1 overflow-y-auto bg-white pb-8">
            {people.map(character => <div key={character.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-3"><CreatorAvatar character={character} /><span className="min-w-0 flex-1 truncate text-sm font-medium">{character.name}</span><button type="button" onClick={() => openMessage(character.id, character.name)} className="rounded-full bg-pink-50 px-3 py-1.5 text-xs text-[#FB7299]">私信</button><button type="button" onClick={() => kind === 'following' ? toggleFollow(character.id, character.name) : toggleFan(character)} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600">{kind === 'following' ? '已关注' : '移除'}</button></div>)}
            {guests.map(guest => <div key={guest.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-3"><span className="grid h-12 w-12 place-items-center rounded-full bg-pink-100 text-[#FB7299]">{guest.name.slice(0, 1)}</span><span className="min-w-0 flex-1 truncate text-sm">{guest.name}</span><button type="button" onClick={() => openMessage(guest.id, guest.name)} className="rounded-full bg-pink-50 px-3 py-1.5 text-xs text-[#FB7299]">私信</button><button type="button" onClick={() => toggleFollow(guest.id, guest.name)} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600">已关注</button></div>)}
            {kind === 'fans' && <section className="px-4 pt-6"><h2 className="mb-2 text-sm font-semibold">角色粉丝</h2><p className="mb-3 text-xs text-slate-500">你可以管理角色在本站的粉丝关系。</p>{characters.filter(character => !social.fans.includes(character.id)).map(character => <button key={character.id} type="button" onClick={() => toggleFan(character)} className="mr-2 mb-2 rounded-full border border-pink-200 px-3 py-2 text-xs text-[#FB7299]">+ {character.name}</button>)}</section>}
            {people.length === 0 && guests.length === 0 && kind === 'following' && <div className="px-4 pt-6"><EmptyState icon={<Users size={34} />} title="还没有关注的人" action="去发现" onClick={() => { setPage(null); setTab('home'); }} /></div>}
        </div>;
    }

    function renderLibraryPage(kind: 'favorites' | 'history' | 'offline' | 'watchLater') {
        const ids = kind === 'history' ? social.history : kind === 'watchLater' ? social.watchLater : [];
        const videos = kind === 'favorites' ? sortedVideos.filter(video => video.favoritedBy.includes(viewerId))
            : kind === 'offline' ? sortedVideos.filter(video => video.authorId === viewerId && video.kind === 'video' && !!video.video)
            : ids.map(id => sortedVideos.find(video => video.id === id)).filter((video): video is BilibiliVideo => !!video);
        return <div className="min-h-0 flex-1 overflow-y-auto bg-white">{videos.length ? <div className="divide-y divide-slate-100">{videos.map(video => <BilibiliVideoRow key={video.id} video={video} onOpen={item => openVideo(item.id)} />)}</div> : <p className="px-4 py-12 text-center text-sm text-slate-400">这里还没有视频</p>}</div>;
    }

    function renderInbox() {
        const authors = new Map<string, string>();
        characters.forEach(character => authors.set(character.id, character.name));
        sortedVideos.forEach(video => { if (video.authorId !== viewerId && !authors.has(video.authorId)) authors.set(video.authorId, video.authorName); });
        const threads = [...authors].map(([id, name]) => {
            const list = social.messages[id] || [];
            return { id, name, last: list.at(-1), lastAt: list.at(-1)?.createdAt || 0, isCharacter: characters.some(character => character.id === id) };
        }).sort((a, b) => b.lastAt - a.lastAt || a.name.localeCompare(b.name, 'zh-CN'));
        return <div className="min-h-0 flex-1 overflow-y-auto bg-[#F4F5F7] pb-8">
            <div className="flex gap-2 px-4 py-3">
                <button type="button" onClick={() => setPage('following')} className="flex-1 rounded-2xl bg-white px-3 py-3 text-left shadow-sm"><span className="block text-[11px] text-slate-400">我的关注</span><b className="mt-1 block text-lg">{state.following.filter(id => authors.has(id)).length}</b></button>
                <button type="button" onClick={() => setPage('fans')} className="flex-1 rounded-2xl bg-white px-3 py-3 text-left shadow-sm"><span className="block text-[11px] text-slate-400">我的粉丝</span><b className="mt-1 block text-lg">{characters.filter(character => social.fans.includes(character.id)).length}</b></button>
            </div>
            <div className="flex items-center justify-between px-4 pb-2 pt-1"><h2 className="text-sm font-semibold text-slate-700">私信</h2><span className="text-[11px] text-slate-400">{threads.length} 个联系人</span></div>
            {threads.length === 0 ? <div className="mx-4 rounded-2xl bg-white"><EmptyState icon={<ChatCircleDots size={34} />} title="还没有可以私信的人" hint="关注一位 UP 主或先发布作品。" action="回首页" onClick={() => { setPage(null); setTab('home'); }} /></div> : <div className="mx-4 overflow-hidden rounded-2xl bg-white shadow-sm">{threads.map(thread => <button key={thread.id} type="button" onClick={() => openInboxThread(thread.id, thread.name)} className="flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-b-0 active:bg-slate-50">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-pink-100 text-sm font-bold text-[#FB7299]">{thread.name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{thread.name}</b><span className="shrink-0 text-[10px] text-slate-400">{thread.lastAt ? formatBilibiliDate(thread.lastAt) : ''}</span></span><span className="mt-1 block truncate text-xs text-slate-400">{thread.last?.text || (thread.isCharacter ? '打开聊天，继续聊天' : '发送站内私信')}</span></span>
                {thread.isCharacter && <span className="shrink-0 rounded-full bg-pink-50 px-2 py-1 text-[10px] text-[#FB7299]">聊天</span>}
            </button>)}</div>}
        </div>;
    }

    function renderMessagesPage() {
        const messages = messageTarget ? social.messages[messageTarget.id] || [] : [];
        return <div className="flex min-h-0 flex-1 flex-col bg-[#F4F5F7]">
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                {!messages.length && <div className="mx-auto mt-10 rounded-2xl bg-white px-5 py-7 text-center shadow-sm"><ChatCircleDots size={32} className="mx-auto text-[#FB7299]" /><p className="mt-3 text-sm font-medium text-slate-600">给 {messageTarget?.name || 'UP 主'} 发第一条私信</p><p className="mt-1 text-xs text-slate-400">消息只保存在本机，发送后立即显示。</p></div>}
                {messages.map(item => <div key={item.id} className="mb-3 ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-pink-100 px-3 py-2 text-sm text-slate-800"><p className="whitespace-pre-wrap break-words">{item.text}</p><span className="mt-1 block text-right text-[10px] text-slate-400">{new Date(item.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span></div>)}
            </div>
            <form onSubmit={event => { event.preventDefault(); if (!messageTarget || !messageDraft.trim()) return; void commitSocial(previous => sendBilibiliMessage(previous, messageTarget.id, messageDraft)); setMessageDraft(''); }} className="flex gap-2 border-t border-slate-100 bg-white p-3"><input aria-label="私信内容" value={messageDraft} maxLength={500} onChange={event => setMessageDraft(event.target.value)} placeholder={`发私信给 ${messageTarget?.name || 'UP 主'}`} className="min-h-11 min-w-0 flex-1 rounded-full bg-slate-100 px-4 text-sm outline-none" /><button type="submit" disabled={!messageDraft.trim()} className="min-h-11 rounded-full bg-[#FB7299] px-4 text-sm text-white disabled:opacity-40">发送</button></form>
        </div>;
    }

    function renderVideoPage() {
        if (!selectedVideo) {
            return <div className="px-4 py-10"><EmptyState icon={<VideoCamera size={34} />} title="视频不存在" hint="它可能已经被删除了。" action="返回首页" onClick={() => setPage(null)} /></div>;
        }
        const video = selectedVideo;
        const liked = video.likedBy.includes(viewerId);
        const favorited = video.favoritedBy.includes(viewerId);
        const followed = state.following.includes(video.authorId);
        return <div className="pb-8">
            <div className="px-4 pt-3"><BilibiliPlayer video={video} /></div>
            <div className="px-4 pt-4">
                <h1 className="text-[17px] font-semibold leading-6 text-slate-900">{video.title}</h1>
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400"><span>{formatBilibiliDate(video.createdAt)}</span><span>·</span><span>{formatBilibiliCount(video.views)} 播放</span><span>·</span><span>{formatBilibiliCount(video.likes)} 点赞</span>{video.origin === 'ai' && <><span>·</span><span className="text-[#FB7299]">AI 投稿</span></>}</div>
                <div className="mt-3 flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-full bg-pink-50 text-sm font-bold text-[#FB7299]">{video.authorName.slice(0, 1)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{video.authorName}</span><span className="text-[11px] text-slate-400">UP 主</span></span>{video.authorId !== viewerId && <><button type="button" onClick={() => openMessage(video.authorId, video.authorName)} className="rounded-full bg-pink-50 px-3 py-2 text-xs font-semibold text-[#FB7299]">私信</button><button type="button" onClick={() => toggleFollow(video.authorId, video.authorName)} className={`rounded-full px-3 py-2 text-xs font-semibold ${followed ? 'bg-slate-100 text-slate-500' : 'bg-[#FB7299] text-white'}`}>{followed ? '已关注' : '+ 关注'}</button></>}</div>
                <div className="mt-4 flex items-center justify-around rounded-2xl bg-white py-2 shadow-sm">
                    <button type="button" aria-label="点赞" onClick={() => toggleLike(video.id)} className={`flex flex-col items-center gap-1 text-[10px] ${liked ? 'text-[#FB7299]' : 'text-slate-500'}`}><Heart size={22} weight={liked ? 'fill' : 'regular'} />{formatBilibiliCount(video.likes)}</button>
                    <button type="button" aria-label="收藏" onClick={() => toggleFavorite(video.id)} className={`flex flex-col items-center gap-1 text-[10px] ${favorited ? 'text-[#FB7299]' : 'text-slate-500'}`}><Star size={22} weight={favorited ? 'fill' : 'regular'} />{formatBilibiliCount(video.favorites)}</button>
                    <button type="button" aria-label="稍后再看" onClick={() => void commitSocial(previous => toggleBilibiliWatchLater(previous, video.id))} className={`flex flex-col items-center gap-1 text-[10px] ${social.watchLater.includes(video.id) ? 'text-[#FB7299]' : 'text-slate-500'}`}><ClockCounterClockwise size={22} />{social.watchLater.includes(video.id) ? '已加入' : '稍后再看'}</button>
                    <button type="button" aria-label="分享" onClick={() => void shareVideo(video)} className="flex flex-col items-center gap-1 text-[10px] text-slate-500"><ShareNetwork size={22} />分享</button>
                    {video.authorId !== 'player' && <button type="button" aria-label="打赏" onClick={() => openGift(video.authorId, video.authorName)} className="flex flex-col items-center gap-1 text-[10px] text-slate-500"><Gift size={22} />打赏</button>}
                </div>
                {video.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{video.tags.map(tag => <span key={tag} className="rounded-full bg-pink-50 px-2.5 py-1 text-[11px] text-[#FB7299]">#{tag}</span>)}</div>}
                {video.description && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{video.description}</p>}
                <section className="mt-6">
                    <h2 className="flex items-center gap-1.5 text-base font-semibold"><ChatCircleDots size={20} />评论 <span className="text-sm font-normal text-slate-400">{video.comments.length}</span></h2>
                    <form onSubmit={event => { event.preventDefault(); addComment(video.id); }} className="mt-3 flex items-center gap-2 rounded-2xl bg-white p-2 shadow-sm"><input value={commentDraft} onChange={event => setCommentDraft(event.target.value)} maxLength={300} placeholder="发一条友善的评论" className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-slate-400" /><button type="submit" disabled={!commentDraft.trim()} className="rounded-xl bg-[#FB7299] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">发送</button></form>
                    {video.comments.length === 0 ? <p className="px-2 py-4 text-sm text-slate-400">还没有评论，来说两句吧。</p> : <div className="mt-2 divide-y divide-slate-100 rounded-2xl bg-white px-4 shadow-sm">{video.comments.slice().reverse().map(comment => <div key={comment.id} className="py-3"><div className="flex items-center justify-between gap-2 text-xs"><span className="font-medium text-slate-700">{comment.authorName}</span><span className="text-slate-400">{formatBilibiliDate(comment.createdAt)}</span></div><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{comment.text}</p></div>)}</div>}
                </section>
            </div>
        </div>;
    }

    function renderLivePage() {
        if (!selectedLive) return <div className="px-4 py-10"><EmptyState icon={<Broadcast size={34} />} title="直播间不存在" action="返回首页" onClick={() => setPage(null)} /></div>;
        return <LiveRoomView live={selectedLive} host={liveHost} isLive={liveIsLive} onEnd={() => endLive(selectedLive.id)} onDanmaku={text => sendDanmaku(selectedLive.id, text)} onGift={() => openGift(selectedLive.hostId, selectedLive.hostName)} />;
    }

    function renderPublishPage() {
        return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
            <div className="mb-4 grid grid-cols-2 rounded-2xl bg-slate-200/70 p-1">
                <button type="button" aria-pressed={publishKind === 'video'} onClick={() => setPublishKind('video')} className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm ${publishKind === 'video' ? 'bg-white font-semibold text-[#FB7299] shadow-sm' : 'text-slate-500'}`}><FileVideo size={18} />视频</button>
                <button type="button" aria-pressed={publishKind === 'slides'} onClick={() => setPublishKind('slides')} className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm ${publishKind === 'slides' ? 'bg-white font-semibold text-[#FB7299] shadow-sm' : 'text-slate-500'}`}><Presentation size={18} />图文视频</button>
            </div>
            <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
                <label className="block text-sm text-slate-600">标题<input value={publishTitle} onChange={event => setPublishTitle(event.target.value)} maxLength={80} placeholder="给视频起个标题" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900 outline-none focus:border-[#FB7299]" /></label>
                <label className="block text-sm text-slate-600">简介（可选）<textarea value={publishDescription} onChange={event => setPublishDescription(event.target.value)} maxLength={500} rows={3} placeholder="说说这条视频的内容" className="mt-2 w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-slate-900 outline-none focus:border-[#FB7299]" /></label>
                <label className="block text-sm text-slate-600">标签（用逗号分隔）<input value={publishTags} onChange={event => setPublishTags(event.target.value)} placeholder="日常, 角色, 记录" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900" /></label>
                {publishKind === 'video' ? <div className="text-sm text-slate-600"><span className="block">视频文件（MP4 / WebM，≤50 MB）</span><div className="mt-2 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3"><label htmlFor="bilibili-video-file" className="cursor-pointer rounded-lg bg-pink-50 px-3 py-2 text-xs font-medium text-[#FB7299]">选择视频</label><input id="bilibili-video-file" type="file" accept="video/mp4,video/webm" onChange={event => setPublishVideoFile(event.target.files?.[0] || null)} className="sr-only" /><span className="min-w-0 flex-1 truncate text-xs text-slate-400">{publishVideoFile ? `${publishVideoFile.name} · ${(publishVideoFile.size / 1024 / 1024).toFixed(1)} MB` : '未选择视频'}</span></div>{publishVideoPreview && <video src={publishVideoPreview} controls playsInline className="mt-2 aspect-video w-full rounded-xl bg-black" />}</div> : <label className="block text-sm text-slate-600">分段字幕（每行一段）<textarea value={publishSlides} onChange={event => setPublishSlides(event.target.value)} rows={6} maxLength={8000} placeholder={'第一段字幕\n第二段字幕\n第三段字幕'} className="mt-2 w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-slate-900 outline-none focus:border-[#FB7299]" /></label>}
                <div className="text-sm text-slate-600"><span className="block">封面（可选）</span><div className="mt-2 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3"><label htmlFor="bilibili-cover-file" className="cursor-pointer rounded-lg bg-pink-50 px-3 py-2 text-xs font-medium text-[#FB7299]">选择封面</label><input id="bilibili-cover-file" type="file" accept="image/*" onChange={event => setPublishCoverFile(event.target.files?.[0] || null)} className="sr-only" /><span className="min-w-0 flex-1 truncate text-xs text-slate-400">{publishCoverFile ? publishCoverFile.name : '未选择封面，将使用占位封面'}</span></div>{publishCoverPreview && <img src={publishCoverPreview} alt="封面预览" className="mt-2 h-32 w-full rounded-xl object-cover" />}</div>
                {publishKind === 'slides' && <p className="rounded-xl bg-pink-50 px-3 py-2 text-[11px] leading-5 text-pink-600">图文视频会以「封面 + 分段字幕」自动播放；如果之后配置了视频生成模型，AI 投稿也会优先使用它。</p>}
                {publishError && <p role="alert" className="flex items-start gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"><WarningCircle size={18} className="mt-0.5 shrink-0" />{publishError}</p>}
                <button type="button" disabled={publishBusy} onClick={() => void submitPublish()} className="min-h-12 w-full rounded-2xl bg-[#FB7299] font-semibold text-white disabled:opacity-50">{publishBusy ? '正在发布…' : '发布视频'}</button>
            </section>
        </div>;
    }

    function renderSearchPage() {
        const query = searchQuery.trim().toLowerCase();
        const results = query ? sortedVideos.filter(video => [video.title, video.description, video.authorName, video.tags.join(' ')].join(' ').toLowerCase().includes(query)) : [];
        return <div className="min-h-0 flex-1 overflow-y-auto pb-8">
            <div className="px-4 pb-4 pt-4"><div className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-sm"><MagnifyingGlass size={18} className="text-slate-400" /><input autoFocus value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="搜索视频、UP 主或标签" className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-slate-400" />{searchQuery && <button type="button" aria-label="清空搜索" onClick={() => setSearchQuery('')}><X size={17} className="text-slate-400" /></button>}</div></div>
            {query ? (results.length ? <div className="divide-y divide-slate-100 bg-white">{results.map(video => <BilibiliVideoRow key={video.id} video={video} onOpen={item => openVideo(item.id)} />)}</div> : <p className="px-4 py-8 text-center text-sm text-slate-400">没有找到相关视频</p>) : <div className="px-4 py-8 text-center text-sm text-slate-400">输入关键词，找视频、UP 主或标签。</div>}
        </div>;
    }

    function renderGoLivePage() {
        return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
            <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
                <label className="block text-sm text-slate-600">开播角色<select value={liveHostId} onChange={event => setLiveHostId(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label>
                <label className="block text-sm text-slate-600">直播标题（可选）<input value={liveTitle} onChange={event => setLiveTitle(event.target.value)} maxLength={60} placeholder="不填会用角色生成的主题" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900" /></label>
                <label className="block text-sm text-slate-600">直播台词（每行一段，可选）<textarea value={liveScript} onChange={event => setLiveScript(event.target.value)} rows={6} maxLength={8000} placeholder="留空时会尝试让 AI 按角色生成" className="mt-2 w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-slate-900" /></label>
                <p className="rounded-xl bg-pink-50 px-3 py-2 text-[11px] leading-5 text-pink-600">角色开播后会出现在直播列表和动态里；直播间使用角色舞台与台词演绎，不是真实推流。</p>
                {liveError && <p role="alert" className="flex items-start gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"><WarningCircle size={18} className="mt-0.5 shrink-0" />{liveError}</p>}
                <button type="button" disabled={liveBusy || !characters.length} onClick={() => void submitGoLive()} className="min-h-12 w-full rounded-2xl bg-[#FB7299] font-semibold text-white disabled:opacity-50">{liveBusy ? '正在开播…' : '开始直播'}</button>
            </section>
        </div>;
    }

    function renderAiPage() {
        return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
            <section className="rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="font-semibold">AI 主动内容</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">打开哔哩哔哩时，系统会按这里的角色开关、间隔和活跃时段，自动挑一个角色主动投稿或开直播；关掉 App 后是否继续由后台 Worker 版本决定。</p>
                <div className="mt-4 grid grid-cols-2 gap-3"><label className="text-xs text-slate-500">发布间隔<select value={state.intervalMinutes} onChange={event => void commit(previous => ({ ...previous, intervalMinutes: Number(event.target.value) }))} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-800"><option value={60}>1 小时</option><option value={180}>3 小时</option><option value={360}>6 小时</option><option value={720}>12 小时</option><option value={1440}>24 小时</option></select></label><label className="text-xs text-slate-500">活跃时段<input type="time" value={state.activeStart} onChange={event => void commit(previous => ({ ...previous, activeStart: event.target.value }))} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label><label className="text-xs text-slate-500">结束时间<input type="time" value={state.activeEnd} onChange={event => void commit(previous => ({ ...previous, activeEnd: event.target.value }))} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label></div>
            </section>
            <section className="mt-4 space-y-2 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="font-semibold">角色设置</h2>
                {characters.length === 0 ? <p className="text-sm text-slate-400">还没有角色。</p> : characters.map(character => {
                    const setting = creatorSettingFor(state, character.id);
                    return <div key={character.id} className="rounded-2xl bg-slate-50 p-3"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-full bg-pink-50 text-xs font-bold text-[#FB7299]">{character.name.slice(0, 1)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{character.name}</span><span className="mt-0.5 block text-[10px] text-slate-400">{setting.lastVideoAt ? `上次发视频 ${formatBilibiliDate(setting.lastVideoAt)}` : '还没有发过视频'}{setting.lastLiveAt ? ` · 上次开播 ${formatBilibiliDate(setting.lastLiveAt)}` : ''}</span></span></div><div className="mt-3 flex gap-2"><button type="button" aria-pressed={setting.autoVideo} onClick={() => void commit(previous => ({ ...previous, creators: { ...previous.creators, [character.id]: { ...creatorSettingFor(previous, character.id), autoVideo: !setting.autoVideo } } }))} className={`flex-1 rounded-xl px-2 py-2 text-xs ${setting.autoVideo ? 'bg-[#FB7299] text-white' : 'bg-slate-200 text-slate-500'}`}>主动发视频：{setting.autoVideo ? '开' : '关'}</button><button type="button" aria-pressed={setting.autoLive} onClick={() => void commit(previous => ({ ...previous, creators: { ...previous.creators, [character.id]: { ...creatorSettingFor(previous, character.id), autoLive: !setting.autoLive } } }))} className={`flex-1 rounded-xl px-2 py-2 text-xs ${setting.autoLive ? 'bg-[#FB7299] text-white' : 'bg-slate-200 text-slate-500'}`}>主动开直播：{setting.autoLive ? '开' : '关'}</button></div></div>;
                })}
            </section>
            <section className="mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="font-semibold">立即生成</h2>
                <select value={aiCharacter?.id || ''} onChange={event => setAiCharId(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select>
                <div className="grid grid-cols-2 gap-2"><button type="button" disabled={aiBusy || !aiCharacter} onClick={() => aiCharacter && void runAiFor(aiCharacter, 'video', 'manual')} className="min-h-11 rounded-xl bg-[#FB7299] text-sm font-semibold text-white disabled:opacity-40">{aiBusy ? '生成中…' : '让 TA 发视频'}</button><button type="button" disabled={aiBusy || !aiCharacter} onClick={() => aiCharacter && void runAiFor(aiCharacter, 'live', 'manual')} className="min-h-11 rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-40">{aiBusy ? '生成中…' : '让 TA 开直播'}</button></div>
                {aiStatus && <p role="status" className="text-sm text-[#FB7299]">{aiStatus}</p>}
                {aiError && <p role="alert" className="flex items-start gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"><WarningCircle size={18} className="mt-0.5 shrink-0" />{aiError}</p>}
            </section>
        </div>;
    }

    function renderMainContent() {
        if (tab === 'dynamic') return renderDynamic();
        if (tab === 'me') return renderMe();
        if (tab === 'shop') return renderShop();
        return renderHome();
    }

    const navItems: Array<{ id: Tab | 'publish'; label: string; icon: React.ReactNode }> = [
        { id: 'home', label: '首页', icon: <House size={22} /> },
        { id: 'dynamic', label: '关注', icon: <Users size={22} /> },
        { id: 'publish', label: '', icon: <Plus size={24} weight="bold" /> },
        { id: 'shop', label: '会员购', icon: <ShoppingBag size={22} /> },
        { id: 'me', label: '我的', icon: <UserCircle size={22} /> },
    ];

    return <main className="flex h-full min-h-0 flex-col bg-[#F4F5F7] text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        {!(tab === 'shop' && !page) && renderTopBar()}
        {!loaded || !socialLoaded ? <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-400"><SpinnerGap size={20} className="animate-spin" />正在读取哔哩哔哩…</div> : page ? <div className="flex min-h-0 flex-1 flex-col">{page === 'video' ? renderVideoPage() : page === 'live' ? renderLivePage() : page === 'publish' ? renderPublishPage() : page === 'search' ? renderSearchPage() : page === 'ai' ? renderAiPage() : page === 'golive' ? renderGoLivePage() : page === 'inbox' ? renderInbox() : page === 'messages' ? renderMessagesPage() : page === 'following' || page === 'fans' ? renderPeoplePage(page) : renderLibraryPage(page)}</div> : <div className="min-h-0 flex-1 overflow-y-auto">
            {aiStatus && <div className="flex items-center gap-2 bg-pink-50 px-4 py-2 text-xs text-[#FB7299]"><SpinnerGap size={15} className="animate-spin" />{aiStatus}</div>}
            {renderMainContent()}
        </div>}
        {!page && <nav className="grid shrink-0 grid-cols-5 border-t border-slate-200 bg-white px-2 pb-1 pt-1" aria-label="哔哩哔哩主导航">{navItems.map(item => <button key={item.id} type="button" aria-current={item.id !== 'publish' && tab === item.id ? 'page' : undefined} aria-label={item.id === 'publish' ? '发布' : item.label} onClick={() => { if (item.id === 'publish') openPublish(); else setTab(item.id as Tab); }} className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] ${item.id !== 'publish' && tab === item.id ? 'font-semibold text-[#FB7299]' : 'text-slate-400'}`}>{item.id === 'publish' ? <span className="grid h-10 w-12 place-items-center rounded-full bg-[#FB7299] text-white">{item.icon}</span> : item.icon}{item.label}</button>)}</nav>}
        {giftTarget && <BilibiliGiftSheet authorId={giftTarget.authorId} authorName={giftTarget.authorName} onClose={() => setGiftTarget(null)} />}
        <Modal isOpen={reportOpen} title="B站年度报告" onClose={() => setReportOpen(false)}>
            <div className="space-y-3">
                <div className="rounded-2xl bg-[linear-gradient(135deg,#FB7299,#FFA6BF)] p-4 text-white"><div className="text-xs text-white/75">这一年，你在哔哩哔哩留下了这些</div><div className="mt-2 text-2xl font-black">{state.videos.length} 条投稿 · {state.following.length} 个关注</div></div>
                <div className="grid grid-cols-2 gap-2">
                    {[['视频', state.videos.length], ['直播', state.lives.length], ['关注', state.following.length], ['粉丝', social.fans.length], ['获赞', state.videos.reduce((sum, video) => sum + video.likes, 0)], ['收藏', state.videos.reduce((sum, video) => sum + video.favorites, 0)]].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-slate-50 p-3"><b className="block text-xl text-slate-800">{value}</b><span className="text-xs text-slate-400">{label}</span></div>)}
                </div>
                <p className="text-[11px] leading-5 text-slate-400">报告统计自本机的 B 站数据，会随着你的投稿、直播、关注和收藏实时变化。</p>
            </div>
        </Modal>
    </main>;
}

function EmptyState({ icon, title, hint, action, onClick }: { icon: React.ReactNode; title: string; hint?: string; action: string; onClick: () => void }) {
    return <div className="rounded-2xl bg-white px-4 py-10 text-center shadow-sm"><div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-pink-50 text-[#FB7299]">{icon}</div><p className="mt-3 font-medium text-slate-700">{title}</p>{hint && <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-slate-400">{hint}</p>}<button type="button" onClick={onClick} className="mt-4 rounded-full bg-[#FB7299] px-5 py-2 text-sm font-medium text-white">{action}</button></div>;
}

function SectionList({ title, empty, items, onOpen }: { title: string; empty: string; items: BilibiliVideo[]; onOpen: (video: BilibiliVideo) => void }) {
    return <section className="overflow-hidden rounded-2xl bg-white shadow-sm"><h2 className="px-4 pb-1 pt-3 text-sm font-semibold">{title}</h2>{items.length === 0 ? <p className="px-4 pb-4 pt-2 text-xs text-slate-400">{empty}</p> : <div className="divide-y divide-slate-100">{items.slice(0, 12).map(video => <BilibiliVideoRow key={video.id} video={video} onOpen={onOpen} />)}</div>}</section>;
}
