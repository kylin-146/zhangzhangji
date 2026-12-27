import { DB } from './db';
import type { FriendFeedSource } from './friendFeedSource';
import { fetchWeibo, readWeiboConnection } from './friendFeedWeibo';

export type WeiboFeedMode = 'following' | 'recommend';
export type WeiboAccountKind = 'news' | 'media' | 'brand' | 'stranger' | 'character' | 'self';
export const WEIBO_CHARACTER_POST_CHANCE = 0.35;
export const weiboCharacterAccountId = (characterId: string) => `character:${characterId}`;

export interface WeiboAccount {
    id: string;
    name: string;
    handle?: string;
    avatar?: string;
    kind: WeiboAccountKind;
    verified?: boolean;
    bio?: string;
}

export interface WeiboPost {
    id: string;
    accountId: string;
    text: string;
    createdAt: number;
    images?: string[];
    likes?: number;
    comments?: number;
    reposts?: number;
    topic?: string;
    source: 'simulated' | 'real';
    externalId?: string;
}

export interface WeiboComment {
    id: string;
    postId: string;
    accountId: string;
    text: string;
    createdAt: number;
    replyToId?: string;
}

export interface WeiboDraft {
    id: string;
    text: string;
    images?: string[];
    createdAt: number;
}

export interface WeiboState {
    version: 1;
    accounts: WeiboAccount[];
    follows: string[];
    posts: WeiboPost[];
    comments: WeiboComment[];
    topics: Array<{ id: string; title: string; heat: number }>;
    homeMode: WeiboFeedMode;
    realCursor: string | null;
    lastRefreshAt?: number;
    likedPostIds: string[];
    savedPostIds: string[];
    historyPostIds: string[];
    drafts: WeiboDraft[];
    signedDays: string[];
    claimedTaskIds: string[];
    rewardCents: number;
    vipUntil: number | null;
    superTopicSignIns: Record<string, string[]>;
}

export const WEIBO_APP_STORE_KEY = 'xiaoshouji_weibo_app_v1';

const seedAccounts: WeiboAccount[] = [
    { id: 'news-city', name: '城市快报', handle: '城市快报', kind: 'news', verified: true, bio: '本地新闻、交通与民生' },
    { id: 'news-tech', name: '科技前线', handle: '科技前线', kind: 'news', verified: true, bio: '关注产品、AI 与互联网' },
    { id: 'news-world', name: '环球速览', handle: '环球速览', kind: 'news', verified: true, bio: '国际新闻与每日速报' },
    { id: 'finance-eye', name: '财经观察', handle: '财经观察', kind: 'media', verified: true, bio: '市场、消费与商业' },
    { id: 'stranger-wind', name: '晚风的耳机', handle: '晚风的耳机', kind: 'stranger', bio: '下班以后才开始的夜生活' },
    { id: 'stranger-bread', name: '半夜烤面包', handle: '半夜烤面包', kind: 'stranger', bio: '面包和夜宵都不辜负' },
    { id: 'stranger-pear', name: '不熬夜的梨', handle: '不熬夜的梨', kind: 'stranger', bio: '早睡打卡第 128 天' },
    { id: 'stranger-film', name: '胶片回收站', handle: '胶片回收站', kind: 'stranger', bio: '拍照、冲洗、慢慢看' },
    { id: 'stranger-coffee', name: '咖啡因依赖症', handle: '咖啡因依赖症', kind: 'stranger', bio: '今天也在续杯' },
    { id: 'brand-outdoor', name: '山野户外', handle: '山野户外', kind: 'brand', verified: true, bio: '去风里走一走' },
];

const seedPostTexts: Record<string, string[]> = {
    'news-city': [
        '【早高峰提示】地铁 2 号线部分区间客流较大，赶时间的朋友可以提前一站换乘公交。',
        '今日起，滨江步道夜间照明延长至 22:30，晚饭后散步的人多起来了。',
    ],
    'news-tech': [
        '【新机发布】新旗舰重点升级了影像和续航，起售价与上一代持平，你会考虑换吗？',
        '多款效率工具宣布接入新的本地模型，离线整理会议记录成为新卖点。',
    ],
    'news-world': [
        '【环球速览】多国气象部门发布强降雨预警，部分地区航班出现延误。',
        '国际能源市场今日波动，交易员关注本周即将公布的新库存数据。',
    ],
    'finance-eye': [
        '【财经观察】消费电子板块午后走强，产业链公司订单预期改善。',
        '本周将有多个重要经济数据公布，市场关注消费与就业的边际变化。',
    ],
    'stranger-wind': [
        '戴着耳机沿江走了四十分钟，风比今天开的所有会都好听。',
        '雨停之后路灯特别亮，适合把没说完的话再听一遍。',
    ],
    'stranger-bread': [
        '凌晨一点，烤箱响了一声。今天的黄油卷比昨天更像个枕头。',
        '夜宵吃面包的人，明天早上会感谢现在的自己吗？',
    ],
    'stranger-pear': [
        '今天真的十点半躺下了，打卡。',
        '早睡不是自律，是想把明天还给自己。',
    ],
    'stranger-film': [
        '一卷过期胶片拍完了，冲出来像一场模糊的夏天。',
        '傍晚六点的街角，光落在电线杆上，按下快门就够了。',
    ],
    'stranger-coffee': [
        '今天续了两杯冰美式，胃：你礼貌吗？',
        '咖啡店的小哥已经记住我了，甚至知道我周几需要多加一份浓缩。',
    ],
    'brand-outdoor': [
        '周末露营路线更新：这条溪谷人少、风大，记得带一件防风外套。',
        '出发前检查一遍：水、头灯、雨衣、垃圾袋。山野不留痕。',
    ],
};

const seedPostTopics: Record<string, Array<string | undefined>> = {
    'news-city': ['城市早高峰', '城市早高峰'],
    'news-tech': ['新机发布', 'AI 与工作'],
    'news-world': [undefined, undefined],
    'finance-eye': [undefined, 'AI 与工作'],
    'stranger-wind': [undefined, undefined],
    'stranger-bread': ['周末去哪儿', undefined],
    'stranger-pear': [undefined, undefined],
    'stranger-film': ['周末去哪儿', undefined],
    'stranger-coffee': [undefined, undefined],
    'brand-outdoor': ['春日露营', '春日露营'],
};

const seedTopics = [
    { id: 'topic-commute', title: '城市早高峰', heat: 482000 },
    { id: 'topic-ai-work', title: 'AI 与工作', heat: 361000 },
    { id: 'topic-spring', title: '周末去哪儿', heat: 298000 },
    { id: 'topic-newphone', title: '新机发布', heat: 276000 },
    { id: 'topic-camp', title: '春日露营', heat: 164000 },
];

const freshPostTexts = [
    '刚刚刷到一条很真实的日常：地铁上所有人都靠着门闭眼，像一排正在充电的电池。',
    '今天的热搜看下来，最想说的话其实只有一句：先吃饭。',
    '刚刚有人问我周末有什么安排，我认真想了想：睡觉、吃饭、再睡一觉。',
    '新学的冷知识：面包放冰箱会变硬，但面包店排队会变长。',
    '傍晚的云被风推着走，城市在窗玻璃上缓慢地后退。',
    '如果今天也有一件小事值得记住，那大概是回家路上买到最后一杯热豆浆。',
    '刚看完一场雨，现在轮到风来收拾现场。',
    '今天的选择困难：先充电，还是先吃夜宵？',
];

const seedId = (prefix: string, index: number, createdAt: number) => `${prefix}-${index}-${createdAt.toString(36)}`;

/** 默认账号和内容全部属于微博自己的数据域，不引用朋友圈的帖子。 */
export function createDefaultWeiboState(now = Date.now()): WeiboState {
    const posts: WeiboPost[] = [];
    for (const account of seedAccounts) {
        (seedPostTexts[account.id] || []).forEach((text, index) => {
            const createdAt = now - (posts.length + 1) * 37 * 60 * 1000 - index * 19 * 60 * 1000;
            posts.push({
                id: seedId('sim', posts.length, createdAt),
                accountId: account.id,
                text,
                createdAt,
                likes: 12 + ((posts.length * 37) % 860),
                comments: 2 + ((posts.length * 17) % 120),
                reposts: 1 + ((posts.length * 11) % 70),
                topic: seedPostTopics[account.id]?.[index],
                source: 'simulated',
            });
        });
    }
    return {
        version: 1,
        accounts: seedAccounts,
        follows: ['news-city', 'news-tech', 'finance-eye', 'stranger-wind', 'stranger-bread'],
        posts: posts.sort((a, b) => b.createdAt - a.createdAt),
        comments: [],
        topics: seedTopics,
        homeMode: 'recommend',
        realCursor: null,
        likedPostIds: [],
        savedPostIds: [],
        historyPostIds: [],
        drafts: [],
        signedDays: [],
        claimedTaskIds: [],
        rewardCents: 0,
        vipUntil: null,
        superTopicSignIns: {},
    };
}

let cache: WeiboState | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

export function subscribeWeiboAppState(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function normalizeState(raw: unknown): WeiboState {
    const value = raw && typeof raw === 'object' ? raw as Partial<WeiboState> : {};
    const accounts = Array.isArray(value.accounts) ? value.accounts.filter((item): item is WeiboAccount => !!item && typeof item.id === 'string' && typeof item.name === 'string') : [];
    const posts = Array.isArray(value.posts) ? value.posts
        .filter((item): item is WeiboPost => !!item && typeof item.id === 'string' && typeof item.accountId === 'string' && typeof item.text === 'string')
        .map(item => {
            const sourceList = seedPostTexts[item.accountId];
            const seedIndex = sourceList?.indexOf(item.text) ?? -1;
            return seedIndex >= 0
                ? { ...item, topic: seedPostTopics[item.accountId]?.[seedIndex] }
                : item;
        }) : [];
    if (!accounts.length || !posts.length) return createDefaultWeiboState();
    const idList = (input: unknown, limit: number) => Array.isArray(input)
        ? [...new Set(input.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 120))].slice(-limit)
        : [];
    const recentIds = (input: unknown, limit: number) => Array.isArray(input)
        ? [...new Set(input.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 120))].slice(0, limit)
        : [];
    const drafts = Array.isArray(value.drafts) ? value.drafts.flatMap(item => {
        if (!item || typeof item !== 'object') return [];
        const draft = item as Partial<WeiboDraft>;
        if (typeof draft.id !== 'string' || typeof draft.text !== 'string' || !draft.text.trim()) return [];
        const images = Array.isArray(draft.images) ? draft.images.filter((image): image is string => typeof image === 'string' && image.length > 0 && image.length <= 2_000_000).slice(0, 9) : [];
        return [{ id: draft.id, text: draft.text.slice(0, 2000), createdAt: typeof draft.createdAt === 'number' ? draft.createdAt : Date.now(),
            ...(images.length ? { images } : {}) }];
    }).slice(-50) : [];
    const superTopicSignIns: Record<string, string[]> = {};
    if (value.superTopicSignIns && typeof value.superTopicSignIns === 'object' && !Array.isArray(value.superTopicSignIns)) {
        for (const [topicId, days] of Object.entries(value.superTopicSignIns)) {
            if (!topicId || topicId.length > 100 || !Array.isArray(days)) continue;
            superTopicSignIns[topicId] = idList(days.map(day => typeof day === 'string' ? day.slice(0, 20) : day), 400);
        }
    }
    return {
        version: 1,
        accounts,
        follows: Array.isArray(value.follows) ? value.follows.filter((id): id is string => typeof id === 'string') : [],
        posts,
        comments: Array.isArray(value.comments) ? value.comments.filter((item): item is WeiboComment =>
            !!item && typeof item.id === 'string' && typeof item.postId === 'string' && typeof item.accountId === 'string' && typeof item.text === 'string' && posts.some(post => post.id === item.postId))
            .map(item => ({ ...item, text: item.text.slice(0, 600), createdAt: Number.isFinite(item.createdAt) ? item.createdAt : 0 })).slice(-1000) : [],
        topics: Array.isArray(value.topics) ? value.topics.filter((item): item is { id: string; title: string; heat: number } => !!item && typeof item.id === 'string' && typeof item.title === 'string') : seedTopics,
        homeMode: value.homeMode === 'recommend' ? 'recommend' : 'following',
        realCursor: typeof value.realCursor === 'string' ? value.realCursor : null,
        lastRefreshAt: typeof value.lastRefreshAt === 'number' ? value.lastRefreshAt : undefined,
        likedPostIds: idList(value.likedPostIds, 500),
        savedPostIds: idList(value.savedPostIds, 500),
        historyPostIds: recentIds(value.historyPostIds, 200),
        drafts,
        signedDays: idList(value.signedDays, 400),
        claimedTaskIds: idList(value.claimedTaskIds, 500),
        rewardCents: typeof value.rewardCents === 'number' && Number.isFinite(value.rewardCents) ? Math.max(0, Math.round(value.rewardCents)) : 0,
        vipUntil: typeof value.vipUntil === 'number' && Number.isFinite(value.vipUntil) ? value.vipUntil : null,
        superTopicSignIns,
    };
}

export async function readWeiboAppState(): Promise<WeiboState> {
    if (cache) return cache;
    const raw = await DB.getAsset(WEIBO_APP_STORE_KEY);
    if (!raw) {
        cache = createDefaultWeiboState();
        await DB.saveAsset(WEIBO_APP_STORE_KEY, JSON.stringify(cache));
        return cache;
    }
    try { cache = normalizeState(JSON.parse(raw)); }
    catch { cache = createDefaultWeiboState(); await DB.saveAsset(WEIBO_APP_STORE_KEY, JSON.stringify(cache)); }
    return cache;
}

export async function saveWeiboAppState(next: WeiboState): Promise<void> {
    cache = next;
    await DB.saveAsset(WEIBO_APP_STORE_KEY, JSON.stringify(next));
    emit();
}

export async function updateWeiboAppState(updater: (current: WeiboState) => WeiboState): Promise<WeiboState> {
    const current = await readWeiboAppState();
    const next = updater(current);
    await saveWeiboAppState(next);
    return next;
}

export function weiboFeedPosts(state: WeiboState, mode: WeiboFeedMode): WeiboPost[] {
    const followed = new Set(state.follows);
    return state.posts
        .filter(post => post.accountId !== 'self')
        .filter(post => mode === 'following' ? followed.has(post.accountId) : !followed.has(post.accountId))
        .sort((a, b) => b.createdAt - a.createdAt);
}

/** Record a post open without exposing a second list of view counters. */
export function recordWeiboPostView(state: WeiboState, postId: string): WeiboState {
    if (!postId || !state.posts.some(post => post.id === postId)) return state;
    return { ...state, historyPostIds: [postId, ...state.historyPostIds.filter(id => id !== postId)].slice(0, 200) };
}

export function toggleWeiboPostLike(state: WeiboState, postId: string): WeiboState {
    const liked = state.likedPostIds.includes(postId);
    return {
        ...state,
        likedPostIds: liked ? state.likedPostIds.filter(id => id !== postId) : [...state.likedPostIds, postId].slice(-500),
        posts: state.posts.map(post => post.id === postId
            ? { ...post, likes: Math.max(0, (post.likes || 0) + (liked ? -1 : 1)) }
            : post),
    };
}

export function toggleWeiboPostSaved(state: WeiboState, postId: string): WeiboState {
    return { ...state, savedPostIds: state.savedPostIds.includes(postId)
        ? state.savedPostIds.filter(id => id !== postId)
        : [...state.savedPostIds, postId].slice(-500) };
}

export function saveWeiboDraftState(state: WeiboState, draft: WeiboDraft): WeiboState {
    if (!draft.id || !draft.text.trim()) return state;
    const saved = { ...draft, text: draft.text.slice(0, 2000), images: draft.images?.slice(0, 9) };
    return { ...state, drafts: [saved, ...state.drafts.filter(item => item.id !== draft.id)].slice(0, 50) };
}

export function removeWeiboDraftState(state: WeiboState, id: string): WeiboState {
    return { ...state, drafts: state.drafts.filter(draft => draft.id !== id) };
}

export function signWeiboDay(state: WeiboState, day: string): WeiboState {
    if (!day || state.signedDays.includes(day)) return state;
    return { ...state, signedDays: [...state.signedDays, day].slice(-400), rewardCents: state.rewardCents + 10 };
}

export function claimWeiboTask(state: WeiboState, taskKey: string, rewardCents: number): WeiboState {
    if (!taskKey || state.claimedTaskIds.includes(taskKey)) return state;
    return { ...state, claimedTaskIds: [...state.claimedTaskIds, taskKey].slice(-500), rewardCents: state.rewardCents + Math.max(0, Math.round(rewardCents)) };
}

export function signWeiboSuperTopic(state: WeiboState, topicId: string, day: string): WeiboState {
    if (!topicId || !day) return state;
    const days = state.superTopicSignIns[topicId] || [];
    if (days.includes(day)) return state;
    return { ...state, superTopicSignIns: { ...state.superTopicSignIns, [topicId]: [...days, day].slice(-400) } };
}

export interface WeiboCharacterIdentity { id: string; name: string; avatar?: string; description?: string }

/** Only mirror account identity; existing posts and follow choices stay in Weibo's own store. */
export function syncWeiboCharacterAccounts(state: WeiboState, characters: WeiboCharacterIdentity[]): WeiboState {
    let accounts = state.accounts;
    for (const character of characters) {
        if (!character.id || !character.name.trim()) continue;
        const id = weiboCharacterAccountId(character.id);
        const index = accounts.findIndex(account => account.id === id);
        const account: WeiboAccount = { id, kind: 'character', name: character.name, avatar: character.avatar, bio: character.description?.slice(0, 80) };
        if (index < 0) accounts = [...accounts, account];
        else if (accounts[index].name !== account.name || accounts[index].avatar !== account.avatar || accounts[index].bio !== account.bio) {
            accounts = accounts.map((old, position) => position === index ? account : old);
        }
    }
    return accounts === state.accounts ? state : { ...state, accounts };
}

/** Called once per manual refresh; avoid repeating the last few posts by the same role. */
export function pickWeiboCharacter(state: WeiboState, characters: WeiboCharacterIdentity[], random = Math.random): WeiboCharacterIdentity | null {
    if (random() >= WEIBO_CHARACTER_POST_CHANCE) return null;
    const eligible = characters.filter(character => character.id && character.name.trim() &&
        !state.posts.slice(0, 3).some(post => post.accountId === weiboCharacterAccountId(character.id)));
    return eligible.length ? eligible[Math.floor(random() * eligible.length)] : null;
}

export function appendWeiboCharacterPost(state: WeiboState, character: WeiboCharacterIdentity, text: string, now = Date.now()): WeiboState {
    const content = text.trim().slice(0, 1000);
    if (!content || !state.accounts.some(account => account.id === weiboCharacterAccountId(character.id))) return state;
    const recent = state.posts.filter(post => post.accountId === weiboCharacterAccountId(character.id)).slice(0, 20);
    if (recent.some(post => post.text.trim() === content)) return state;
    const post: WeiboPost = { id: `role-${crypto.randomUUID()}`, accountId: weiboCharacterAccountId(character.id),
        text: content, createdAt: now, source: 'simulated', likes: 0, comments: 0, reposts: 0 };
    return { ...state, posts: [post, ...state.posts] };
}

export function addWeiboComment(state: WeiboState, comment: WeiboComment): WeiboState {
    const text = comment.text.trim().slice(0, 600);
    if (!text || !state.posts.some(post => post.id === comment.postId) || state.comments.some(item => item.id === comment.id)) return state;
    if (comment.replyToId && !state.comments.some(item => item.id === comment.replyToId && item.postId === comment.postId)) return state;
    return { ...state,
        comments: [...state.comments, { ...comment, text }].slice(-1000),
        posts: state.posts.map(post => post.id === comment.postId ? { ...post, comments: (post.comments || 0) + 1 } : post),
    };
}

export function appendSimulatedWeiboPosts(state: WeiboState, count = 3): WeiboState {
    const strangerAccounts = state.accounts.filter(account => account.kind === 'stranger' || account.kind === 'brand');
    if (!strangerAccounts.length) return state;
    const now = Date.now();
    const newPosts: WeiboPost[] = Array.from({ length: count }, (_, index) => {
        const account = strangerAccounts[(state.posts.length + index) % strangerAccounts.length];
        const text = freshPostTexts[(state.posts.length + index * 3) % freshPostTexts.length];
        return {
            id: seedId('fresh', state.posts.length + index, now + index),
            accountId: account.id,
            text,
            createdAt: now + index * 1000,
            likes: 5 + ((state.posts.length * 13 + index * 7) % 190),
            comments: 1 + ((state.posts.length + index * 5) % 48),
            reposts: 0 + ((state.posts.length * 3 + index) % 24),
            source: 'simulated',
        };
    });
    return {
        ...state,
        posts: [...newPosts, ...state.posts].sort((a, b) => b.createdAt - a.createdAt),
        lastRefreshAt: now,
    };
}

export async function syncRealWeiboFollowing(state: WeiboState): Promise<{ state: WeiboState; changed: boolean; warning?: string }> {
    if (!readWeiboConnection()) return { state, changed: false, warning: '还没有连接真实微博；当前显示微博内置的模拟内容。' };
    try {
        const [followingAccounts, timeline] = await Promise.all([
            fetchWeibo('followingAccounts', { page: 1, cursor: '' }),
            fetchWeibo('following', { cursor: state.realCursor || '0' }),
        ]);
        const next = { ...state, accounts: [...state.accounts], follows: [...state.follows], posts: [...state.posts] };
        const addAccount = (account: WeiboAccount) => {
            if (!next.accounts.some(item => item.id === account.id)) next.accounts.push(account);
            if (!next.follows.includes(account.id)) next.follows.push(account.id);
        };
        for (const account of followingAccounts.accounts || []) {
            addAccount({
                id: `weibo:${account.uid}`,
                name: account.name,
                handle: account.uid,
                avatar: account.avatar,
                kind: 'stranger',
                bio: account.description,
            });
        }
        const addPost = (source: FriendFeedSource) => {
            if (!source.externalId) return;
            const id = `weibo:${source.externalId}`;
            if (next.posts.some(post => post.id === id)) return;
            const accountId = `weibo:${source.accountId || source.author}`;
            if (!next.accounts.some(account => account.id === accountId)) {
                next.accounts.push({ id: accountId, name: source.author, handle: source.accountId, avatar: source.authorAvatar, kind: 'stranger', bio: '' });
            }
            if (!next.follows.includes(accountId)) next.follows.push(accountId);
            next.posts.unshift({
                id,
                accountId,
                text: source.text,
                createdAt: source.publishedAt || source.fetchedAt || Date.now(),
                images: source.images?.map(image => image.url).filter(Boolean),
                source: 'real',
                externalId: source.externalId,
                likes: 0,
                comments: 0,
                reposts: 0,
            });
        };
        for (const source of timeline.posts || []) addPost(source);
        next.realCursor = timeline.nextCursor || null;
        const hasReal = timeline.posts?.some(source => !!source.externalId) || false;
        return { state: next, changed: hasReal, warning: timeline.posts?.length ? undefined : '真实微博关注流这次没有返回新内容。' };
    } catch (error) {
        return { state, changed: false, warning: error instanceof Error ? error.message : '真实微博同步失败' };
    }
}
