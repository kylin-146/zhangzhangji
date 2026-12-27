
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useOS } from '../context/OSContext';
import { DB } from '../utils/db';
import { XhsActivityRecord, XhsOwnedPost } from '../types';
import { XhsFreeRoamEngine, FreeRoamCallbacks } from '../utils/xhsFreeRoam';
import { XhsMcpClient, extractNotesFromMcpData, normalizeNote } from '../utils/xhsMcpClient';
import { collectOwnedPostsFromActivities } from '../utils/xhsFreeRoamOwnership';
import ConfirmDialog from '../components/os/ConfirmDialog';
import BackButton from '../components/os/BackButton';
import { trackEvent } from '../utils/analytics';
import {
    Book, PencilSimple, MagnifyingGlass, DeviceMobileCamera, ChatCircleDots, PushPin, Moon, House,
    CaretLeft, CaretDown, DotsThree, Heart, ChatCircle, BookmarkSimple, Plus, GearSix, Sparkle, Trash,
    LinkSimple, ImageSquare, X,
} from '@phosphor-icons/react';
import { CharacterGroupFilterBar, filterCharactersByGroup, GROUP_FILTER_ALL } from '../components/character/CharacterGroupFilter';
import TokenImg from '../components/os/TokenImg';
import A10ActivitySettings from '../components/A10ActivitySettings';

const TwemojiImg: React.FC<{ code: string; alt?: string; className?: string }> = ({ code, alt, className = 'w-4 h-4 inline-block' }) => (
  <img src={`https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/72x72/${code}.png`} alt={alt || ''} className={className} draggable={false} />
);

const ACTION_LABELS: Record<string, string> = {
    post: '发帖',
    browse: '刷首页',
    search: '搜索',
    comment: '评论',
    save_topic: '收藏话题',
    idle: '休息',
};

const ACTION_ICON_CODES: Record<string, string> = {
    post: '270d',
    browse: '1f4f1',
    search: '1f50d',
    comment: '1f4ac',
    save_topic: '1f4cc',
    idle: '1f634',
};

const ActionIcon: React.FC<{ type: string; className?: string }> = ({ type, className = 'w-5 h-5 inline-block' }) => {
    const code = ACTION_ICON_CODES[type] || '1f4dd';
    return <TwemojiImg code={code} className={className} />;
};

const RESULT_COLORS: Record<string, string> = {
    success: 'text-emerald-600 bg-emerald-50',
    failed: 'text-red-500 bg-red-50',
    skipped: 'text-slate-400 bg-slate-50',
};

type XhsSavedTopic = { title: string; desc: string; noteId?: string; savedAt: number };

const XHS_COVER_GRADIENTS = [
    'linear-gradient(145deg, #ffb4a8, #ff6878)',
    'linear-gradient(145deg, #f7c6a8, #e78b70)',
    'linear-gradient(145deg, #c8b6f6, #8f78db)',
    'linear-gradient(145deg, #a8dcf0, #67a8c8)',
    'linear-gradient(145deg, #ffd89e, #e6a44b)',
    'linear-gradient(145deg, #c7e8b8, #76b28c)',
    'linear-gradient(145deg, #f3b8d8, #c66ca4)',
    'linear-gradient(145deg, #c9d7f7, #7894d4)',
];

const xhsCoverGradient = (seed: string) => {
    const hash = seed.split('').reduce((total, character) => total + character.charCodeAt(0), 0);
    return XHS_COVER_GRADIENTS[hash % XHS_COVER_GRADIENTS.length];
};

const formatXhsCount = (value: number) => {
    if (value >= 10000) return `${(value / 10000).toFixed(1).replace(/\.0$/, '')}万`;
    return String(value || 0);
};

const XhsFreeRoamApp: React.FC = () => {
    const { closeApp, addToast, characters, activeCharacterId, apiConfig, realtimeConfig, userProfile, characterGroups } = useOS();

    // Character selector — default to activeCharacterId, but user can switch
    const [selectedCharId, setSelectedCharId] = useState<string>(activeCharacterId || characters[0]?.id || '');
    useAppShortcut(ShortcutAppID.XhsFreeRoam, intent => {
        if (intent.characterId) setSelectedCharId(intent.characterId);
        setShowCharPicker(false); setViewMode('profile'); setProfileTab('notes'); setShowMoreMenu(false);
    });
    const [showCharPicker, setShowCharPicker] = useState(false);
    const [pickerGroupId, setPickerGroupId] = useState<string>(GROUP_FILTER_ALL); // 角色下拉选择器的分组筛选（须在组件顶层，勿移入 renderCharPicker）

    const char = characters.find(c => c.id === selectedCharId) || null;

    // State
    const [activities, setActivities] = useState<XhsActivityRecord[]>([]);
    const [ownedPosts, setOwnedPosts] = useState<XhsOwnedPost[]>([]);
    const [viewMode, setViewMode] = useState<'profile' | 'settings'>('profile');
    const [profileTab, setProfileTab] = useState<'notes' | 'saved' | 'activity'>('notes');
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showSavedTopic, setShowSavedTopic] = useState<XhsSavedTopic | null>(null);
    const [isRunning, setIsRunning] = useState(false);
    const [status, setStatus] = useState('');
    const [thinking, setThinking] = useState('');
    const [liveActivities, setLiveActivities] = useState<XhsActivityRecord[]>([]);
    const [mcpStatus, setMcpStatus] = useState<'unknown' | 'connected' | 'error'>('unknown');
    const [showDetail, setShowDetail] = useState<XhsActivityRecord | null>(null);
    const [showOwnedPost, setShowOwnedPost] = useState<XhsOwnedPost | null>(null);
    const [claimCandidates, setClaimCandidates] = useState<ReturnType<typeof normalizeNote>[]>([]);
    const [showClaimPicker, setShowClaimPicker] = useState(false);
    const [claimLoading, setClaimLoading] = useState(false);
    const [confirmDialog, setConfirmDialog] = useState<{
        isOpen: boolean; title: string; message: string;
        variant: 'danger' | 'warning' | 'info'; onConfirm: () => void;
    } | null>(null);

    const scrollRef = useRef<HTMLDivElement>(null);

    const mcpUrl = realtimeConfig?.xhsMcpConfig?.serverUrl || '';
    const mcpEnabled = realtimeConfig?.xhsMcpConfig?.enabled || false;

    useEffect(() => {
        setProfileTab('notes');
        setShowMoreMenu(false);
        setShowSavedTopic(null);
    }, [selectedCharId]);

    const savedTopics = useMemo<XhsSavedTopic[]>(() => {
        const map = new Map<string, XhsSavedTopic>();
        for (const activity of activities) {
            for (const topic of activity.content.savedTopics || []) {
                const key = topic.noteId || topic.title;
                const existing = map.get(key);
                if (!existing || activity.timestamp > existing.savedAt) {
                    map.set(key, { title: topic.title, desc: topic.desc, noteId: topic.noteId, savedAt: activity.timestamp });
                }
            }
        }
        return [...map.values()].sort((a, b) => b.savedAt - a.savedAt);
    }, [activities]);

    // Load history for selected character
    const loadActivities = useCallback(async () => {
        if (!char) { setActivities([]); setOwnedPosts([]); return; }
        const [allActivities, storedPosts] = await Promise.all([
            DB.getXhsActivities(char.id),
            DB.getXhsOwnedPosts(char.id),
        ]);
        const knownIds = new Set(storedPosts.map(post => post.noteId));
        const migrated = collectOwnedPostsFromActivities(allActivities)
            .filter(post => !knownIds.has(post.noteId));
        if (migrated.length > 0) {
            await Promise.all(migrated.map(post => DB.saveXhsOwnedPost(post)));
        }
        setActivities(allActivities.slice(0, 50));
        setOwnedPosts([...storedPosts, ...migrated].sort((a, b) => b.publishedAt - a.publishedAt));
    }, [char]);

    useEffect(() => { loadActivities(); }, [loadActivities]);
    useEffect(() => {
        window.addEventListener('a10-activity-changed', loadActivities);
        return () => window.removeEventListener('a10-activity-changed', loadActivities);
    }, [loadActivities]);

    // Auto-scroll during activity
    useEffect(() => {
        if (scrollRef.current && isRunning) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [liveActivities, thinking, status, isRunning]);

    // Test MCP connection on mount
    useEffect(() => {
        if (!mcpEnabled || !mcpUrl) { setMcpStatus('unknown'); return; }
        XhsMcpClient.testConnection(mcpUrl).then(r => {
            setMcpStatus(r.connected ? 'connected' : 'error');
        }).catch(() => setMcpStatus('error'));
    }, [mcpEnabled, mcpUrl]);

    // Start free roam
    const handleStart = async () => {
        if (!char || isRunning) return;
        if (!mcpEnabled || !mcpUrl) {
            addToast('请先在设置中配置小红书 MCP Server', 'error');
            return;
        }
        if (!apiConfig.baseUrl) {
            addToast('请先在设置中配置 API', 'error');
            return;
        }

        setIsRunning(true);
        setStatus('启动中...');
        setThinking('');
        setLiveActivities([]);
        trackEvent('开始角色自由活动');

        const callbacks: FreeRoamCallbacks = {
            onStatus: (s) => setStatus(s),
            onThinking: (t) => setThinking(t),
            onActivity: (a) => setLiveActivities(prev => [...prev, a]),
            onComplete: (session) => {
                setStatus(`活动结束: ${session.summary || '完成'}`);
                setIsRunning(false);
                loadActivities();
                addToast(`${char.name}的自由活动结束了`, 'success');
            },
            onError: (err) => {
                setStatus(`出错: ${err}`);
                setIsRunning(false);
                addToast(`自由活动出错: ${err}`, 'error');
            },
        };

        try {
            await XhsFreeRoamEngine.run(
                char,
                userProfile,
                apiConfig,
                realtimeConfig || {} as any,
                callbacks,
            );
        } catch (e: any) {
            setStatus(`异常: ${e.message}`);
            setIsRunning(false);
        }
    };

    const handleClearHistory = () => {
        if (!char) return;
        setConfirmDialog({
            isOpen: true,
            title: '清除活动记录',
            message: `确定清除${char.name}的所有小红书活动记录吗？`,
            variant: 'danger',
            onConfirm: async () => {
                await DB.clearXhsActivities(char.id);
                setActivities([]);
                setConfirmDialog(null);
                addToast('记录已清除', 'success');
            }
        });
    };

    const handleLoadClaimCandidates = async () => {
        if (!char || claimLoading) return;
        const userId = realtimeConfig?.xhsMcpConfig?.loggedInUserId;
        if (!mcpEnabled || !mcpUrl || !userId) {
            addToast('请先在设置中连接小红书并获取登录用户 ID', 'error');
            return;
        }
        setClaimLoading(true);
        try {
            XhsMcpClient.setCookie(realtimeConfig?.xhsMcpConfig?.cookie);
            const result = await XhsMcpClient.getUserProfile(
                mcpUrl,
                userId,
                realtimeConfig?.xhsMcpConfig?.userXsecToken,
            );
            if (!result.success) throw new Error(result.error || '真实账号主页读取失败');
            const accountNotes = extractNotesFromMcpData(result.data).map(normalizeNote).filter(note => note.noteId);
            const claimedIds = new Set((await DB.getAllXhsOwnedPosts()).map(post => post.noteId));
            setClaimCandidates(accountNotes.filter(note => !claimedIds.has(note.noteId)));
            setShowClaimPicker(true);
        } catch (error: any) {
            addToast(error?.message || '读取真实账号帖子失败', 'error');
        } finally {
            setClaimLoading(false);
        }
    };

    const handleClaimPost = async (note: ReturnType<typeof normalizeNote>) => {
        if (!char || !note.noteId) return;
        const now = Date.now();
        await DB.saveXhsOwnedPost({
            id: `${char.id}:${note.noteId}`,
            characterId: char.id,
            noteId: note.noteId,
            title: note.title || '无标题',
            body: note.desc || '',
            publishedAt: now,
            updatedAt: now,
            xsecToken: note.xsecToken,
            likes: note.likes,
            collects: note.collects,
            commentCount: note.commentCount,
            shareCount: note.shareCount,
        });
        setClaimCandidates(previous => previous.filter(candidate => candidate.noteId !== note.noteId));
        await loadActivities();
        addToast(`已归入${char.name}的主页`, 'success');
    };

    const formatTime = (ts: number) => {
        const d = new Date(ts);
        const now = new Date();
        const isToday = d.toDateString() === now.toDateString();
        const time = `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
        if (isToday) return time;
        return `${d.getMonth()+1}/${d.getDate()} ${time}`;
    };

    const commentsForOwnedPost = (post: XhsOwnedPost) => activities
        .filter(activity => activity.actionType === 'comment'
            && activity.result === 'success'
            && activity.content.commentTarget?.noteId === post.noteId
            && !!activity.content.commentText)
        .map(activity => ({ id: activity.id, text: activity.content.commentText || '', timestamp: activity.timestamp }));

    // Character picker dropdown
    const renderCharPicker = () => {
        if (!showCharPicker) return null;
        return (
            <div className="fixed inset-0 z-50 bg-black/30" onClick={() => setShowCharPicker(false)}>
                <div className="absolute top-14 left-4 right-4 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden animate-fade-in" onClick={e => e.stopPropagation()}>
                    <div className="p-3 border-b border-slate-50">
                        <p className="text-xs font-bold text-slate-400">选择角色</p>
                        {/* 分组筛选（没建分组时不渲染），白底下拉走浅色 */}
                        <CharacterGroupFilterBar characters={characters} groups={characterGroups}
                            value={pickerGroupId} onChange={setPickerGroupId} className="mt-2" />
                    </div>
                    <div className="max-h-60 overflow-y-auto">
                        {filterCharactersByGroup(characters, characterGroups, pickerGroupId).map(c => (
                            <button
                                key={c.id}
                                onClick={() => { setSelectedCharId(c.id); setShowCharPicker(false); }}
                                className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors
                                    ${c.id === selectedCharId ? 'bg-rose-50' : 'active:bg-slate-50'}`}
                            >
                                {c.avatar ? (
                                    <TokenImg value={c.avatar} className="w-8 h-8 rounded-full object-cover" alt="" />
                                ) : (
                                    <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-500">{c.name[0]}</div>
                                )}
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-slate-800 truncate">{c.name}</p>
                                    {c.description && <p className="text-[10px] text-slate-400 truncate">{c.description}</p>}
                                </div>
                                {c.id === selectedCharId && (
                                    <div className="w-2 h-2 rounded-full bg-rose-400" />
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    // No characters at all
    if (characters.length === 0) {
        return (
            <div className="h-full flex flex-col bg-gradient-to-b from-rose-50 to-white">
                <div className="flex items-center px-4 py-3 border-b border-slate-100" style={{ paddingTop: 'max(0.75rem, var(--chrome-top))' }}>
                    <BackButton onClick={closeApp} className="text-slate-600" />
                    <h1 className="text-base font-bold text-slate-800 ml-1">自由活动</h1>
                </div>
                <div className="flex-1 flex items-center justify-center">
                    <p className="text-sm text-slate-400">还没有角色，请先创建角色</p>
                </div>
            </div>
        );
    }

    // Activity detail modal
    const renderDetailModal = () => {
        if (!showDetail) return null;
        const a = showDetail;
        return (
            <div
                className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
                style={{ paddingBottom: 'var(--safe-bottom)', paddingTop: 'var(--chrome-top)' }}
                onClick={() => setShowDetail(null)}
            >
                <div className="w-full max-w-lg bg-white rounded-t-3xl p-5 space-y-3 max-h-[75vh] overflow-y-auto animate-slide-up" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <ActionIcon type={a.actionType} className="w-5 h-5 inline-block" />
                            <span className="font-bold text-slate-800">{ACTION_LABELS[a.actionType] || a.actionType}</span>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${RESULT_COLORS[a.result]}`}>{a.result}</span>
                        </div>
                        <span className="text-xs text-slate-400">{formatTime(a.timestamp)}</span>
                    </div>

                    {/* Thinking */}
                    <div className="bg-violet-50 rounded-2xl p-3">
                        <p className="text-[10px] font-bold text-violet-400 mb-1">内心想法</p>
                        <p className="text-xs text-violet-700 leading-relaxed">{a.thinking}</p>
                    </div>

                    {/* Content details */}
                    {a.content.title && (
                        <div className="bg-slate-50 rounded-2xl p-3">
                            <p className="text-[10px] font-bold text-slate-400 mb-1">标题</p>
                            <p className="text-sm text-slate-800 font-medium">{a.content.title}</p>
                        </div>
                    )}
                    {a.content.body && (
                        <div className="bg-slate-50 rounded-2xl p-3">
                            <p className="text-[10px] font-bold text-slate-400 mb-1">正文</p>
                            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">{a.content.body}</p>
                        </div>
                    )}
                    {a.content.tags && a.content.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                            {a.content.tags.map((t, i) => (
                                <span key={i} className="px-2 py-0.5 bg-red-50 text-red-500 text-[10px] rounded-full">#{t}</span>
                            ))}
                        </div>
                    )}
                    {a.content.keyword && (
                        <div className="bg-blue-50 rounded-2xl p-3">
                            <p className="text-[10px] font-bold text-blue-400 mb-1">搜索关键词</p>
                            <p className="text-sm text-blue-700">{a.content.keyword}</p>
                        </div>
                    )}

                    {/* Viewed notes */}
                    {a.content.notesViewed && a.content.notesViewed.length > 0 && (
                        <div className="space-y-1.5">
                            <p className="text-[10px] font-bold text-slate-400">浏览过的帖子</p>
                            {a.content.notesViewed.map((n, i) => (
                                <div key={i} className="bg-white border border-slate-100 rounded-xl p-2.5">
                                    <p className="text-xs font-medium text-slate-700">{n.title}</p>
                                    <p className="text-[10px] text-slate-400 mt-0.5">by {n.author} · {n.likes} likes</p>
                                    {n.desc && <p className="text-[10px] text-slate-500 mt-1 line-clamp-2">{n.desc}</p>}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Saved topics */}
                    {a.content.savedTopics && a.content.savedTopics.length > 0 && (
                        <div className="space-y-1.5">
                            <p className="text-[10px] font-bold text-amber-500">保存的话题</p>
                            {a.content.savedTopics.map((t, i) => (
                                <div key={i} className="bg-amber-50 border border-amber-100 rounded-xl p-2.5">
                                    <p className="text-xs font-medium text-amber-800">{t.title}</p>
                                    <p className="text-[10px] text-amber-600 mt-0.5">{t.desc}</p>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Comment */}
                    {a.content.commentText && (
                        <div className="bg-green-50 rounded-2xl p-3">
                            <p className="text-[10px] font-bold text-green-500 mb-1">评论内容</p>
                            <p className="text-xs text-green-700">{a.content.commentText}</p>
                            {a.content.commentTarget && (
                                <p className="text-[10px] text-green-500 mt-1">对「{a.content.commentTarget.title}」的评论</p>
                            )}
                        </div>
                    )}

                    {a.resultMessage && (
                        <p className="text-[10px] text-slate-400 text-center">{a.resultMessage}</p>
                    )}

                    {/* Delete single activity */}
                    <button
                        onClick={() => {
                            setConfirmDialog({
                                isOpen: true,
                                title: '删除此条记录',
                                message: `确定删除这条${ACTION_LABELS[a.actionType] || '活动'}记录吗？`,
                                variant: 'danger',
                                onConfirm: async () => {
                                    await DB.deleteXhsActivity(a.id);
                                    setShowDetail(null);
                                    setConfirmDialog(null);
                                    await loadActivities();
                                    addToast('已删除', 'success');
                                }
                            });
                        }}
                        className="w-full py-2.5 rounded-xl text-xs font-medium text-red-400 bg-red-50 active:bg-red-100 transition-colors"
                    >
                        删除此条记录
                    </button>
                </div>
            </div>
        );
    };

    const renderOwnedPostModal = () => {
        if (!showOwnedPost) return null;
        const post = showOwnedPost;
        const comments = commentsForOwnedPost(post);
        return (
            <div
                className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
                style={{ paddingBottom: 'var(--safe-bottom)', paddingTop: 'var(--chrome-top)' }}
                onClick={() => setShowOwnedPost(null)}
            >
                <div className="w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-white max-h-[92vh] animate-slide-up" onClick={e => e.stopPropagation()}>
                    <div className="relative h-56 w-full overflow-hidden" style={{ background: xhsCoverGradient(post.noteId) }}>
                        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/45" />
                        <div className="absolute left-4 top-4 text-[10px] font-medium tracking-[0.18em] text-white/75">{char?.name || '角色'} 的笔记</div>
                        <button onClick={() => setShowOwnedPost(null)} aria-label="关闭笔记详情"
                            className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-black/25 text-white backdrop-blur active:scale-90">
                            <X size={17} weight="bold" />
                        </button>
                        <div className="absolute inset-x-5 bottom-4">
                            <h2 className="line-clamp-2 text-[21px] font-semibold leading-snug text-white">{post.title || '无标题'}</h2>
                            {post.tags?.[0] && <span className="mt-1 inline-block text-[11px] text-white/75">#{post.tags[0]}</span>}
                        </div>
                    </div>

                    <div className="px-5 pb-6 pt-4">
                        <div className="flex items-center gap-2.5">
                            {char?.avatar ? (
                                <TokenImg value={char.avatar} alt="" className="h-9 w-9 rounded-full object-cover" />
                            ) : (
                                <div className="grid h-9 w-9 place-items-center rounded-full bg-rose-50 text-sm font-bold text-rose-500">{char?.name?.[0] || '?'}</div>
                            )}
                            <div className="min-w-0 flex-1">
                                <div className="truncate text-[13px] font-medium text-slate-800">{char?.name || '角色'}</div>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                    {new Date(post.publishedAt).toLocaleString()} · 小红书号 {char?.socialProfile?.handle || `xhs_${char?.id?.slice(-6) || '000000'}`}
                                </div>
                            </div>
                        </div>

                        <p className="mt-4 whitespace-pre-wrap text-[14px] leading-7 text-slate-700">{post.body || '（没有正文）'}</p>

                        {post.tags && post.tags.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                                {post.tags.map(tag => <span key={tag} className="text-[12px] text-rose-500">#{tag}</span>)}
                            </div>
                        )}

                        <div className="mt-5 flex items-center gap-6 border-y border-slate-100 py-3 text-[12px] text-slate-500">
                            <span className="flex items-center gap-1.5"><Heart size={17} weight="fill" className="text-rose-400" /> {formatXhsCount(post.likes || 0)}</span>
                            <span className="flex items-center gap-1.5"><BookmarkSimple size={17} /> {formatXhsCount(post.collects || 0)}</span>
                            <span className="flex items-center gap-1.5"><ChatCircle size={17} /> {formatXhsCount(post.commentCount || 0)}</span>
                        </div>

                        <div className="mt-5">
                            <div className="text-[13px] font-semibold text-slate-800">评论</div>
                            {comments.length === 0 && <div className="mt-2 text-[12px] text-slate-400">还没有评论</div>}
                            <div className="mt-2 space-y-3">
                                {comments.map(comment => (
                                    <div key={comment.id} className="flex gap-2.5">
                                        {char?.avatar ? (
                                            <TokenImg value={char.avatar} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                                        ) : (
                                            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-rose-50 text-[11px] font-bold text-rose-500">{char?.name?.[0] || '?'}</div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <div className="text-[12px] font-medium text-slate-700">{char?.name || '角色'}</div>
                                            <p className="mt-0.5 whitespace-pre-wrap text-[12px] leading-5 text-slate-600">{comment.text}</p>
                                            <div className="mt-0.5 text-[10px] text-slate-400">{formatTime(comment.timestamp)}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="mt-5 space-y-1 text-[10px] text-slate-400">
                            <p>发布于 {new Date(post.publishedAt).toLocaleString()}</p>
                            <p className="break-all">笔记编号：<span className="font-mono">{post.noteId}</span></p>
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const renderClaimPicker = () => {
        if (!showClaimPicker) return null;
        return (
            <div
                className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
                style={{ paddingBottom: 'var(--safe-bottom)', paddingTop: 'var(--chrome-top)' }}
                onClick={() => setShowClaimPicker(false)}
            >
                <div className="w-full max-w-lg bg-white rounded-t-3xl max-h-[82vh] flex flex-col animate-slide-up" onClick={e => e.stopPropagation()}>
                    <div className="px-5 pt-5 pb-4 border-b border-slate-100">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">认领旧帖子</h2>
                                <p className="text-[11px] text-slate-500 mt-1">从共享真实账号中，选择由{char?.name || '该角色'}发布的帖子。</p>
                            </div>
                            <button onClick={() => setShowClaimPicker(false)} className="text-xs text-slate-400 px-2 py-1 active:text-slate-700">关闭</button>
                        </div>
                    </div>

                    <div className="overflow-y-auto min-h-0">
                        {claimCandidates.length === 0 ? (
                            <div className="px-6 py-14 text-center">
                                <p className="text-sm font-medium text-slate-500">没有可认领的帖子</p>
                                <p className="text-[11px] text-slate-400 mt-1">账号帖子可能已经归属其他角色，或主页暂时没有笔记。</p>
                            </div>
                        ) : claimCandidates.map(note => (
                            <div key={note.noteId} className="px-5 py-4 border-b border-slate-100 flex items-start gap-4">
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-slate-800 line-clamp-2">{note.title || '无标题'}</p>
                                    {note.desc && <p className="text-[11px] text-slate-500 mt-1 leading-relaxed line-clamp-2">{note.desc}</p>}
                                    <p className="text-[9px] text-slate-300 font-mono mt-2 truncate">{note.noteId}</p>
                                </div>
                                <button
                                    onClick={() => handleClaimPost(note)}
                                    className="shrink-0 px-3 py-2 rounded-full bg-rose-500 text-white text-[11px] font-bold active:scale-95 transition-transform"
                                >
                                    归到主页
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    // Live activity panel (during run)
    const renderLivePanel = () => (
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
            {/* Status */}
            <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs text-slate-600 font-medium">{status}</span>
            </div>

            {/* Thinking bubble */}
            {thinking && char && (
                <div className="bg-violet-50 rounded-2xl p-3 animate-fade-in">
                    <div className="flex items-center gap-1.5 mb-1">
                        {char.avatar && <TokenImg value={char.avatar} className="w-5 h-5 rounded-full object-cover" alt="" />}
                        <span className="text-[10px] font-bold text-violet-400">{char.name}在想...</span>
                    </div>
                    <p className="text-xs text-violet-700 leading-relaxed italic">"{thinking}"</p>
                </div>
            )}

            {/* Live activities */}
            {liveActivities.map((a, i) => (
                <div key={a.id || i} className="bg-white rounded-2xl border border-slate-100 p-3 space-y-1.5 animate-fade-in">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                            <ActionIcon type={a.actionType} className="w-4 h-4 inline-block" />
                            <span className="text-xs font-bold text-slate-700">{ACTION_LABELS[a.actionType]}</span>
                        </div>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${RESULT_COLORS[a.result]}`}>{a.result === 'success' ? '完成' : a.result === 'failed' ? '失败' : '跳过'}</span>
                    </div>
                    {a.content.title && <p className="text-xs text-slate-600">{a.content.title}</p>}
                    {a.content.keyword && <p className="text-xs text-slate-500">搜索: {a.content.keyword}</p>}
                    {a.resultMessage && <p className="text-[10px] text-slate-400">{a.resultMessage}</p>}
                </div>
            ))}

            {isRunning && liveActivities.length === 0 && !thinking && (
                <div className="flex flex-col items-center justify-center py-12 opacity-50">
                    <div className="w-8 h-8 border-2 border-rose-300 border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs text-slate-400 mt-3">{char?.name || '角色'}正在活动中...</p>
                </div>
            )}
        </div>
    );

    const renderOwnedNotes = () => {
        if (ownedPosts.length === 0) {
            return (
                <div className="px-6 py-16 text-center">
                    <ImageSquare size={38} weight="thin" className="mx-auto text-rose-200" />
                    <p className="mt-3 text-sm font-medium text-slate-500">还没有发布过笔记</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">下一次自由活动发帖后，笔记会自动出现在这里；也可以从右上角更多里认领真实账号旧帖子。</p>
                </div>
            );
        }
        return (
            <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4 pt-4">
                {ownedPosts.map(post => (
                    <button
                        key={post.id}
                        type="button"
                        onClick={() => { setShowOwnedPost(post); trackEvent('打开角色小红书主页帖子'); }}
                        className="group min-w-0 text-left transition active:scale-[0.98]"
                    >
                        <div className="relative aspect-[4/5] overflow-hidden rounded-[10px]" style={{ background: xhsCoverGradient(post.noteId) }}>
                            <div className="absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-black/20" />
                            <div className="absolute inset-0 grid place-items-center"><ImageSquare size={32} weight="thin" className="text-white/30" /></div>
                            {post.tags?.[0] && <span className="absolute left-2 top-2 max-w-[80%] truncate rounded-full bg-black/20 px-2 py-0.5 text-[9px] text-white/90">#{post.tags[0]}</span>}
                            <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-black/20 text-white"><ImageSquare size={13} weight="regular" /></span>
                        </div>
                        <div className="mt-2 line-clamp-2 min-h-[2.6rem] text-[13px] font-medium leading-snug text-slate-800">{post.title || '无标题'}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                            {char?.avatar ? (
                                <TokenImg value={char.avatar} alt="" className="h-4 w-4 shrink-0 rounded-full object-cover" />
                            ) : (
                                <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-rose-50 text-[8px] font-bold text-rose-500">{char?.name?.[0] || '?'}</span>
                            )}
                            <span className="truncate">{char?.name || '角色'}</span>
                            <span className="ml-auto flex shrink-0 items-center gap-1"><Heart size={12} weight="fill" className="text-rose-400" /> {formatXhsCount(post.likes || 0)}</span>
                        </div>
                    </button>
                ))}
            </div>
        );
    };

    const renderSavedTopics = () => {
        if (savedTopics.length === 0) {
            return (
                <div className="px-6 py-16 text-center">
                    <BookmarkSimple size={36} weight="thin" className="mx-auto text-rose-200" />
                    <p className="mt-3 text-sm font-medium text-slate-500">还没有收藏</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">TA 自由活动时收藏的话题会出现在这里。</p>
                </div>
            );
        }
        return (
            <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4 pt-4">
                {savedTopics.map(topic => (
                    <button
                        key={`${topic.noteId || topic.title}:${topic.savedAt}`}
                        type="button"
                        onClick={() => setShowSavedTopic(topic)}
                        className="min-w-0 text-left transition active:scale-[0.98]"
                    >
                        <div className="relative aspect-[4/5] overflow-hidden rounded-[10px]" style={{ background: xhsCoverGradient(topic.noteId || topic.title) }}>
                            <div className="absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-black/20" />
                            <div className="absolute inset-0 grid place-items-center"><BookmarkSimple size={28} weight="thin" className="text-white/40" /></div>
                            <span className="absolute left-2 top-2 rounded-full bg-black/20 px-2 py-0.5 text-[9px] text-white/90">收藏</span>
                        </div>
                        <div className="mt-2 line-clamp-2 min-h-[2.6rem] text-[13px] font-medium leading-snug text-slate-800">{topic.title}</div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-slate-400">{topic.desc}</p>
                        <div className="mt-1 text-[10px] text-slate-300">{formatTime(topic.savedAt)}</div>
                    </button>
                ))}
            </div>
        );
    };

    const renderProfile = () => {
        const totalLikes = ownedPosts.reduce((sum, post) => sum + (post.likes || 0), 0);
        const totalCollects = ownedPosts.reduce((sum, post) => sum + (post.collects || 0), 0);
        const totalComments = ownedPosts.reduce((sum, post) => sum + (post.commentCount || 0), 0);
        const handle = (char?.socialProfile?.handle || '').trim().replace(/^@/, '') || `xhs_${char?.id?.slice(-6) || '000000'}`;
        const bio = char?.socialProfile?.bio?.trim() || char?.description?.trim() || '还没有写简介。';
        const profileTabs: { id: 'notes' | 'saved' | 'activity'; label: string; count: number }[] = [
            { id: 'notes', label: '笔记', count: ownedPosts.length },
            { id: 'saved', label: '收藏', count: savedTopics.length },
            { id: 'activity', label: '活动', count: activities.length },
        ];

        return (
            <div className="min-h-0 flex-1 overflow-y-auto bg-white no-scrollbar" aria-label="角色小红书主页">
                <section className="relative">
                    <div className="relative h-44 overflow-hidden bg-gradient-to-br from-rose-100 via-[#fff2ef] to-white">
                        {char?.avatar && (
                            <TokenImg value={char.avatar} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-2xl" />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-b from-white/15 via-rose-50/20 to-white" />
                        <div className="absolute inset-x-0 top-0 z-20" style={{ paddingTop: 'var(--chrome-top)' }}>
                            <div className="flex h-12 items-center justify-between gap-2 px-3">
                                <button type="button" aria-label="返回桌面" onClick={closeApp}
                                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-slate-800 shadow-sm backdrop-blur active:scale-90">
                                    <CaretLeft size={21} weight="bold" />
                                </button>
                                <button type="button" onClick={() => setShowCharPicker(true)}
                                    className="flex min-w-0 items-center gap-2 rounded-full bg-white/80 px-2.5 py-1.5 text-slate-800 shadow-sm backdrop-blur active:scale-95">
                                    {char?.avatar ? (
                                        <TokenImg value={char.avatar} alt="" className="h-7 w-7 rounded-full object-cover" />
                                    ) : (
                                        <div className="grid h-7 w-7 place-items-center rounded-full bg-rose-100 text-[11px] font-bold text-rose-500">{char?.name?.[0] || '?'}</div>
                                    )}
                                    <span className="max-w-[9rem] truncate text-[13px] font-semibold">{char?.name || '选择角色'}</span>
                                    <CaretDown size={12} weight="bold" className="shrink-0 text-slate-400" />
                                </button>
                                <button type="button" aria-label="更多" onClick={() => setShowMoreMenu(true)}
                                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-slate-800 shadow-sm backdrop-blur active:scale-90">
                                    <DotsThree size={22} weight="bold" />
                                </button>
                            </div>
                        </div>
                    </div>
                    <div className="relative px-5 pb-4">
                        <div className="-mt-9 flex items-end justify-between">
                            {char?.avatar ? (
                                <TokenImg value={char.avatar} alt="" className="h-20 w-20 rounded-full object-cover ring-4 ring-white shadow-md" />
                            ) : (
                                <div className="grid h-20 w-20 place-items-center rounded-full bg-rose-100 text-2xl font-bold text-rose-500 ring-4 ring-white shadow-md">{char?.name?.[0] || '?'}</div>
                            )}
                            <span className="mb-1 flex items-center gap-1.5 text-[10px] text-slate-400" title={!mcpEnabled ? '小红书未连接' : mcpStatus === 'connected' ? '小红书已连接' : mcpStatus === 'error' ? '小红书连接失败' : '正在检测小红书'}>
                                <span className={`h-1.5 w-1.5 rounded-full ${mcpStatus === 'connected' ? 'bg-emerald-400' : mcpStatus === 'error' ? 'bg-red-400' : 'bg-slate-300'}`} />
                                {!mcpEnabled ? '小红书未连接' : mcpStatus === 'connected' ? '小红书已连接' : mcpStatus === 'error' ? '小红书连接失败' : '正在检测小红书…'}
                            </span>
                        </div>
                        <div className="mt-3">
                            <h2 className="truncate text-[22px] font-bold leading-tight text-slate-900">{char?.name || '角色'}</h2>
                            <p className="mt-1 text-[12px] text-slate-400">小红书号：{handle}</p>
                            <p className="mt-2 line-clamp-3 text-[13px] leading-6 text-slate-600">{bio}</p>
                        </div>
                        <div className="mt-4 flex items-start gap-7">
                            <div><p className="text-[18px] font-bold leading-none text-slate-900">{formatXhsCount(ownedPosts.length)}</p><p className="mt-1 text-[10px] text-slate-400">笔记</p></div>
                            <div><p className="text-[18px] font-bold leading-none text-slate-900">{formatXhsCount(totalLikes + totalCollects)}</p><p className="mt-1 text-[10px] text-slate-400">获赞与收藏</p></div>
                            <div><p className="text-[18px] font-bold leading-none text-slate-900">{formatXhsCount(totalComments)}</p><p className="mt-1 text-[10px] text-slate-400">被评论</p></div>
                        </div>
                        <div className="mt-4 flex items-center gap-2">
                            <button type="button" onClick={handleStart} disabled={!mcpEnabled || !char}
                                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-semibold transition active:scale-[0.98] ${(!mcpEnabled || !char) ? 'cursor-not-allowed bg-slate-100 text-slate-300' : 'bg-[#ff2442] text-white shadow-[0_6px_18px_rgba(255,36,66,0.25)]'}`}>
                                <Sparkle size={15} weight="fill" /> 去自由活动
                            </button>
                            <button type="button" onClick={() => setShowMoreMenu(true)}
                                className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-medium text-slate-700 active:scale-[0.98]">
                                <GearSix size={15} /> 更多
                            </button>
                        </div>
                        {!mcpEnabled && (
                            <button type="button" onClick={() => setViewMode('settings')}
                                className="mt-3 flex w-full items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-left active:bg-amber-100">
                                <span className="text-[11px] leading-relaxed text-amber-700">小红书还没连接 · 去后台配置 MCP</span>
                                <span className="text-[14px] text-amber-500">→</span>
                            </button>
                        )}
                    </div>
                </section>

                <div className="sticky z-10 flex border-b border-slate-100 bg-white/95 px-4 backdrop-blur" style={{ top: 'var(--chrome-top)' }}>
                    {profileTabs.map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            aria-label={tab.label}
                            aria-current={profileTab === tab.id ? 'page' : undefined}
                            onClick={() => setProfileTab(tab.id)}
                            className={`relative flex-1 py-3 text-center text-[13px] font-medium transition-colors ${profileTab === tab.id ? 'text-slate-900' : 'text-slate-400'}`}
                        >
                            {tab.label}
                            {tab.count > 0 && <span className="ml-1 text-[10px] font-normal text-slate-400">{formatXhsCount(tab.count)}</span>}
                            {profileTab === tab.id && <span className="absolute inset-x-1/3 bottom-0 h-[3px] rounded-full bg-[#ff2442]" />}
                        </button>
                    ))}
                </div>

                <div className="pb-28">
                    {profileTab === 'notes' && renderOwnedNotes()}
                    {profileTab === 'saved' && renderSavedTopics()}
                    {profileTab === 'activity' && renderHistory()}
                    <p className="px-6 pb-6 pt-2 text-center text-[9px] leading-relaxed text-amber-400/80">
                        角色可能会给无关用户评论，对真人造成困扰，请及时检查并清理不当评论
                    </p>
                </div>
            </div>
        );
    };

    // History list
    const renderHistory = () => (
        <div className="px-4 py-3 space-y-2">
            {activities.length === 0 ? (
                <div className="flex flex-col items-center px-2 py-8 space-y-4">
                    <div className="text-center opacity-60">
                        <Book size={48} weight="fill" className="text-rose-400" />
                        <p className="text-sm text-slate-500 font-medium mt-2">{char?.name || '角色'}还没有自由活动记录</p>
                    </div>

                    <div className="w-full bg-white/80 rounded-2xl border border-slate-100 p-4 space-y-3">
                        <p className="text-xs font-bold text-slate-600">自由活动是什么？</p>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                            让{char?.name || '角色'}自主使用小红书 — 就像一个真实的人在刷手机。
                            TA会根据自己的性格和最近的聊天内容，决定要做什么。
                        </p>
                        <div className="space-y-1.5">
                            <p className="text-[10px] font-bold text-slate-400">TA可能会：</p>
                            <div className="grid grid-cols-2 gap-1.5">
                                {[
                                    { code: '270d', text: '发一条笔记' },
                                    { code: '1f50d', text: '搜感兴趣的话题' },
                                    { code: '1f4f1', text: '刷首页看看热门' },
                                    { code: '1f3e0', text: '查看自己的主页' },
                                    { code: '1f4ac', text: '回复自己帖子的评论' },
                                    { code: '1f634', text: '或者什么都不做' },
                                ].map((item, i) => (
                                    <div key={i} className="flex items-center gap-1.5 bg-slate-50 rounded-lg px-2 py-1.5">
                                        <TwemojiImg code={item.code} className="w-3.5 h-3.5 inline-block" />
                                        <span className="text-[10px] text-slate-500">{item.text}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="bg-rose-50 rounded-xl p-2.5">
                            <p className="text-[10px] text-rose-400 leading-relaxed">
                                活动结束后，{char?.name || '角色'}会记住看到的内容。下次聊天时，TA可能会主动跟你分享在小红书上看到的有趣东西。
                            </p>
                        </div>
                    </div>

                    <p className="text-[10px] text-slate-300">点击上方「去自由活动」开始第一次自由活动</p>
                </div>
            ) : (
                activities.map(a => (
                    <button
                        key={a.id}
                        onClick={() => { setShowDetail(a); trackEvent('打开自由活动记录详情'); }}
                        className="w-full bg-white rounded-2xl border border-slate-100 p-3 text-left active:scale-[0.98] transition-transform"
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                                <ActionIcon type={a.actionType} className="w-4 h-4 inline-block" />
                                <span className="text-xs font-bold text-slate-700">{ACTION_LABELS[a.actionType]}</span>
                                <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium ${RESULT_COLORS[a.result]}`}>{a.result}</span>
                            </div>
                            <span className="text-[10px] text-slate-300">{formatTime(a.timestamp)}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">
                            {a.thinking.slice(0, 80)}
                        </p>
                        {a.content.title && (
                            <p className="text-[10px] text-rose-400 mt-0.5 line-clamp-1">{a.content.title}</p>
                        )}
                        {a.content.savedTopics && a.content.savedTopics.length > 0 && (
                            <div className="flex gap-1 mt-1">
                                {a.content.savedTopics.map((t, i) => (
                                    <span key={i} className="text-[9px] bg-amber-50 text-amber-500 px-1.5 py-0.5 rounded-full">{t.title.slice(0, 10)}</span>
                                ))}
                            </div>
                        )}
                    </button>
                ))
            )}
        </div>
    );

    const renderSavedTopicModal = () => {
        if (!showSavedTopic) return null;
        const topic = showSavedTopic;
        return (
            <div
                className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
                style={{ paddingBottom: 'var(--safe-bottom)', paddingTop: 'var(--chrome-top)' }}
                onClick={() => setShowSavedTopic(null)}
            >
                <div className="w-full max-w-lg rounded-t-[28px] bg-white px-5 pb-6 pt-5 max-h-[75vh] overflow-y-auto animate-slide-up" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600">
                            <BookmarkSimple size={15} weight="fill" /> 收藏的话题
                        </div>
                        <button type="button" aria-label="关闭收藏详情" onClick={() => setShowSavedTopic(null)} className="grid h-8 w-8 place-items-center rounded-full bg-slate-50 text-slate-400 active:scale-90">
                            <X size={16} />
                        </button>
                    </div>
                    <h2 className="mt-4 text-[19px] font-bold leading-snug text-slate-900">{topic.title}</h2>
                    <p className="mt-3 whitespace-pre-wrap text-[14px] leading-7 text-slate-600">{topic.desc || '（没有简介）'}</p>
                    <div className="mt-5 space-y-1 border-t border-slate-100 pt-3 text-[10px] text-slate-400">
                        <p>收藏于 {new Date(topic.savedAt).toLocaleString()}</p>
                        {topic.noteId && <p className="break-all">笔记编号：<span className="font-mono">{topic.noteId}</span></p>}
                    </div>
                </div>
            </div>
        );
    };

    const renderMoreMenu = () => {
        if (!showMoreMenu) return null;
        return (
            <div className="fixed inset-0 z-[60] bg-black/30 flex items-end justify-center" style={{ paddingBottom: 'var(--safe-bottom)' }} onClick={() => setShowMoreMenu(false)}>
                <div className="w-full max-w-lg rounded-t-[28px] bg-white pb-4 animate-slide-up" onClick={e => e.stopPropagation()}>
                    <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-slate-200" />
                    <div className="flex items-center justify-between px-5 pb-2 pt-1">
                        <h2 className="text-[15px] font-bold text-slate-800">更多</h2>
                        <button type="button" aria-label="关闭更多菜单" onClick={() => setShowMoreMenu(false)} className="grid h-8 w-8 place-items-center rounded-full bg-slate-50 text-slate-400 active:scale-90">
                            <X size={16} />
                        </button>
                    </div>
                    <div className="border-t border-slate-100">
                        <button
                            type="button"
                            onClick={() => { setShowMoreMenu(false); setViewMode('settings'); }}
                            className="flex w-full items-center gap-3 border-b border-slate-100 px-5 py-3.5 text-left text-[14px] text-slate-700 active:bg-slate-50"
                        >
                            <GearSix size={18} className="text-slate-400" />
                            <span className="flex-1">后台设置</span>
                            <span className="text-[10px] text-slate-300">自动排程</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => { setShowMoreMenu(false); void handleLoadClaimCandidates(); }}
                            disabled={claimLoading}
                            className="flex w-full items-center gap-3 border-b border-slate-100 px-5 py-3.5 text-left text-[14px] text-slate-700 active:bg-slate-50 disabled:opacity-50"
                        >
                            <LinkSimple size={18} className="text-slate-400" />
                            <span className="flex-1">{claimLoading ? '正在读取真实账号…' : '从真实账号认领旧帖'}</span>
                        </button>
                        {activities.length > 0 && (
                            <button
                                type="button"
                                onClick={() => { setShowMoreMenu(false); handleClearHistory(); }}
                                className="flex w-full items-center gap-3 border-b border-slate-100 px-5 py-3.5 text-left text-[14px] text-rose-500 active:bg-rose-50"
                            >
                                <Trash size={18} />
                                <span className="flex-1">清除活动记录</span>
                            </button>
                        )}
                    </div>
                    <div className="mx-5 mt-4 flex items-center gap-2 text-[11px] leading-relaxed text-slate-400">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${mcpStatus === 'connected' ? 'bg-emerald-400' : mcpStatus === 'error' ? 'bg-red-400' : 'bg-slate-300'}`} />
                        {mcpStatus === 'connected' ? '小红书 MCP 已连接' : mcpStatus === 'error' ? '小红书 MCP 连接失败' : '小红书 MCP 未检测'}
                        {!mcpEnabled && <span>· 请先在后台配置</span>}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="relative h-full flex flex-col overflow-hidden bg-white">
            {isRunning ? (
                <>
                    <div className="shrink-0 border-b border-slate-100 px-4 py-3" style={{ paddingTop: 'max(0.75rem, var(--chrome-top))' }}>
                        <div className="flex items-center justify-between gap-2">
                            <BackButton onClick={closeApp} className="text-slate-600" />
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                                {char?.avatar ? (
                                    <TokenImg value={char.avatar} alt="" className="h-8 w-8 rounded-full object-cover" />
                                ) : (
                                    <div className="grid h-8 w-8 place-items-center rounded-full bg-rose-50 text-[12px] font-bold text-rose-500">{char?.name?.[0] || '?'}</div>
                                )}
                                <div className="min-w-0">
                                    <div className="truncate text-[14px] font-bold text-slate-800">{char?.name || '角色'} 自由活动中</div>
                                    <div className="mt-0.5 text-[10px] text-slate-400">小红书 · 正在自主刷手机</div>
                                </div>
                            </div>
                            <span className={`h-2 w-2 shrink-0 rounded-full ${mcpStatus === 'connected' ? 'bg-emerald-400' : mcpStatus === 'error' ? 'bg-red-400' : 'bg-slate-300'}`} />
                        </div>
                    </div>
                    {renderLivePanel()}
                </>
            ) : viewMode === 'settings' ? (
                <>
                    <div className="shrink-0 border-b border-slate-100 px-4 py-3" style={{ paddingTop: 'max(0.75rem, var(--chrome-top))' }}>
                        <div className="flex items-center gap-3">
                            <BackButton onClick={() => setViewMode('profile')} className="text-slate-600" />
                            <div className="min-w-0 flex-1">
                                <h1 className="text-[15px] font-bold text-slate-800">后台设置</h1>
                                <p className="mt-0.5 text-[10px] text-slate-400">{char?.name || '角色'} · 自由活动排程</p>
                            </div>
                        </div>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                        {char ? <A10ActivitySettings char={char} apiConfig={apiConfig} /> : <p className="text-xs text-slate-500">请先选择角色。</p>}
                    </div>
                </>
            ) : (
                <>
                    {renderProfile()}
                    <button
                        type="button"
                        aria-label="开始自由活动"
                        onClick={handleStart}
                        disabled={!mcpEnabled || !char}
                        className={`absolute right-4 z-30 grid h-14 w-14 place-items-center rounded-full shadow-lg transition active:scale-90 ${(!mcpEnabled || !char) ? 'cursor-not-allowed bg-slate-200 text-slate-400' : 'bg-[#ff2442] text-white shadow-[0_10px_26px_rgba(255,36,66,0.35)]'}`}
                        style={{ bottom: 'calc(var(--safe-bottom) + 20px)' }}
                    >
                        <Plus size={27} weight="bold" />
                    </button>
                </>
            )}

            {renderCharPicker()}
            {renderDetailModal()}
            {renderOwnedPostModal()}
            {renderClaimPicker()}
            {renderSavedTopicModal()}
            {renderMoreMenu()}
            {confirmDialog && (
                <ConfirmDialog
                    isOpen={confirmDialog.isOpen}
                    title={confirmDialog.title}
                    message={confirmDialog.message}
                    variant={confirmDialog.variant}
                    onConfirm={confirmDialog.onConfirm}
                    onCancel={() => setConfirmDialog(null)}
                />
            )}
        </div>
    );
};

export default XhsFreeRoamApp;
import { useAppShortcut } from '../utils/appShortcutLaunch';
import { AppID as ShortcutAppID } from '../types';
