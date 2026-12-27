import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowClockwise, ArrowLeft, CalendarCheck, CaretDown, ChatCircle, Clock, Compass, DotsThree, EnvelopeSimple,
    Folder, GearSix, Gift, Heart, House, ImageSquare, Lightbulb, MagnifyingGlass, MapPin, Plus,
    QrCode, Repeat, ShoppingBag, Sparkle, Star, TShirt, User, UserPlus, VideoCamera, Wallet,
} from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { AppID } from '../types';
import Modal from '../components/os/Modal';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { readWeiboConnection } from '../utils/friendFeedWeibo';
import { generateWeiboCharacterPost } from '../utils/weiboCharacterPosts';
import { PUBLIC_FRIEND_FEED } from '../utils/friendFeed';
import { FriendFeedWeiboConnection } from './FriendFeedWeibo';
import { putImageBlob } from '../utils/blobRef';
import { processImageToBlob } from '../utils/file';
import {
    addWeiboComment, appendSimulatedWeiboPosts, appendWeiboCharacterPost, claimWeiboTask, pickWeiboCharacter,
    readWeiboAppState, recordWeiboPostView, removeWeiboDraftState, saveWeiboAppState, saveWeiboDraftState,
    signWeiboDay, signWeiboSuperTopic, subscribeWeiboAppState, syncRealWeiboFollowing,
    syncWeiboCharacterAccounts, toggleWeiboPostLike, toggleWeiboPostSaved, updateWeiboAppState, weiboFeedPosts,
    type WeiboAccount, type WeiboDraft, type WeiboFeedMode, type WeiboPost, type WeiboState,
} from '../utils/weiboAppStore';
import './friendFeed.css';
import './friendFeedSettings.css';

type WeiboTab = 'home' | 'video' | 'discover' | 'messages' | 'me';
type MessageTab = 'activity' | 'messages';
type MePage = null | 'album' | 'favorites' | 'history' | 'drafts' | 'creator' | 'tasks' | 'quiz' | 'signin' | 'lucky' | 'super' | 'vip';
const DISCOVER_TABS = ['发现', '星品', '热转', 'V发布', '星竞巅峰'] as const;
const WEIBO_LUCKY_LINES = [
    '今天也会有一件小事，刚好让你开心。',
    '下班路上遇到一盏刚好亮起的灯。',
    '把手机放下十分钟，晚风会替你翻页。',
    '冰箱里还有一份留给你的甜点。',
    '明天醒来，又是可以被认真度过的一天。',
];
const WEIBO_QUIZ = [
    { question: '今年你最想保留的一种日常是？', options: ['认真吃饭', '早点睡觉', '多见朋友'] },
    { question: '如果给明年寄一句话，你会写？', options: ['慢慢来', '别害怕', '继续向前'] },
    { question: '哪件小事最让你觉得被生活接住了？', options: ['一句晚安', '一顿热饭', '一个拥抱'] },
];
const todayKey = () => new Date().toLocaleDateString('sv-SE');

const formatWeiboTime = (timestamp: number) => {
    const diff = Math.max(0, Date.now() - timestamp);
    if (diff < 60_000) return '刚刚';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
};

const formatCount = (value?: number) => {
    const number = value || 0;
    if (number >= 10000) return `${(number / 10000).toFixed(1)}万`;
    return String(number);
};

const AccountAvatar: React.FC<{ account?: WeiboAccount; name?: string; className?: string }> = ({ account, name, className = '' }) => {
    if (account?.avatar) return <TokenImg value={account.avatar} alt="" className={`shrink-0 rounded-full object-cover ${className}`} />;
    const initial = Array.from(account?.name || name || '微')[0];
    return <span className={`grid shrink-0 place-items-center rounded-full text-sm font-black text-white ${className}`} style={{ background: 'linear-gradient(135deg,#ffb36a,#eb6b37)' }}>{initial}</span>;
};

const VerifiedBadge: React.FC<{ verified?: boolean }> = ({ verified }) => verified
    ? <span className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-[#f5a623] text-[8px] font-black text-white">V</span>
    : null;

const WeiboPostCard: React.FC<{
    post: WeiboPost; account?: WeiboAccount; followed?: boolean;
    onOpen?: () => void; onFollow?: () => void; onRepost?: () => void; onComments?: () => void;
    liked?: boolean; saved?: boolean; onLike?: () => void; onSave?: () => void;
}> = ({ post, account, followed, onOpen, onFollow, onRepost, onComments, liked, saved, onLike, onSave }) => (
    <article className="mb-2 bg-white px-4 pb-1 pt-4 text-[#252525]">
        <div className="flex items-center gap-3">
            <AccountAvatar account={account} name={post.accountId} className="h-12 w-12" />
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1"><span className="truncate text-[15px] font-semibold">{account?.name || post.accountId}</span><VerifiedBadge verified={account?.verified} /></div>
                <div className="mt-1 text-xs text-slate-400">{new Date(post.createdAt).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })} · {account?.kind === 'character' ? '角色账号' : post.source === 'real' ? '微博用户' : account?.kind === 'stranger' ? '微博网友' : account?.kind === 'brand' ? '品牌账号' : '微博账号'}</div>
            </div>
            {post.accountId !== 'self' && <button type="button" aria-label={`${followed ? '取消关注' : '关注'}${account?.name || ''}`} aria-pressed={!!followed} onClick={onFollow} className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${followed ? 'border-slate-200 text-slate-500' : 'border-[#e8ac63] text-[#dd8123]'}`}>{followed ? '已关注' : '+ 关注'}</button>}
        </div>
        <button type="button" onClick={onOpen} className="mt-3 block w-full whitespace-pre-wrap break-words text-left text-[15px] leading-[1.8] text-[#282828]">{post.text}</button>
        {!!post.images?.length && <button type="button" aria-label="查看微博配图" onClick={onOpen} className={`mt-3 grid w-full gap-1 overflow-hidden ${post.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>{post.images.slice(0, 4).map((image, index) => <TokenImg key={`${post.id}-${index}`} value={image} alt="" className="aspect-square w-full object-cover" />)}</button>}
        {post.topic && <button type="button" onClick={onOpen} className="mt-2 block text-left text-[13px] text-[#579fbc]">#{post.topic}#</button>}
        <div className="mt-3 grid grid-cols-4 border-t border-slate-100 text-slate-500">
            <button type="button" aria-label="转发微博" onClick={onRepost ?? onOpen} className="flex min-h-12 items-center justify-center gap-1 text-xs"><Repeat size={21} />{formatCount(post.reposts)}</button>
            <button type="button" aria-label="查看评论" onClick={onComments ?? onOpen} className="flex min-h-12 items-center justify-center gap-1 text-xs"><ChatCircle size={21} />{formatCount(post.comments)}</button>
            <button type="button" aria-label="点赞" aria-pressed={!!liked} onClick={onLike} className={`flex min-h-12 items-center justify-center gap-1 text-xs ${liked ? 'text-[#eb7350]' : ''}`}><Heart size={21} weight={liked ? 'fill' : 'regular'} />{formatCount(post.likes)}</button>
            <button type="button" aria-label="收藏" aria-pressed={!!saved} onClick={onSave} className={`flex min-h-12 items-center justify-center gap-1 text-xs ${saved ? 'text-[#eb7350]' : ''}`}><Star size={21} weight={saved ? 'fill' : 'regular'} /></button>
        </div>
    </article>
);

const WeiboTabButton: React.FC<{ active: boolean; label: string; icon: React.ReactNode; badge?: number; onClick: () => void }> = ({ active, label, icon, badge, onClick }) => (
    <button type="button" aria-label={label} aria-pressed={active} onClick={onClick} className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 py-1 text-[11px] ${active ? 'font-bold text-slate-900' : 'text-slate-500'}`}>
        {icon}
        <span>{label}</span>
        {!!badge && <span className="absolute right-[18%] top-0 min-w-4 rounded-full bg-[#ff4d4f] px-1 text-center text-[9px] font-bold leading-4 text-white">{badge > 99 ? '99+' : badge}</span>}
    </button>
);

const WeiboApp: React.FC = () => {
    const { closeApp, openApp, userProfile, characters, apiConfig, addToast } = useOS();
    const [state, setState] = useState<WeiboState | null>(null);
    const [mode, setMode] = useState<WeiboFeedMode>('recommend');
    const [tab, setTab] = useState<WeiboTab>('home');
    const [messageTab, setMessageTab] = useState<MessageTab>('activity');
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');
    const [connected, setConnected] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [showManage, setShowManage] = useState(false);
    const [showRealConnect, setShowRealConnect] = useState(false);
    const [showCompose, setShowCompose] = useState(false);
    const [composeText, setComposeText] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [composeBusy, setComposeBusy] = useState(false);
    const [mePage, setMePage] = useState<MePage>(null);
    const [profileTab, setProfileTab] = useState<'likes' | 'saved'>('likes');
    const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
    const [commentText, setCommentText] = useState('');
    const [replyToId, setReplyToId] = useState<string | null>(null);
    const [commentBusy, setCommentBusy] = useState(false);
    const commentInputRef = useRef<HTMLInputElement>(null);
    const [composeImages, setComposeImages] = useState<string[]>([]);
    const [composeDraftId, setComposeDraftId] = useState<string | null>(null);
    const [discoverTab, setDiscoverTab] = useState<(typeof DISCOVER_TABS)[number]>('发现');
    const [quizAnswers, setQuizAnswers] = useState<number[]>([]);
    const [luckyIndex, setLuckyIndex] = useState(0);
    const [imageBusy, setImageBusy] = useState(false);

    useLocalBackHandler(() => {
        if (selectedPostId) { setSelectedPostId(null); return true; }
        if (mePage) { setMePage(null); return true; }
        if (tab === 'home') return false;
        setTab('home');
        return true;
    }, 10, true);

    useEffect(() => {
        if (tab !== 'me' && mePage) setMePage(null);
    }, [tab, mePage]);

    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const next = await readWeiboAppState();
                if (!active) return;
                setState(next);
                setMode(next.homeMode);
                setConnected(!!readWeiboConnection());
                setError('');
            } catch (cause) {
                if (active) setError(cause instanceof Error ? cause.message : '微博读取失败');
            }
        };
        void load();
        const stop = subscribeWeiboAppState(() => { void load(); });
        return () => { active = false; stop(); };
    }, []);

    useEffect(() => {
        if (!state) return;
        if (syncWeiboCharacterAccounts(state, characters) === state) return;
        void updateWeiboAppState(current => syncWeiboCharacterAccounts(current, characters))
            .then(setState).catch(() => setError('角色微博账号同步失败'));
    }, [characters, state?.accounts]);

    const selfAccount = useMemo<WeiboAccount>(() => ({
        id: 'self',
        name: userProfile?.name || '我',
        avatar: userProfile?.avatar,
        kind: 'self',
        bio: '简介：暂无简介',
    }), [userProfile?.avatar, userProfile?.name]);

    const accountsById = useMemo(() => new Map((state?.accounts || []).map(account => [account.id, account])), [state?.accounts]);
    const visiblePosts = useMemo(() => state ? weiboFeedPosts(state, mode) : [], [state, mode]);
    const myPosts = useMemo(() => (state?.posts || []).filter(post => post.accountId === 'self').sort((a, b) => b.createdAt - a.createdAt), [state?.posts]);
    const topics = useMemo(() => [...(state?.topics || [])].sort((a, b) => b.heat - a.heat).slice(0, 8), [state?.topics]);
    const followedAccounts = useMemo(() => (state?.follows || []).map(id => accountsById.get(id)).filter((account): account is WeiboAccount => !!account).slice(0, 10), [accountsById, state?.follows]);
    const searchPosts = useMemo(() => {
        const query = searchText.trim().toLowerCase();
        if (!query) return visiblePosts.slice(0, 8);
        return (state?.posts || []).filter(post => post.text.toLowerCase().includes(query) || (accountsById.get(post.accountId)?.name || '').toLowerCase().includes(query)).slice(0, 20);
    }, [accountsById, searchText, state?.posts, visiblePosts]);

    const changeMode = async (next: WeiboFeedMode) => {
        setMode(next);
        setError('');
        try {
            const saved = await updateWeiboAppState(current => ({ ...current, homeMode: next }));
            setState(saved);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '微博切换失败');
        }
    };

    const refresh = async () => {
        if (refreshing) return;
        setRefreshing(true);
        setError('');
        setShowMenu(false);
        try {
            const current = syncWeiboCharacterAccounts(await readWeiboAppState(), characters);
            const selectedIdentity = pickWeiboCharacter(current, characters);
            const chosen = selectedIdentity ? characters.find(character => character.id === selectedIdentity.id) : undefined;
            let next = appendSimulatedWeiboPosts(current, 4);
            let roleAdded = false;
            if (chosen) {
                const recent = current.posts.filter(post => post.accountId === `character:${chosen.id}`).slice(0, 5).map(post => post.text);
                const content = await generateWeiboCharacterPost(chosen, userProfile, apiConfig, recent);
                if (content) {
                    const withRole = appendWeiboCharacterPost(next, chosen, content);
                    roleAdded = withRole !== next;
                    next = withRole;
                }
            }
            let realWarning = '';
            if (readWeiboConnection()) {
                const real = await syncRealWeiboFollowing(next);
                next = real.state;
                realWarning = real.warning || '';
            }
            await saveWeiboAppState(next);
            setState(next);
            setConnected(!!readWeiboConnection());
            const roleLocation = roleAdded && chosen ? (next.follows.includes(`character:${chosen.id}`) ? '关注' : '推荐') : '';
            addToast(roleLocation ? `微博已刷新，${chosen?.name}发了新帖，去「${roleLocation}」查看` : realWarning ? `${realWarning} 推荐已更新。` : '微博已刷新', 'success');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '微博刷新失败');
        } finally {
            setRefreshing(false);
        }
    };

    const toggleFollow = async (accountId: string) => {
        try {
            const saved = await updateWeiboAppState(current => {
                const followed = current.follows.includes(accountId);
                return { ...current, follows: followed ? current.follows.filter(id => id !== accountId) : [...current.follows, accountId] };
            });
            setState(saved);
            addToast(saved.follows.includes(accountId) ? `已关注 ${accountsById.get(accountId)?.name || '该账号'}` : `已取消关注 ${accountsById.get(accountId)?.name || '该账号'}`, 'info');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '关注设置保存失败');
        }
    };

    const openCompose = (draft?: WeiboDraft) => {
        setComposeText(draft?.text || '');
        setComposeImages(draft?.images || []);
        setComposeDraftId(draft?.id || null);
        setShowCompose(true);
    };

    const openRepost = (post: WeiboPost) => {
        const author = post.accountId === 'self' ? selfAccount.name : accountsById.get(post.accountId)?.name || '微博用户';
        openCompose({ id: '', text: `转发微博 //@${author}：${post.text.slice(0, 280)}`, createdAt: Date.now() });
        setComposeDraftId(null);
        setComposeImages([]);
    };

    const addComposeImages = async (files: FileList | null) => {
        if (!files?.length || imageBusy) return;
        setImageBusy(true);
        try {
            const next = [...composeImages];
            for (const file of Array.from(files).slice(0, Math.max(0, 9 - next.length))) {
                const blob = await processImageToBlob(file, { maxWidth: 1600 });
                next.push(await putImageBlob(blob));
            }
            setComposeImages(next);
        } catch (cause) {
            addToast(cause instanceof Error ? cause.message : '图片读取失败', 'error');
        } finally { setImageBusy(false); }
    };

    const saveDraft = async () => {
        const text = composeText.trim();
        if (!text || composeBusy) return;
        setComposeBusy(true);
        try {
            const draft: WeiboDraft = { id: composeDraftId || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, ...(composeImages.length ? { images: composeImages } : {}), createdAt: Date.now() };
            const saved = await updateWeiboAppState(current => saveWeiboDraftState(current, draft));
            setState(saved);
            setComposeText(''); setComposeImages([]); setComposeDraftId(null); setShowCompose(false);
            addToast('已保存到草稿箱', 'success');
        } catch (cause) {
            addToast(cause instanceof Error ? cause.message : '草稿保存失败', 'error');
        } finally { setComposeBusy(false); }
    };

    const publish = async () => {
        const text = composeText.trim();
        if (!text || composeBusy) return;
        setComposeBusy(true);
        try {
            const post: WeiboPost = {
                id: `self-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                accountId: 'self', text, createdAt: Date.now(), source: 'simulated', likes: 0, comments: 0, reposts: 0,
                ...(composeImages.length ? { images: composeImages } : {}),
            };
            const saved = await updateWeiboAppState(current => {
                const withPost = { ...current, posts: [post, ...current.posts] };
                return composeDraftId ? removeWeiboDraftState(withPost, composeDraftId) : withPost;
            });
            setState(saved);
            setComposeText(''); setComposeImages([]); setComposeDraftId(null);
            setShowCompose(false);
            addToast('微博已发布', 'success');
        } catch (cause) {
            addToast(cause instanceof Error ? cause.message : '发布失败', 'error');
        } finally {
            setComposeBusy(false);
        }
    };

    if (!state) {
        return <div className="grid h-full w-full place-items-center bg-white text-sm text-slate-400" data-weibo-app>{error || '正在读取微博…'}</div>;
    }

    const today = todayKey();
    const selectedPost = selectedPostId ? state.posts.find(post => post.id === selectedPostId) : undefined;
    const openPost = async (postId: string) => {
        if (!state.posts.some(post => post.id === postId)) return;
        setCommentText(''); setReplyToId(null);
        setSelectedPostId(postId);
        try { setState(await updateWeiboAppState(current => recordWeiboPostView(current, postId))); }
        catch (cause) { addToast(cause instanceof Error ? cause.message : '浏览记录保存失败', 'error'); }
    };
    const submitComment = async () => {
        const text = commentText.trim();
        if (!selectedPostId || !text || commentBusy) return;
        setCommentBusy(true);
        try {
            const saved = await updateWeiboAppState(current => addWeiboComment(current, {
                id: `comment-${crypto.randomUUID()}`, postId: selectedPostId, accountId: 'self', text,
                createdAt: Date.now(), ...(replyToId ? { replyToId } : {}),
            }));
            setState(saved); setCommentText(''); setReplyToId(null);
        } catch (cause) { addToast(cause instanceof Error ? cause.message : '评论发布失败', 'error'); }
        finally { setCommentBusy(false); }
    };
    const likePost = async (postId: string) => {
        try { setState(await updateWeiboAppState(current => toggleWeiboPostLike(current, postId))); }
        catch (cause) { addToast(cause instanceof Error ? cause.message : '点赞保存失败', 'error'); }
    };
    const savePost = async (postId: string) => {
        try { setState(await updateWeiboAppState(current => toggleWeiboPostSaved(current, postId))); }
        catch (cause) { addToast(cause instanceof Error ? cause.message : '收藏保存失败', 'error'); }
    };
    const claimTask = async (taskId: string, rewardCents: number) => {
        try {
            const key = `${taskId}:${today}`;
            setState(await updateWeiboAppState(current => claimWeiboTask(current, key, rewardCents)));
            addToast(`已领取 ¥${(rewardCents / 100).toFixed(2)} 微博福利金`, 'success');
        } catch (cause) { addToast(cause instanceof Error ? cause.message : '领取失败', 'error'); }
    };
    const signIn = async () => {
        try {
            const signed = state.signedDays.includes(today);
            setState(await updateWeiboAppState(current => signWeiboDay(current, today)));
            addToast(signed ? '今天已经签到过了' : '签到成功，已领取 ¥0.10 微博福利金', 'success');
        } catch (cause) { addToast(cause instanceof Error ? cause.message : '签到失败', 'error'); }
    };
    const signTopic = async (topicId: string) => {
        try {
            setState(await updateWeiboAppState(current => signWeiboSuperTopic(current, topicId, today)));
            addToast('超话签到成功', 'success');
        } catch (cause) { addToast(cause instanceof Error ? cause.message : '超话签到失败', 'error'); }
    };
    const claimVip = async () => {
        try {
            const base = state.vipUntil && state.vipUntil > Date.now() ? state.vipUntil : Date.now();
            setState(await updateWeiboAppState(current => ({ ...current, vipUntil: base + 30 * 86_400_000 })));
            addToast('已领取 1 个月微博 VIP', 'success');
        } catch (cause) { addToast(cause instanceof Error ? cause.message : '会员领取失败', 'error'); }
    };

    const messageCount = Math.min(99, state.posts.length);

    const renderHomeHeader = () => (
        <header className="shrink-0 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="relative flex h-12 items-center justify-between px-4">
                <button type="button" aria-label="返回" onClick={closeApp} className="grid h-11 w-11 place-items-center rounded-full text-slate-700 active:bg-slate-100"><ArrowLeft size={24} /></button>
                <div className="absolute left-1/2 top-1/2 flex h-full -translate-x-1/2 -translate-y-1/2 items-center gap-6">
                    {([['recommend', '推荐'], ['following', '关注']] as const).map(([id, label]) => (
                        <button key={id} type="button" aria-pressed={mode === id} onClick={() => void changeMode(id)} className={`relative flex h-full items-center gap-0.5 text-[16px] ${mode === id ? 'font-bold text-slate-900' : 'text-slate-500'}`}>
                            {label}
                            {mode === id && <span className="absolute bottom-0 left-1/2 h-1 w-8 -translate-x-1/2 rounded-full bg-[#ff8200]" />}
                        </button>
                    ))}
                </div>
                <button type="button" aria-label="微博设置" onClick={() => setShowMenu(true)} className="grid h-11 w-11 place-items-center rounded-full text-slate-600 active:bg-slate-100"><GearSix size={25} /></button>
            </div>
        </header>
    );

    const renderHome = () => (
        <div className="bg-[#f4f4f8] pb-2">
            <div className="flex items-center justify-between gap-3 border-y border-slate-100 bg-white px-4 py-2.5">
                <button type="button" onClick={() => setShowManage(true)} className="min-h-11 rounded-full border border-slate-200 bg-[#f6f6f9] px-5 text-sm font-semibold text-slate-700">微博</button>
                <div className="flex items-center gap-2">
                    <button type="button" disabled={refreshing} onClick={() => void refresh()} aria-label="刷新微博" className="grid h-11 w-11 place-items-center rounded-full text-slate-600 disabled:opacity-50"><ArrowClockwise size={22} className={refreshing ? 'animate-spin' : ''} /></button>
                    <button type="button" onClick={() => openCompose()} className="min-h-11 rounded-full bg-[#fff4e9] px-4 text-sm font-semibold text-[#d97816]"><Plus size={16} className="mr-1 inline" />生成帖子</button>
                </div>
            </div>
            {error && <div role="alert" className="bg-[#fff6ee] px-4 py-2 text-xs text-[#aa5b24]">{error}</div>}
            {!visiblePosts.length ? <div className="bg-white px-4 py-16 text-center text-sm text-slate-500">{mode === 'following' ? '还没有关注的人，点帖子上的「关注」添加。' : '推荐内容暂时为空，点刷新看看。'}</div>
                : visiblePosts.map(post => <WeiboPostCard key={post.id} post={post} account={accountsById.get(post.accountId)} followed={state.follows.includes(post.accountId)} onFollow={() => void toggleFollow(post.accountId)} onOpen={() => void openPost(post.id)} liked={state.likedPostIds.includes(post.id)} saved={state.savedPostIds.includes(post.id)} onLike={() => void likePost(post.id)} onSave={() => void savePost(post.id)} />)}
        </div>
    );

    const renderVideo = () => {
        const videos = weiboFeedPosts(state, 'recommend').slice(0, 8);
        return <div className="grid grid-cols-2 gap-0.5 bg-[#f5f5f5]">
            {videos.map((post, index) => {
                const account = accountsById.get(post.accountId);
                return <button key={post.id} type="button" onClick={() => void openPost(post.id)} className="relative aspect-[4/5] overflow-hidden bg-slate-800 text-left">
                    {account?.avatar ? <TokenImg value={account.avatar} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" /> : <div className="absolute inset-0 bg-gradient-to-br from-[#ffb36a] via-[#eb7350] to-[#63321e]" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
                    <VideoCamera size={26} color="#fff" className="absolute left-3 top-3 drop-shadow" weight="fill" />
                    <div className="absolute inset-x-3 bottom-3 text-white"><div className="line-clamp-2 text-[12px] font-semibold leading-5">{post.text}</div><div className="mt-1 text-[10px] text-white/70">{account?.name} · {index + 1}.2万播放</div></div>
                </button>;
            })}
        </div>;
    };

    const renderDiscover = () => {
        const feed = weiboFeedPosts(state, 'recommend');
        const tabPosts = discoverTab === '星品'
            ? feed.filter(post => accountsById.get(post.accountId)?.kind === 'brand')
            : discoverTab === 'V发布'
                ? feed.filter(post => accountsById.get(post.accountId)?.verified)
                : discoverTab === '热转'
                    ? [...feed].sort((a, b) => (b.reposts || 0) - (a.reposts || 0))
                    : discoverTab === '星竞巅峰'
                        ? [...feed].sort((a, b) => (b.likes || 0) - (a.likes || 0))
                        : feed;
        const openDiscoverAction = (label: string) => {
            if (label === '微博之夜') { setDiscoverTab('热转'); return; }
            if (label === '同城') { openApp(AppID.CityHousing); return; }
            if (label === '找人') { setSearchText(''); setSearchOpen(true); return; }
            if (label === '视频') { setTab('video'); return; }
            if (label === '影像年') { setTab('me'); setMePage('album'); return; }
            if (label === '年度报告') { setTab('me'); setMePage('creator'); return; }
            setDiscoverTab('发现');
        };
        return (
        <div className="min-h-full bg-[#eef8ff] pb-4">
            <div className="bg-gradient-to-b from-[#c9efff] to-[#eef8ff] px-4 pb-3" style={{ paddingTop: 'var(--chrome-top)' }}>
                <button type="button" onClick={() => setSearchOpen(true)} className="flex h-11 w-full items-center gap-2 rounded-full bg-white px-4 text-left shadow-sm">
                    <MagnifyingGlass size={18} color="#8b98a6" weight="bold" />
                    <span className="flex-1 truncate text-[13px] text-slate-500">猜你想搜：{topics[0]?.title || '微博热搜'}</span>
                    <span className="border-l border-slate-200 pl-3 text-[13px] text-[#f08a24]">搜索</span>
                </button>
                <div className="mt-2 flex items-center justify-between px-2 text-[14px]">
                    {DISCOVER_TABS.map(label => <button key={label} type="button" aria-pressed={discoverTab === label} onClick={() => setDiscoverTab(label)} className={`relative pb-2 ${discoverTab === label ? 'font-bold text-slate-900' : 'text-slate-500'}`}>{label}{discoverTab === label && <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-[#dfa227]" />}</button>)}
                </div>
            </div>
            <section className="mx-3 rounded-2xl bg-white p-3 shadow-[0_3px_14px_rgba(15,23,42,0.04)]" aria-label="微博热搜">
                <div className="mb-2 flex items-center justify-between"><h2 className="flex items-center gap-1.5 text-[15px] font-black text-slate-800"><span className="text-[#f05a3a]">#</span>微博热搜</h2><span className="text-[10px] text-slate-400">大家都在看</span></div>
                <div className="grid grid-cols-2 gap-x-5 gap-y-1.5">
                    {topics.slice(0, 5).map((topic, index) => <div key={topic.id} className="flex min-w-0 items-center gap-2 py-0.5 text-[12px]"><span className={`w-3 shrink-0 font-black ${index < 3 ? 'text-[#d33a31]' : 'text-slate-400'}`}>{index + 1}</span><span className="min-w-0 flex-1 truncate text-slate-700">{topic.title}</span>{index === 0 && <span className="rounded bg-[#ff7426] px-1 text-[9px] font-bold text-white">热</span>}{index === 1 && <span className="rounded bg-[#ff4d6d] px-1 text-[9px] font-bold text-white">新</span>}</div>)}
                </div>
                <button type="button" onClick={() => { setSearchText(''); setSearchOpen(true); }} className="mt-2 flex w-full justify-end text-[11px] text-[#e58a2c]">更多热搜 ›</button>
            </section>
            <button type="button" onClick={() => openDiscoverAction('微博之夜')} className="mx-3 mt-3 flex h-36 w-[calc(100%-1.5rem)] overflow-hidden rounded-2xl bg-[linear-gradient(110deg,#2d241f,#75543d_48%,#e2a56e)] text-left">
                <div className="flex flex-1 flex-col justify-center px-4 text-white"><span className="text-[10px] tracking-[.2em] text-white/60">WEIBO NIGHT</span><span className="mt-1 text-xl font-black">微博之夜</span><span className="mt-1 text-[11px] text-white/70">把快乐带回家</span></div>
                <div className="grid w-28 place-items-center bg-white/10 text-3xl font-black text-white/80">街</div>
            </button>
            <div className="mt-3 flex gap-4 overflow-x-auto bg-white px-4 py-3 no-scrollbar">
                {[['微博之夜', <Star key="s" size={25} weight="duotone" />], ['同城', <MapPin key="m" size={25} weight="duotone" />], ['找人', <UserPlus key="u" size={25} weight="duotone" />], ['影像年', <ImageSquare key="i" size={25} weight="duotone" />], ['年度报告', <CalendarCheck key="c" size={25} weight="duotone" />], ['视频', <VideoCamera key="d" size={26} weight="regular" />]].map(([label, icon], index) => <button key={String(label)} type="button" onClick={() => openDiscoverAction(String(label))} className="flex w-14 shrink-0 flex-col items-center gap-1.5 text-[10px] text-slate-500"><span className={`grid h-11 w-11 place-items-center rounded-full ${['bg-[#ffd9a8] text-[#b46a13]', 'bg-[#bfe7ff] text-[#2a7fae]', 'bg-[#ffe6a8] text-[#b27a12]', 'bg-[#c6f4e3] text-[#278164]', 'bg-[#d9e7ff] text-[#3f6fb7]', 'bg-[#e7e9ee] text-[#6b7280]'][index]}`}>{icon}</span><span>{label}</span></button>)}
            </div>
            <div className="mt-3 bg-white px-4 pb-2 pt-3">
                <h2 className="mb-1 flex items-center gap-1.5 text-[16px] font-black text-slate-800"><span className="text-[#f07a35]">#</span>{discoverTab === '发现' ? '热门微博' : discoverTab}</h2>
                {tabPosts.slice(0, 5).map(post => {
                    const account = accountsById.get(post.accountId);
                    return <button key={post.id} type="button" onClick={() => void openPost(post.id)} className="flex w-full gap-3 border-b border-slate-100 py-3 text-left last:border-0">
                        <AccountAvatar account={account} name={post.accountId} className="h-8 w-8" />
                        <div className="min-w-0 flex-1"><div className="truncate text-[12px] font-semibold text-[#eb7350]">{account?.name}</div><p className="line-clamp-2 text-[13px] leading-5 text-slate-700">{post.text}</p><div className="mt-1 text-[10px] text-slate-400"><Heart size={11} className="mr-1 inline" />{formatCount(post.likes)}</div></div>
                    </button>;
                })}
            </div>
        </div>
        );
    };

    const renderMessages = () => {
        const moments = [...state.posts].sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
        return <div className="min-h-full bg-white pb-3">
            <div className="relative flex items-center gap-1 border-b border-slate-100 px-4 pb-0 pt-2">
                {([['activity', '动态'], ['messages', '消息']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={messageTab === id} onClick={() => setMessageTab(id)} className={`relative flex-1 pb-2 text-center text-[15px] ${messageTab === id ? 'font-bold text-slate-900' : 'text-slate-400'}`}>{label}{id === 'messages' && <span className="ml-1 inline-block min-w-5 rounded-full bg-[#ff4d4f] px-1.5 align-middle text-[10px] font-bold leading-4 text-white">{messageCount}</span>}{messageTab === id && <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-[#ffb800]" />}</button>)}
                <button type="button" aria-label="消息设置" onClick={() => setShowMenu(true)} className="absolute right-4 grid h-8 w-8 place-items-center text-slate-600"><GearSix size={20} /></button>
            </div>
            {messageTab === 'activity' ? <div>{moments.map(post => {
                const account = messageTab === 'activity' && post.accountId === 'self' ? selfAccount : accountsById.get(post.accountId);
                return <div key={post.id} className="border-b border-slate-100 px-4 py-3">
                    <div className="flex gap-3">
                        <AccountAvatar account={account} name={post.accountId} className="h-11 w-11" />
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1"><span className="truncate text-[14px] text-[#5c7fb3]">{account?.name || post.accountId}发微博了</span><DotsThree size={18} className="ml-auto text-slate-400" /></div>
                            <p className="mt-1 line-clamp-2 text-[13px] leading-5 text-slate-600">{post.text}</p>
                            {post.images?.length ? <div className="mt-2 flex gap-1">{post.images.slice(0, 3).map((image, index) => <TokenImg key={index} value={image} alt="" className="h-20 w-20 object-cover" />)}</div> : null}
                            <div className="mt-1.5 text-[10px] text-slate-400">{formatWeiboTime(post.createdAt)}</div>
                        </div>
                    </div>
                </div>;
            })}</div> : <div>
                {state.accounts.slice(0, 6).map((account, index) => <div key={account.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-3"><AccountAvatar account={account} className="h-11 w-11" /><div className="min-w-0 flex-1"><div className="text-[13px] font-semibold text-slate-700">{account.name}</div><div className="mt-0.5 truncate text-[12px] text-slate-400">{index % 2 === 0 ? '赞了你的微博' : '评论了你的微博'}</div></div><span className="text-[10px] text-slate-400">{index + 1}分钟前</span></div>)}
            </div>}
        </div>;
    };

    const renderMe = () => {
        const vipActive = !!state.vipUntil && state.vipUntil > Date.now();
        const profileActions: Array<[string, React.ReactNode, () => void]> = [
            ['我的相册', <ImageSquare key="a" size={26} weight="duotone" />, () => setMePage('album')],
            ['赞/收藏', <Star key="b" size={26} weight="duotone" />, () => setMePage('favorites')],
            ['浏览记录', <Clock key="c" size={26} weight="duotone" />, () => setMePage('history')],
            ['草稿箱', <Folder key="d" size={26} weight="duotone" />, () => setMePage('drafts')],
            ['我的钱包', <Wallet key="e" size={26} weight="duotone" />, () => openApp(AppID.Wallet)],
            ['微博购订单', <ShoppingBag key="f" size={26} weight="duotone" />, () => openApp(AppID.Taobao)],
            ['创作中心', <Lightbulb key="g" size={26} weight="duotone" />, () => setMePage('creator')],
            ['个性皮肤', <TShirt key="h" size={26} weight="duotone" />, () => openApp(AppID.Appearance)],
        ];
        return <div className="min-h-full bg-[#f5f5f5] pb-3">
            <div className="bg-white px-4 pb-3">
                <div className="flex items-start gap-3">
                    {userProfile?.avatar ? <TokenImg value={userProfile.avatar} alt="" className="h-16 w-16 rounded-full object-cover" /> : <span className="grid h-16 w-16 place-items-center rounded-full bg-[#f2b15c] text-2xl font-black text-white">{Array.from(userProfile?.name || '我')[0]}</span>}
                    <div className="min-w-0 flex-1"><div className="text-[19px] font-black text-slate-900">{userProfile?.name || '我'}</div><div className="mt-1 text-[11px] text-slate-400">简介：暂无简介</div></div>
                    <button type="button" aria-label="编辑个人资料" onClick={() => openApp(AppID.User)} className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] text-slate-500">编辑</button>
                </div>
                <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                    <div><div className="text-[18px] font-bold text-slate-800">{myPosts.length}</div><div className="text-[10px] text-slate-400">微博</div></div>
                    <div><div className="text-[18px] font-bold text-slate-800">{state.follows.length}</div><div className="text-[10px] text-slate-400">关注</div></div>
                    <div><div className="text-[18px] font-bold text-slate-800">0</div><div className="text-[10px] text-slate-400">粉丝</div></div>
                    <div><div className="text-[18px] font-bold text-slate-800">0</div><div className="text-[10px] text-slate-400">访客</div></div>
                </div>
            </div>
            <button type="button" onClick={() => setMePage('vip')} className="mx-3 mt-3 flex w-[calc(100%-1.5rem)] items-center justify-between overflow-hidden rounded-xl bg-[linear-gradient(115deg,#b01d24,#e6433b)] px-3 py-2.5 text-left text-white">
                <div><div className="text-[14px] font-black">{vipActive ? '微博 VIP 已开通' : '领取1个月VIP'}</div><div className="mt-0.5 text-[10px] text-white/75">{vipActive ? `有效期至 ${new Date(state.vipUntil!).toLocaleDateString('zh-CN')}` : 'VIP叠加15GB流量'}</div></div>
                <span className="rounded-full bg-[#ffe7c8] px-3 py-1 text-[11px] font-black text-[#a73b20]">{vipActive ? '会员中心' : '领会员'}</span>
            </button>
            <div className="mt-3 grid grid-cols-4 gap-y-5 bg-white px-3 py-4">
                {profileActions.map(([label, icon, action]) => <button key={label} type="button" onClick={action} className="flex flex-col items-center gap-1.5 text-[11px] text-slate-600"><span className="text-slate-500">{icon}</span><span>{label}</span></button>)}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 bg-white px-3 py-3">
                {([
                    ['任务中心', '今日待领0.05元', () => setMePage('tasks')],
                    ['年终贺岁答...', '瓜分10万奖池', () => setMePage('quiz')],
                    ['每日签到', state.signedDays.includes(today) ? '今日已签到' : '今日待领0.1元', () => setMePage('signin')],
                    ['寻找小确幸', '美好一天寻找开始~', () => setMePage('lucky')],
                ] as Array<[string, string, () => void]>).map(([title, subtitle, action]) => <button key={title} type="button" onClick={action} className="flex items-center gap-3 rounded-xl bg-[#fff8ef] p-2.5 text-left"><span className="text-xl">✦</span><span className="min-w-0"><span className="block truncate text-[12px] font-bold text-slate-700">{title}</span><span className="mt-0.5 block truncate text-[10px] text-[#d58a3d]">{subtitle}</span></span></button>)}
            </div>
            <button type="button" onClick={() => openApp(AppID.Wallet)} className="mt-2.5 block w-full bg-white px-4 py-3 text-left">
                <span className="flex items-center justify-between"><span className="text-[14px] font-bold text-slate-800">我的钱包</span><span className="text-[11px] text-slate-400">查看详情 ›</span></span>
                <span className="mt-3 grid grid-cols-3 gap-3">
                    <span><b className="block text-[18px] font-black text-slate-800">¥{(state.rewardCents / 100).toFixed(2)}</b><small className="text-[10px] text-slate-400">微博福利金</small></span>
                    <span><b className="block text-[14px] font-black text-slate-800">{state.signedDays.length} 天</b><small className="text-[10px] text-slate-400">累计签到</small></span>
                    <span><b className="block text-[14px] font-black text-slate-800">{state.drafts.length} 篇</b><small className="text-[10px] text-slate-400">草稿箱</small></span>
                </span>
            </button>
            <button type="button" onClick={() => setMePage('super')} className="mt-2.5 flex w-full items-center justify-between bg-white px-4 py-3 text-left"><span className="text-[14px] font-bold text-slate-800">超话社区</span><span className="text-[11px] text-[#d58a3d]">立即签到 ›</span></button>
        </div>;
    };

    const renderMePage = () => {
        const page = (title: string, content: React.ReactNode) => <div className="min-h-full bg-[#f5f5f5] pb-8" style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-slate-100 bg-white px-2"><button type="button" aria-label="返回我的" onClick={() => setMePage(null)} className="grid h-10 w-10 place-items-center rounded-full text-slate-700"><ArrowLeft size={20} /></button><h1 className="text-[16px] font-bold text-slate-900">{title}</h1></div>
            <div className="p-3">{content}</div>
        </div>;
        const empty = (text: string, actionLabel: string, action: () => void) => <div className="rounded-2xl bg-white px-5 py-10 text-center shadow-sm"><p className="text-sm text-slate-500">{text}</p><button type="button" onClick={action} className="mt-4 rounded-full bg-[#ff8200] px-5 py-2 text-sm font-semibold text-white">{actionLabel}</button></div>;
        const renderPosts = (posts: WeiboPost[], emptyText: string, actionLabel: string, action: () => void) => posts.length
            ? <div className="space-y-2">{posts.map(post => <WeiboPostCard key={post.id} post={post} account={post.accountId === 'self' ? selfAccount : accountsById.get(post.accountId)} onOpen={() => void openPost(post.id)} liked={state.likedPostIds.includes(post.id)} saved={state.savedPostIds.includes(post.id)} onLike={() => void likePost(post.id)} onSave={() => void savePost(post.id)} />)}</div>
            : empty(emptyText, actionLabel, action);

        if (mePage === 'album') {
            const images = myPosts.flatMap(post => (post.images || []).map(image => ({ image, postId: post.id })));
            return page('我的相册', <>
                <div className="mb-3 flex items-center justify-between"><span className="text-xs text-slate-500">共 {images.length} 张图片</span><button type="button" onClick={() => openCompose()} className="rounded-full bg-[#fff1e7] px-3 py-1.5 text-xs font-semibold text-[#c75b27]">发带图微博</button></div>
                {images.length ? <div className="grid grid-cols-3 gap-2">{images.map(({ image, postId }, index) => <button key={`${postId}-${index}`} type="button" onClick={() => void openPost(postId)} className="aspect-square overflow-hidden rounded-xl bg-white"><TokenImg value={image} alt="" className="h-full w-full object-cover" /></button>)}</div>
                    : empty('相册里还没有图片，发布一条带图微博就会出现在这里。', '去发布', () => openCompose())}
            </>);
        }
        if (mePage === 'favorites') {
            const posts = profileTab === 'likes' ? state.posts.filter(post => state.likedPostIds.includes(post.id)) : state.posts.filter(post => state.savedPostIds.includes(post.id));
            return page('赞 / 收藏', <>
                <div className="mb-3 grid grid-cols-2 rounded-xl bg-white p-1"><button type="button" aria-pressed={profileTab === 'likes'} onClick={() => setProfileTab('likes')} className={`rounded-lg py-2 text-sm ${profileTab === 'likes' ? 'bg-[#fff1e7] font-semibold text-[#eb7350]' : 'text-slate-500'}`}>赞过 {state.likedPostIds.length}</button><button type="button" aria-pressed={profileTab === 'saved'} onClick={() => setProfileTab('saved')} className={`rounded-lg py-2 text-sm ${profileTab === 'saved' ? 'bg-[#fff1e7] font-semibold text-[#eb7350]' : 'text-slate-500'}`}>收藏 {state.savedPostIds.length}</button></div>
                {renderPosts(posts, profileTab === 'likes' ? '还没有赞过的微博，去首页给喜欢的微博点个赞吧。' : '还没有收藏微博，点微博下方的收藏就能留在这里。', '去首页看看', () => { setMePage(null); setTab('home'); })}
            </>);
        }
        if (mePage === 'history') {
            const posts = state.historyPostIds.map(id => state.posts.find(post => post.id === id)).filter((post): post is WeiboPost => !!post);
            return page('浏览记录', <>
                <div className="mb-3 flex items-center justify-between"><span className="text-xs text-slate-500">最近看过 {posts.length} 条</span>{posts.length > 0 && <button type="button" onClick={() => void updateWeiboAppState(current => ({ ...current, historyPostIds: [] })).then(setState)} className="text-xs text-[#c75b27]">清空记录</button>}</div>
                {renderPosts(posts, '还没有浏览记录，打开任意微博正文就会记录在这里。', '去首页看看', () => { setMePage(null); setTab('home'); })}
            </>);
        }
        if (mePage === 'drafts') {
            return page('草稿箱', state.drafts.length ? <div className="space-y-2">{state.drafts.map(draft => <div key={draft.id} className="rounded-2xl bg-white p-4 shadow-sm">
                <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{draft.text}</p>
                {draft.images?.length ? <div className="mt-2 flex gap-2">{draft.images.slice(0, 4).map((image, index) => <TokenImg key={index} value={image} alt="" className="h-16 w-16 rounded-lg object-cover" />)}</div> : null}
                <div className="mt-2 text-[10px] text-slate-400">{formatWeiboTime(draft.createdAt)}</div>
                <div className="mt-3 flex gap-2"><button type="button" onClick={() => { setMePage(null); openCompose(draft); }} className="flex-1 rounded-xl bg-[#ff8200] py-2 text-xs font-semibold text-white">继续编辑</button><button type="button" onClick={() => void updateWeiboAppState(current => removeWeiboDraftState(current, draft.id)).then(setState)} className="rounded-xl bg-slate-100 px-4 py-2 text-xs text-slate-500">删除</button></div>
            </div>)}</div> : empty('草稿箱是空的，写作时可以先存草稿。', '写一条微博', () => openCompose()));
        }
        if (mePage === 'creator') {
            const totalLikes = myPosts.reduce((sum, post) => sum + (post.likes || 0), 0);
            const totalComments = myPosts.reduce((sum, post) => sum + (post.comments || 0), 0);
            return page('创作中心', <>
                <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white p-4 text-center shadow-sm"><div><b className="block text-2xl text-slate-800">{myPosts.length}</b><span className="text-[11px] text-slate-400">微博</span></div><div><b className="block text-2xl text-slate-800">{totalLikes}</b><span className="text-[11px] text-slate-400">获赞</span></div><div><b className="block text-2xl text-slate-800">{totalComments}</b><span className="text-[11px] text-slate-400">评论</span></div></div>
                <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => openCompose()} className="rounded-xl bg-[#ff8200] py-2.5 text-sm font-semibold text-white">发布新微博</button><button type="button" onClick={() => setMePage('drafts')} className="rounded-xl bg-white py-2.5 text-sm font-semibold text-slate-600">草稿箱 {state.drafts.length}</button></div>
                <div className="mt-3">{renderPosts(myPosts, '还没有发布微博，写下第一条吧。', '写微博', () => openCompose())}</div>
            </>);
        }
        if (mePage === 'tasks') {
            const tasks = [
                { id: 'publish', title: '发布一条微博', reward: 5, done: myPosts.length > 0, action: () => openCompose() },
                { id: 'like', title: '给一条微博点赞', reward: 2, done: state.likedPostIds.length > 0, action: () => { setMePage(null); setTab('home'); } },
                { id: 'browse', title: '打开一条微博正文', reward: 3, done: state.historyPostIds.length > 0, action: () => { setMePage(null); setTab('home'); } },
                { id: 'signin', title: '完成每日签到', reward: 5, done: state.signedDays.includes(today), action: () => setMePage('signin') },
            ];
            return page('任务中心', <>
                <div className="rounded-2xl bg-[#fff8ef] p-4"><div className="text-xs text-[#a36a2d]">微博福利金</div><div className="mt-1 text-2xl font-black text-[#b15c1e]">¥{(state.rewardCents / 100).toFixed(2)}</div><p className="mt-1 text-[11px] text-[#b9834c]">完成任务后可领取；每天可重复完成每日任务。</p></div>
                <div className="mt-3 space-y-2">{tasks.map(task => {
                    const claimed = state.claimedTaskIds.includes(`${task.id}:${today}`);
                    return <div key={task.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm"><div className="min-w-0 flex-1"><div className="text-sm font-semibold text-slate-700">{task.title}</div><div className="mt-1 text-[11px] text-slate-400">{task.done ? '已完成' : '进行中'} · 奖励 ¥{(task.reward / 100).toFixed(2)}</div></div>{claimed ? <span className="text-xs text-slate-400">今日已领</span> : task.done ? <button type="button" onClick={() => void claimTask(task.id, task.reward)} className="rounded-full bg-[#ff8200] px-3 py-1.5 text-xs font-semibold text-white">领取</button> : <button type="button" onClick={task.action} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600">去完成</button>}</div>;
                })}</div>
            </>);
        }
        if (mePage === 'signin') {
            const signed = state.signedDays.includes(today);
            return page('每日签到', <>
                <div className="rounded-2xl bg-[linear-gradient(130deg,#fff1db,#ffe1bc)] p-5 text-center"><div className="text-sm text-[#a66626]">连续签到累积福利金</div><div className="mt-2 text-3xl font-black text-[#b4531e]">¥{(state.rewardCents / 100).toFixed(2)}</div><div className="mt-2 text-xs text-[#b27a45]">已签到 {state.signedDays.length} 天</div></div>
                <div className="mt-3 grid grid-cols-7 gap-1">{Array.from({ length: 7 }, (_, index) => new Date(Date.now() - (6 - index) * 86_400_000).toLocaleDateString('sv-SE')).map(day => <div key={day} className={`rounded-xl py-3 text-center text-[10px] ${state.signedDays.includes(day) ? 'bg-[#ffedd8] text-[#b4531e]' : 'bg-white text-slate-400'}`}><span className="block">{day.slice(-2)}</span><span className="mt-1 block">{state.signedDays.includes(day) ? '✓' : '·'}</span></div>)}</div>
                <button type="button" onClick={() => void signIn()} disabled={signed} className="mt-4 w-full rounded-2xl bg-[#ff8200] py-3 text-sm font-bold text-white disabled:bg-slate-300">{signed ? '今天已签到' : '签到领 ¥0.10'}</button>
            </>);
        }
        if (mePage === 'lucky') {
            return page('寻找小确幸', <>
                <div className="rounded-3xl bg-[linear-gradient(145deg,#fff3df,#ffd9ad)] p-6 text-center"><div className="text-4xl">✦</div><p className="mt-4 text-lg font-semibold leading-8 text-[#7d421c]">{WEIBO_LUCKY_LINES[luckyIndex % WEIBO_LUCKY_LINES.length]}</p><button type="button" onClick={() => setLuckyIndex(index => (index + 1) % WEIBO_LUCKY_LINES.length)} className="mt-4 rounded-full bg-white/70 px-4 py-2 text-xs font-semibold text-[#a75125]">换一个</button></div>
                <button type="button" onClick={() => { const line = WEIBO_LUCKY_LINES[luckyIndex % WEIBO_LUCKY_LINES.length]; openCompose(); setComposeText(line); }} className="mt-3 w-full rounded-xl bg-white py-3 text-sm font-semibold text-slate-600">把这句话发成微博</button>
            </>);
        }
        if (mePage === 'super') {
            return page('超话社区', <div className="space-y-2">{topics.map(topic => {
                const signed = state.superTopicSignIns[topic.id]?.includes(today);
                return <div key={topic.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm"><div className="min-w-0 flex-1"><div className="text-sm font-bold text-slate-700">#{topic.title}#</div><div className="mt-1 text-[11px] text-slate-400">{formatCount(topic.heat)} 热度</div></div><button type="button" onClick={() => { setSearchText(topic.title); setSearchOpen(true); }} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600">进入</button><button type="button" disabled={signed} onClick={() => void signTopic(topic.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${signed ? 'bg-slate-100 text-slate-400' : 'bg-[#ff8200] text-white'}`}>{signed ? '已签到' : '签到'}</button></div>;
            })}</div>);
        }
        if (mePage === 'quiz') {
            const complete = quizAnswers.length === WEIBO_QUIZ.length;
            return page('年终贺岁答', complete ? <div className="rounded-2xl bg-white p-6 text-center shadow-sm"><div className="text-4xl">🎉</div><h2 className="mt-3 text-lg font-bold text-slate-800">你的年终关键词已生成</h2><p className="mt-2 text-sm leading-7 text-slate-500">{WEIBO_QUIZ[quizAnswers[0] ?? 0]?.options[quizAnswers[0] ?? 0]} · {WEIBO_QUIZ[1]?.options[quizAnswers[1] ?? 0]} · {WEIBO_QUIZ[2]?.options[quizAnswers[2] ?? 0]}</p><button type="button" onClick={() => setQuizAnswers([])} className="mt-4 rounded-full bg-[#ff8200] px-5 py-2 text-sm font-semibold text-white">再答一次</button></div> : <div className="space-y-3">{WEIBO_QUIZ.map((item, index) => <div key={item.question} className="rounded-2xl bg-white p-4 shadow-sm"><div className="text-sm font-semibold text-slate-700">{index + 1}. {item.question}</div><div className="mt-3 grid gap-2">{item.options.map((option, optionIndex) => <button key={option} type="button" onClick={() => setQuizAnswers(current => { const next = [...current]; next[index] = optionIndex; return next; })} className={`rounded-xl px-3 py-2 text-left text-sm ${quizAnswers[index] === optionIndex ? 'bg-[#fff0dc] font-semibold text-[#b4531e]' : 'bg-slate-50 text-slate-600'}`}>{option}</button>)}</div></div>)}</div>);
        }
        if (mePage === 'vip') {
            const active = !!state.vipUntil && state.vipUntil > Date.now();
            return page('微博会员', <>
                <div className="rounded-2xl bg-[linear-gradient(120deg,#9e1822,#e34a3f)] p-5 text-white"><div className="text-sm text-white/75">微博 VIP</div><div className="mt-1 text-2xl font-black">{active ? '会员已开通' : '领取1个月VIP'}</div><p className="mt-2 text-xs text-white/80">{active ? `有效期至 ${new Date(state.vipUntil!).toLocaleDateString('zh-CN')}` : 'VIP叠加15GB流量'}</p></div>
                <button type="button" onClick={() => void claimVip()} className="mt-4 w-full rounded-2xl bg-[#ff8200] py-3 text-sm font-bold text-white">{active ? '再领取1个月' : '立即领取1个月'}</button>
            </>);
        }
        return null;
    };

    return (
        <div className="relative flex h-full w-full flex-col overflow-hidden bg-white" data-weibo-app>
            {tab === 'home' && renderHomeHeader()}
            {tab === 'video' && <header className="flex h-12 shrink-0 items-center justify-between bg-white px-4" style={{ paddingTop: 'var(--chrome-top)', boxSizing: 'content-box' }}><span className="text-[17px] font-black">视频</span><button type="button" aria-label="视频搜索" onClick={() => setSearchOpen(true)} className="text-slate-600"><MagnifyingGlass size={21} /></button></header>}
            {tab === 'messages' && <header className="shrink-0 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}><div className="h-2" /></header>}
            {tab === 'me' && !mePage && <header className="shrink-0 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}><div className="flex h-11 items-center justify-end gap-4 px-4 text-slate-600"><button type="button" aria-label="添加好友" onClick={() => setShowManage(true)}><UserPlus size={21} /></button><button type="button" aria-label="扫一扫" onClick={() => setShowRealConnect(true)}><QrCode size={21} /></button><button type="button" aria-label="微博设置" onClick={() => setShowMenu(true)}><GearSix size={21} /></button></div></header>}
            <div className={`min-h-0 flex-1 overflow-y-auto ${tab === 'discover' ? 'bg-[#eef8ff]' : 'bg-[#f5f5f5]'} no-scrollbar`}>
                {tab === 'home' && renderHome()}
                {tab === 'video' && renderVideo()}
                {tab === 'discover' && renderDiscover()}
                {tab === 'messages' && renderMessages()}
                {tab === 'me' && (mePage ? renderMePage() : renderMe())}
            </div>
            <nav className="grid shrink-0 grid-cols-4 border-t border-slate-200 bg-white pt-1" style={{ paddingBottom: 'var(--safe-bottom)' }} aria-label="微博导航">
                <WeiboTabButton active={tab === 'home'} label="首页" icon={<House size={23} weight={tab === 'home' ? 'fill' : 'regular'} />} onClick={() => setTab('home')} />
                <WeiboTabButton active={tab === 'discover'} label="发现" icon={<Compass size={23} weight={tab === 'discover' ? 'fill' : 'regular'} />} onClick={() => setTab('discover')} />
                <WeiboTabButton active={tab === 'messages'} label="消息" icon={<EnvelopeSimple size={23} weight={tab === 'messages' ? 'fill' : 'regular'} />} onClick={() => setTab('messages')} />
                <WeiboTabButton active={tab === 'me'} label="我" icon={<User size={23} weight={tab === 'me' ? 'fill' : 'regular'} />} onClick={() => setTab('me')} />
            </nav>

            <Modal isOpen={showMenu} title="微博菜单" onClose={() => setShowMenu(false)}>
                <div className="space-y-2">
                    <p className="px-1 text-[11px] leading-5 text-slate-500">关注、真实账号连接和微博数据都与朋友圈分开管理。</p>
                    <button type="button" onClick={() => { setShowMenu(false); setShowManage(true); }} className="w-full rounded-2xl bg-[#fff5f0] px-4 py-3 text-left text-sm font-bold text-[#c2572c]">关注管理</button>
                    <button type="button" onClick={() => { setShowMenu(false); setShowRealConnect(true); }} className="w-full rounded-2xl bg-[#fff5f0] px-4 py-3 text-left text-sm font-bold text-[#c2572c]">{connected ? '真实微博已连接 · 查看 / 重新连接' : '连接真实微博账号'}</button>
                    <button type="button" disabled={refreshing} onClick={() => void refresh()} className="flex w-full items-center justify-between rounded-2xl bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-600 disabled:opacity-50"><span>刷新微博</span><ArrowClockwise size={17} className={refreshing ? 'animate-spin' : ''} /></button>
                    <button type="button" onClick={() => { setShowMenu(false); closeApp(); }} className="w-full rounded-2xl bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-600">返回桌面</button>
                </div>
            </Modal>

            <Modal isOpen={showCompose} title={composeDraftId ? '编辑草稿' : '发微博'} onClose={() => { if (!composeBusy) setShowCompose(false); }}>
                <div className="space-y-3">
                    <textarea value={composeText} onChange={event => setComposeText(event.target.value)} placeholder="分享新鲜事..." className="min-h-32 w-full resize-none rounded-2xl border border-slate-200 p-3 text-sm leading-6 outline-none focus:border-[#ff8200]" />
                    {composeImages.length > 0 && <div className="grid grid-cols-3 gap-2">{composeImages.map((image, index) => <div key={`${image.slice(-12)}-${index}`} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100"><TokenImg value={image} alt="" className="h-full w-full object-cover" /><button type="button" aria-label="移除图片" onClick={() => setComposeImages(current => current.filter((_, itemIndex) => itemIndex !== index))} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-xs text-white">✕</button></div>)}</div>}
                    <div className="flex items-center gap-2">
                        <label htmlFor="weibo-compose-images" className="cursor-pointer rounded-full bg-[#fff1e7] px-3 py-2 text-xs font-semibold text-[#c75b27]">{imageBusy ? '正在处理图片…' : `添加图片${composeImages.length ? ` (${composeImages.length}/9)` : ''}`}</label>
                        <input id="weibo-compose-images" type="file" accept="image/*" multiple disabled={imageBusy || composeImages.length >= 9} onChange={event => { void addComposeImages(event.target.files); event.currentTarget.value = ''; }} className="sr-only" />
                        <span className="text-[10px] text-slate-400">最多 9 张</span>
                    </div>
                    <div className="flex gap-2"><button type="button" disabled={composeBusy || !composeText.trim()} onClick={() => void saveDraft()} className="rounded-2xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-600 disabled:opacity-40">存草稿</button><button type="button" disabled={composeBusy || !composeText.trim()} onClick={() => void publish()} className="flex-1 rounded-2xl bg-[#ff8200] px-4 py-3 text-sm font-bold text-white disabled:opacity-40">{composeBusy ? '正在发布…' : '发布'}</button></div>
                </div>
            </Modal>

            {selectedPost && <section className="absolute inset-0 z-30 flex flex-col bg-[#f4f4f8]" aria-label="微博正文">
                <header className="shrink-0 border-b border-slate-100 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}><div className="relative flex h-14 items-center px-3"><button type="button" aria-label="返回微博首页" onClick={() => setSelectedPostId(null)} className="grid h-11 w-11 place-items-center rounded-full"><ArrowLeft size={25} /></button><h1 className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2 text-base font-bold text-slate-900"><Sparkle size={16} className="text-[#579fbc]" />微博正文<Sparkle size={16} className="text-[#579fbc]" /></h1></div></header>
                <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
                    <WeiboPostCard post={selectedPost} account={selectedPost.accountId === 'self' ? selfAccount : accountsById.get(selectedPost.accountId)} followed={state.follows.includes(selectedPost.accountId)} onFollow={() => void toggleFollow(selectedPost.accountId)} onRepost={() => openRepost(selectedPost)} onComments={() => { commentInputRef.current?.focus(); commentInputRef.current?.scrollIntoView({ block: 'center' }); }} liked={state.likedPostIds.includes(selectedPost.id)} saved={state.savedPostIds.includes(selectedPost.id)} onLike={() => void likePost(selectedPost.id)} onSave={() => void savePost(selectedPost.id)} />
                    <div className="mt-2 bg-white px-4 py-4"><div className="flex items-center justify-between border-b border-slate-100 pb-3"><h2 className="font-semibold">评论</h2><span className="text-xs text-slate-500">本机 {state.comments.filter(comment => comment.postId === selectedPost.id).length} 条</span></div>
                        {state.comments.filter(comment => comment.postId === selectedPost.id).map(comment => {
                            const author = comment.accountId === 'self' ? selfAccount : accountsById.get(comment.accountId);
                            const parent = state.comments.find(item => item.id === comment.replyToId);
                            const recipient = parent?.accountId === 'self' ? selfAccount.name : parent && accountsById.get(parent.accountId)?.name;
                            return <div key={comment.id} className="flex gap-3 border-b border-slate-100 py-4"><AccountAvatar account={author} className="h-10 w-10" /><div className="min-w-0 flex-1"><div className="text-sm font-semibold text-slate-600">{author?.name || '微博用户'}</div><p className="mt-1 break-words text-[14px] leading-6 text-slate-800">{recipient ? <span className="text-[#579fbc]">回复 {recipient}： </span> : null}{comment.text}</p><div className="mt-2 flex items-center gap-4 text-xs text-slate-400"><span>{formatWeiboTime(comment.createdAt)}</span><button type="button" onClick={() => { setReplyToId(comment.id); setCommentText(''); }} className="min-h-9 text-[#579fbc]">回复</button></div></div></div>;
                        })}
                        {!state.comments.some(comment => comment.postId === selectedPost.id) && <p className="py-7 text-center text-sm text-slate-400">还没有可查看的评论，来写第一条吧</p>}
                    </div>
                </div>
                <div className="shrink-0 border-t border-slate-100 bg-white px-3 pt-2" style={{ paddingBottom: 'var(--safe-bottom)' }}>
                    {replyToId && <div className="flex items-center justify-between px-2 py-1 text-xs text-slate-500"><span>正在回复 {state.comments.find(item => item.id === replyToId)?.accountId === 'self' ? selfAccount.name : accountsById.get(state.comments.find(item => item.id === replyToId)?.accountId || '')?.name || '微博用户'}</span><button type="button" onClick={() => setReplyToId(null)} className="min-h-8 text-[#579fbc]">取消</button></div>}
                    <form onSubmit={event => { event.preventDefault(); void submitComment(); }} className="flex items-center gap-2"><input ref={commentInputRef} value={commentText} onChange={event => setCommentText(event.target.value)} maxLength={600} aria-label="写评论" placeholder="写评论…" className="min-h-11 min-w-0 flex-1 rounded-full bg-[#f4f4f8] px-4 text-sm outline-none focus:ring-2 focus:ring-[#e8ac63]" /><button type="submit" disabled={!commentText.trim() || commentBusy} aria-label="发送评论" className="grid h-11 w-11 place-items-center text-[#e69a4b] disabled:opacity-40"><ArrowLeft size={23} className="rotate-180" /></button></form>
                </div>
            </section>}

            <Modal isOpen={searchOpen} title="微博搜索" onClose={() => setSearchOpen(false)}>
                <div className="space-y-3">
                    <div className="flex h-10 items-center gap-2 rounded-full border border-slate-200 px-3"><MagnifyingGlass size={17} className="text-slate-400" /><input value={searchText} onChange={event => setSearchText(event.target.value)} placeholder="搜索微博内容或账号" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></div>
                    <div className="max-h-[48vh] overflow-y-auto">
                        {searchPosts.map(post => <button key={post.id} type="button" onClick={() => { setSearchOpen(false); void openPost(post.id); }} className="flex w-full gap-3 border-b border-slate-100 py-3 text-left"><AccountAvatar account={post.accountId === 'self' ? selfAccount : accountsById.get(post.accountId)} className="h-8 w-8" /><span className="min-w-0 flex-1"><span className="block text-[12px] font-semibold text-[#eb7350]">{post.accountId === 'self' ? selfAccount.name : accountsById.get(post.accountId)?.name}</span><span className="line-clamp-2 block text-[13px] leading-5 text-slate-600">{post.text}</span></span></button>)}
                        {!searchPosts.length && <p className="py-8 text-center text-xs text-slate-400">没有找到相关微博</p>}
                    </div>
                </div>
            </Modal>

            <Modal isOpen={showManage} title="微博关注管理" onClose={() => setShowManage(false)}>
                <div className="space-y-3">
                    <p className="text-[11px] leading-5 text-slate-500">这里只管理微博自己的关注，不会同步微信朋友圈好友，也不会读取朋友圈内容。</p>
                    <button type="button" onClick={() => { setShowManage(false); setShowRealConnect(true); }} className="w-full rounded-2xl border border-[#f0c8c5] bg-[#fff5f4] px-3 py-2.5 text-left text-[11px] font-bold text-[#a4423d] active:bg-[#ffeceb]">
                        {connected ? '真实微博已连接 · 查看 / 重新连接' : '连接真实微博账号'}
                        <span className="mt-0.5 block text-[10px] font-normal text-[#c37873]">连接后，刷新微博会同步真实关注流；推荐流仍保持独立。</span>
                    </button>
                    <div className="max-h-[54vh] space-y-2 overflow-y-auto pr-1">
                        {state.accounts.map(account => {
                            const followed = state.follows.includes(account.id);
                            return <div key={account.id} className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-2.5">
                                <AccountAvatar account={account} className="h-9 w-9" />
                                <div className="min-w-0 flex-1"><div className="truncate text-xs font-bold text-slate-700">{account.name}</div><div className="truncate text-[10px] text-slate-400">{account.bio || (account.kind === 'character' ? '角色账号' : account.verified ? '认证账号' : '微博用户')}</div></div>
                                <button type="button" aria-pressed={followed} onClick={() => void toggleFollow(account.id)} className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${followed ? 'bg-slate-200 text-slate-500' : 'bg-[#ff8200] text-white'}`}>{followed ? '已关注' : '关注'}</button>
                            </div>;
                        })}
                    </div>
                    <p className="text-[10px] leading-5 text-slate-400">{connected ? '刷新微博时也会同步你真实微博账号的关注名单。' : '当前使用微博内置账号与内容；连接真实微博后会同步真实关注流。'}</p>
                </div>
            </Modal>

            <Modal isOpen={showRealConnect} title="真实微博账号" onClose={() => { setShowRealConnect(false); if (readWeiboConnection()) void refresh(); }}>
                <div className="max-h-[68vh] overflow-y-auto pr-1">
                    <div className="friend-feed" data-theme="weibo" style={{ height: 'auto', minHeight: 0, paddingTop: 0, paddingBottom: 0, background: 'transparent' }}>
                        <FriendFeedWeiboConnection circleId={PUBLIC_FRIEND_FEED} />
                    </div>
                </div>
            </Modal>
        </div>
    );
};

export default WeiboApp;
