import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowClockwise, Camera, CaretLeft, ChatCircle, ImageSquare } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { useBlobRefUrl } from '../utils/blobRef';
import {
    commentOnFriendPost, ensurePublicFriendFeed, emptyFriendFeed, publishFriendPost, readFriendFeed, subscribeFriendFeed, PUBLIC_FRIEND_FEED,
    type FriendFeedState, type FriendPost,
} from '../utils/friendFeed';
import { resolveFriendFeedSettings } from '../utils/friendFeedSettings';
import { friendPostImages } from '../utils/friendFeedImages';
import FriendFeedImages from './FriendFeedImages';
import FriendFeedCoverEditor from './FriendFeedCover';
import { useFriendFeedPullRefresh } from './useFriendFeedPullRefresh';
import { filterWeChatFriendMoments } from '../utils/wechatMomentsVisibility';
import './friendFeed.css';

type StatusTone = 'light' | 'dark';

function formatMomentTime(timestamp: number): string {
    if (!timestamp) return '';
    const diff = Math.max(0, Date.now() - timestamp);
    if (diff < 60_000) return '刚刚';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
    if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}天前`;
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
}

const MomentAvatar: React.FC<{ value?: string; name: string; size?: 'sm' | 'md' | 'lg'; className?: string }> = ({ value, name, size = 'sm', className = '' }) => {
    const cls = size === 'lg' ? 'h-16 w-16 rounded-xl' : size === 'md' ? 'h-12 w-12 rounded-lg' : 'h-10 w-10 rounded-md';
    if (value) return <TokenImg value={value} className={`${cls} block shrink-0 object-cover ${className}`} alt="" />;
    return <span className={`${cls} shrink-0 flex items-center justify-center bg-[#5c8f6b] text-white ${className}`} aria-hidden="true">
        <span className={size === 'lg' ? 'text-xl' : size === 'md' ? 'text-lg' : 'text-base'}>{Array.from(name || '友')[0]}</span>
    </span>;
};

interface WeChatMomentsProps {
    onBack: () => void;
    onStatusToneChange?: (tone: StatusTone) => void;
}

const WeChatMoments: React.FC<WeChatMomentsProps> = ({ onBack, onStatusToneChange }) => {
    const { userProfile, characters, apiConfig, realtimeConfig } = useOS();
    const [feed, setFeed] = useState<FriendFeedState>(() => emptyFriendFeed());
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState('');
    const [limit, setLimit] = useState(12);
    const [composeOpen, setComposeOpen] = useState(false);
    const [composeText, setComposeText] = useState('');
    const [posting, setPosting] = useState(false);
    const [composeError, setComposeError] = useState('');
    const [commentTargetId, setCommentTargetId] = useState<string | null>(null);
    const [commentText, setCommentText] = useState('');
    const [commenting, setCommenting] = useState(false);
    const [commentError, setCommentError] = useState('');
    const [coverEditorOpen, setCoverEditorOpen] = useState(false);
    const [coverBusy, setCoverBusy] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [refreshStatus, setRefreshStatus] = useState('');
    const alive = useRef(true);
    const loadVersion = useRef(0);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const composeRef = useRef<HTMLTextAreaElement>(null);
    const commentRef = useRef<HTMLTextAreaElement>(null);
    const toneRef = useRef<StatusTone>('light');
    const refreshRunning = useRef(false);
    const weiboRefreshRunning = useRef(false);
    const loadFeed = async (options?: { keepError?: boolean }) => {
        const version = ++loadVersion.current;
        try {
            const next = await readFriendFeed();
            if (alive.current && version === loadVersion.current) {
                setFeed(next);
                setLoaded(true);
                if (!options?.keepError) setError('');
            }
        } catch (cause) {
            if (alive.current && version === loadVersion.current) {
                setError(cause instanceof Error ? cause.message : '朋友圈读取失败');
            }
        }
    };

    useEffect(() => {
        alive.current = true;
        setError('');
        void ensurePublicFriendFeed().then(() => loadFeed()).catch(cause => {
            if (alive.current) setError(cause instanceof Error ? cause.message : '朋友圈读取失败');
        });
        const stop = subscribeFriendFeed(() => void loadFeed({ keepError: true }));
        return () => {
            alive.current = false;
            loadVersion.current++;
            stop();
        };
    }, []);

    useEffect(() => {
        if (!composeOpen) return;
        const timer = window.setTimeout(() => composeRef.current?.focus(), 80);
        return () => window.clearTimeout(timer);
    }, [composeOpen]);

    useEffect(() => {
        if (!commentTargetId) return;
        const timer = window.setTimeout(() => commentRef.current?.focus(), 80);
        return () => window.clearTimeout(timer);
    }, [commentTargetId]);

    const settings = useMemo(() => resolveFriendFeedSettings(feed.settings), [feed.settings]);
    const displayName = settings.userNickname || userProfile.name || '我';
    const coverUrl = useBlobRefUrl(settings.coverImages?.user);
    const visiblePosts = useMemo(() => filterWeChatFriendMoments(feed.posts, characters)
        .filter(post => !settings.hideRealPosts || !(post.synced || post.authorKind === 'external'))
        .filter(post => !!(post.text || '').trim() || post.images?.length || post.imageCards?.length || post.source?.images?.length)
        .sort((a, b) => b.createdAt - a.createdAt), [feed.posts, settings.hideRealPosts, characters]);
    const charactersById = useMemo(() => new Map(characters.map(character => [character.id, character])), [characters]);
    const pictureName = (authorId: string, fallback: string) => {
        if (authorId === 'user') return displayName;
        return settings.identities[authorId]?.nickname || fallback || '朋友';
    };
    const pictureAvatar = (post: FriendPost) => {
        if (post.authorId === 'user') return userProfile.avatar;
        const character = charactersById.get(post.authorId);
        return character?.visualBindings?.moments?.url || character?.avatar || post.source?.authorAvatar;
    };
    const commentName = (authorId: string, fallback: string) => pictureName(authorId, fallback);
    // 微信朋友圈是好友圈，不跟随桌面微博的公开信息流刷新。
    const hasWeiboSources = false;

    /** 与桌面微博 App 手动下拉刷新保持同一套刷新入口。 */
    const refreshHome = async () => {
        const leaseActive = !!feed.refreshLease && feed.refreshLease.until > Date.now();
        if (refreshRunning.current || leaseActive) {
            if (!hasWeiboSources || weiboRefreshRunning.current) return;
            weiboRefreshRunning.current = true;
            setError('');
            try {
                const { refreshFriendWeibo } = await import('../utils/friendFeedRefresh');
                const result = await refreshFriendWeibo(status => {
                    if (alive.current) setRefreshStatus(status);
                });
                if (alive.current) {
                    setRefreshStatus(result.message ? `${result.message}；角色 API 仍在处理` : '角色 API 仍在处理');
                    if (result.warnings.length) setError(result.warnings.join('；'));
                }
            } catch (cause) {
                if (alive.current) setError(cause instanceof Error ? cause.message : '微博刷新失败');
            } finally {
                weiboRefreshRunning.current = false;
            }
            return;
        }
        refreshRunning.current = true;
        setRefreshing(true);
        setError('');
        setRefreshStatus('正在刷新…');
        try {
            const { refreshFriendFeed } = await import('../utils/friendFeedRefresh');
            const result = await refreshFriendFeed(userProfile, apiConfig, realtimeConfig, status => {
                if (alive.current) setRefreshStatus(status);
            });
            if (alive.current) {
                setRefreshStatus(result.message);
                if (result.warnings.length) setError([...new Set(result.warnings)].join('；'));
                setLimit(12);
            }
        } catch (cause) {
            if (alive.current) {
                setRefreshStatus('');
                setError(cause instanceof Error ? cause.message : '刷新失败');
            }
        } finally {
            refreshRunning.current = false;
            if (alive.current) setRefreshing(false);
        }
    };

    const leaseActive = !!feed.refreshLease && feed.refreshLease.until > Date.now();
    const canRefresh = loaded && !refreshing && !composeOpen && !commentTargetId && !coverEditorOpen && (!leaseActive || hasWeiboSources);
    const pullDistance = useFriendFeedPullRefresh(scrollerRef, canRefresh, () => { void refreshHome(); });

    useEffect(() => {
        if (!refreshStatus || refreshing) return;
        const timer = window.setTimeout(() => setRefreshStatus(''), 6000);
        return () => window.clearTimeout(timer);
    }, [refreshStatus, refreshing]);

    useEffect(() => {
        if (!feed.refreshLease) return;
        const timer = window.setTimeout(() => setFeed(current => ({ ...current })), Math.max(0, feed.refreshLease.until - Date.now()) + 50);
        return () => window.clearTimeout(timer);
    }, [feed.refreshLease?.until]);

    const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
        const nextTone: StatusTone = event.currentTarget.scrollTop > 230 ? 'dark' : 'light';
        if (nextTone === toneRef.current) return;
        toneRef.current = nextTone;
        onStatusToneChange?.(nextTone);
    };

    useEffect(() => {
        onStatusToneChange?.('light');
    }, [onStatusToneChange]);

    const restoreStatusTone = () => onStatusToneChange?.(toneRef.current);
    const closeComposer = () => {
        setComposeOpen(false);
        restoreStatusTone();
    };
    const closeComment = () => {
        setCommentTargetId(null);
        restoreStatusTone();
    };
    const openComposer = () => {
        setComposeError('');
        setComposeOpen(true);
        onStatusToneChange?.('dark');
    };
    const openCoverEditor = () => {
        setComposeOpen(false);
        setCommentTargetId(null);
        setCoverEditorOpen(true);
        onStatusToneChange?.('dark');
    };
    const closeCoverEditor = () => {
        if (coverBusy) return;
        setCoverEditorOpen(false);
        restoreStatusTone();
    };
    const handleCoverSaved = () => {
        setCoverEditorOpen(false);
        restoreStatusTone();
        void loadFeed();
    };

    const publish = async () => {
        const body = composeText.trim();
        if (!body || posting) return;
        setPosting(true);
        setComposeError('');
        try {
            const circleId = feed.circles[0]?.id || PUBLIC_FRIEND_FEED;
            await publishFriendPost(circleId, displayName, body);
            closeComposer();
            setComposeText('');
            await loadFeed();
        } catch (cause) {
            setComposeError(cause instanceof Error ? cause.message : '发表失败，请稍后重试');
        } finally {
            setPosting(false);
        }
    };

    const openComment = (postId: string) => {
        setCommentText('');
        setCommentError('');
        setCommentTargetId(postId);
        onStatusToneChange?.('dark');
    };

    const submitComment = async () => {
        const body = commentText.trim();
        if (!commentTargetId || !body || commenting) return;
        setCommenting(true);
        setCommentError('');
        try {
            await commentOnFriendPost(commentTargetId, displayName, body);
            closeComment();
            setCommentText('');
            await loadFeed();
        } catch (cause) {
            setCommentError(cause instanceof Error ? cause.message : '评论失败，请稍后重试');
        } finally {
            setCommenting(false);
        }
    };

    useLocalBackHandler(() => {
        if (coverEditorOpen) {
            if (!coverBusy) closeCoverEditor();
            return true;
        }
        if (commentTargetId) {
            closeComment();
            return true;
        }
        if (!composeOpen) return false;
        closeComposer();
        return true;
    }, 100, composeOpen || !!commentTargetId || coverEditorOpen);

    const posts = visiblePosts.slice(0, limit);
    const commentTargetPost = commentTargetId ? visiblePosts.find(post => post.id === commentTargetId) : undefined;

    return <div className="relative flex h-full min-h-0 flex-col bg-white" data-wechat-moments="true">
        {(pullDistance > 0 || refreshStatus) && (
            <div
                role="status"
                aria-live="polite"
                data-wechat-pull-status="true"
                className="pointer-events-none absolute left-1/2 z-30 flex max-w-[62vw] -translate-x-1/2 items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-sm"
                style={{ top: 'calc(var(--chrome-top) + 6px)' }}
                title={refreshStatus || undefined}
            >
                <ArrowClockwise size={14} className={refreshing ? 'animate-spin' : ''} />
                <span className="truncate">{pullDistance > 0 ? (pullDistance >= 42 ? '松开刷新' : '下拉刷新') : refreshStatus}</span>
            </div>
        )}
        <div ref={scrollerRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto bg-white no-scrollbar">
            <section className="relative h-[300px] w-full shrink-0 overflow-hidden bg-gradient-to-br from-[#536b63] via-[#293936] to-[#0d1312]">
                {coverUrl
                    ? <img src={coverUrl} alt="朋友圈封面" className="absolute inset-0 h-full w-full object-cover" />
                    : <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(179,205,188,.4),transparent_48%),radial-gradient(circle_at_80%_80%,rgba(81,119,111,.45),transparent_52%)]" />}
                <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/5 to-black/45" />
                <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4" style={{ paddingTop: 'var(--chrome-top)' }}>
                    <button type="button" aria-label="返回" onClick={onBack} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/20 text-white backdrop-blur-sm active:bg-black/35">
                        <CaretLeft size={25} weight="bold" />
                    </button>
                    <button type="button" aria-label="发表朋友圈" onClick={openComposer} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/20 text-white backdrop-blur-sm active:bg-black/35">
                        <Camera size={23} />
                    </button>
                </div>
                <button
                    type="button"
                    aria-label="更换朋友圈封面"
                    onClick={openCoverEditor}
                    className="absolute bottom-4 left-4 z-10 flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm active:bg-black/35"
                >
                    <ImageSquare size={15} />
                    换封面
                </button>
                <div className="absolute bottom-4 right-5 z-10 flex items-end gap-3">
                    <span className="max-w-[60%] truncate text-[23px] font-semibold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,.45)]">{displayName}</span>
                    <MomentAvatar value={userProfile.avatar} name={displayName} size="lg" className="border-2 border-white/50 shadow-xl" />
                </div>
            </section>

            <div className="bg-white">
                <p className="px-4 pt-3 text-[11px] text-slate-400">仅显示微信好友的动态</p>
                {error && (
                    <div className="mx-4 my-4 rounded-2xl bg-rose-50 px-4 py-4 text-center text-sm text-rose-600" role="alert">
                        {error}
                        <button type="button" onClick={() => void loadFeed()} className="ml-2 underline">重试</button>
                    </div>
                )}
                {!loaded && !error && <div className="py-20 text-center text-sm text-slate-400">正在读取朋友圈…</div>}
                {loaded && !posts.length && !error && <div className="py-20 text-center text-sm text-slate-400">还没有朋友圈动态，点右上角相机发表第一条吧。</div>}
                {!!posts.length && <div className="divide-y divide-slate-100">
                    {posts.map(post => {
                        const images = friendPostImages(post);
                        const comments = post.comments || [];
                        return <article key={post.id} className="flex gap-3 px-4 py-4">
                            <MomentAvatar value={pictureAvatar(post)} name={pictureName(post.authorId, post.authorName)} size="sm" />
                            <div className="min-w-0 flex-1">
                                <div className="text-[15px] font-medium text-[#576b95]">{pictureName(post.authorId, post.authorName)}</div>
                                {!!(post.text || '').trim() && <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-7 text-slate-900">{post.text}</p>}
                                {(!!images.length || !!post.imageCards?.length) && (
                                    <div className="friend-feed" data-theme="moments" style={{ height: 'auto', minHeight: 0, paddingTop: 0, paddingBottom: 0, background: 'transparent' }}>
                                        <FriendFeedImages images={images} imageCards={post.imageCards} previewLimit={9} />
                                    </div>
                                )}
                                <div className="mt-1.5 flex items-center justify-between text-[12px] text-slate-400">
                                    <span>{formatMomentTime(post.createdAt)}</span>
                                    <button type="button" data-wechat-comment-button={post.id} aria-label={`评论 ${pictureName(post.authorId, post.authorName)} 的朋友圈`} onClick={() => openComment(post.id)} className="flex items-center gap-1 rounded-full px-2 py-1 text-slate-500 active:bg-slate-100">
                                        <ChatCircle size={17} />
                                        <span>评论{comments.length ? ` ${comments.length}` : ''}</span>
                                    </button>
                                </div>
                                {!!comments.length && <div className="mt-2 rounded-md bg-[#f7f7f7] px-3 py-2 text-[13px] leading-6">
                                    {comments.map(comment => <p key={comment.id} className="break-words">
                                        <span className="text-[#576b95]">{commentName(comment.authorId, comment.authorName)}</span>
                                        <span className="text-slate-600">：{comment.text}</span>
                                    </p>)}
                                </div>}
                            </div>
                        </article>;
                    })}
                </div>}
                {limit < visiblePosts.length && <button type="button" onClick={() => setLimit(value => value + 12)} className="mx-auto my-4 block rounded-full border border-slate-200 px-5 py-2 text-xs text-slate-500 active:bg-slate-50">查看更多</button>}
            </div>
        </div>

        {composeOpen && <div className="fixed inset-0 z-[100] flex flex-col bg-[#f7f7f7]" role="dialog" aria-modal="true" aria-label="发表朋友圈">
            <div className="flex shrink-0 items-center justify-between bg-[#f7f7f7] px-4 pb-3" style={{ paddingTop: 'var(--chrome-top)' }}>
                <button type="button" onClick={closeComposer} className="text-sm text-slate-600">取消</button>
                <span className="text-base font-semibold text-slate-900">发表朋友圈</span>
                <button type="button" disabled={posting || !composeText.trim()} onClick={() => void publish()} className="rounded-full bg-[#07c160] px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40">
                    {posting ? '发表中…' : '发表'}
                </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-white px-4 py-4">
                <div className="flex items-start gap-3">
                    <MomentAvatar value={userProfile.avatar} name={displayName} size="sm" />
                    <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-medium text-[#576b95]">{displayName}</div>
                        <textarea
                            ref={composeRef}
                            aria-label="朋友圈内容"
                            value={composeText}
                            onChange={event => setComposeText(event.target.value)}
                            placeholder="这一刻的想法..."
                            className="mt-2 min-h-[180px] w-full resize-none bg-transparent text-[16px] leading-7 text-slate-900 outline-none placeholder:text-slate-300"
                        />
                    </div>
                </div>
                {composeError && <p className="mt-3 text-sm text-rose-500" role="alert">{composeError}</p>}
            </div>
        </div>}

        {coverEditorOpen && <div className="fixed inset-0 z-[110] flex flex-col bg-[#f7f7f7]" role="dialog" aria-modal="true" aria-label="设置朋友圈封面">
            <div className="flex shrink-0 items-center justify-between bg-white px-3 pb-2" style={{ paddingTop: 'var(--chrome-top)' }}>
                <button type="button" aria-label="返回朋友圈" disabled={coverBusy} onClick={closeCoverEditor} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-700 active:bg-black/5 disabled:opacity-40">
                    <CaretLeft size={25} weight="bold" />
                </button>
                <span className="text-base font-semibold text-slate-900">朋友圈封面</span>
                <span className="h-10 w-10" aria-hidden="true" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-white">
                <FriendFeedCoverEditor
                    ownerId="user"
                    value={settings.coverImages?.user}
                    onBack={closeCoverEditor}
                    onSaved={handleCoverSaved}
                    onBusy={setCoverBusy}
                />
            </div>
        </div>}

        {commentTargetId && <div className="fixed inset-0 z-[100] flex flex-col bg-[#f7f7f7]" role="dialog" aria-modal="true" aria-label="评论朋友圈">
            <div className="flex shrink-0 items-center justify-between bg-[#f7f7f7] px-4 pb-3" style={{ paddingTop: 'var(--chrome-top)' }}>
                <button type="button" onClick={closeComment} className="text-sm text-slate-600">取消</button>
                <span className="text-base font-semibold text-slate-900">评论</span>
                <button type="button" disabled={commenting || !commentText.trim()} onClick={() => void submitComment()} className="rounded-full bg-[#07c160] px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40">
                    {commenting ? '发送中…' : '发送'}
                </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-white px-4 py-4">
                {commentTargetPost && <div className="mb-4 flex items-start gap-3 rounded-2xl bg-[#f7f7f7] px-3 py-3">
                    <MomentAvatar value={pictureAvatar(commentTargetPost)} name={pictureName(commentTargetPost.authorId, commentTargetPost.authorName)} size="sm" />
                    <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-medium text-[#576b95]">{pictureName(commentTargetPost.authorId, commentTargetPost.authorName)}</div>
                        <p className="mt-1 break-words text-[13px] leading-6 text-slate-600">{(commentTargetPost.text || '').slice(0, 140) || '[图片]'}</p>
                    </div>
                </div>}
                <textarea
                    ref={commentRef}
                    aria-label="评论内容"
                    value={commentText}
                    onChange={event => setCommentText(event.target.value)}
                    placeholder="写评论..."
                    className="min-h-[180px] w-full resize-none bg-transparent text-[16px] leading-7 text-slate-900 outline-none placeholder:text-slate-300"
                />
                {commentError && <p className="mt-3 text-sm text-rose-500" role="alert">{commentError}</p>}
            </div>
        </div>}
    </div>;
};

export default WeChatMoments;
