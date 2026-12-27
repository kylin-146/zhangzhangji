import { openDB } from './db';
import type { Fanwork } from './fanworks';

/** 与长篇作品共用同人创作的备份/存储分类前缀，旧 listFanworks 会安全忽略这些记录。 */
export const FANWORK_COMMUNITY_PREFIX = 'xiaoshouji_fanwork_v1:community:';
const REALM_PREFIX = `${FANWORK_COMMUNITY_PREFIX}realm:`;
const POST_PREFIX = `${FANWORK_COMMUNITY_PREFIX}post:`;
const READER_PREFIX = `${FANWORK_COMMUNITY_PREFIX}reader:`;
const META_PREFIX = `${FANWORK_COMMUNITY_PREFIX}meta:`;

export type FanworkRealmTone = 'rose' | 'mint' | 'sky' | 'lavender' | 'peach' | 'butter' | 'berry' | 'ocean';

export const FANWORK_REALM_TONES: Record<FanworkRealmTone, string> = {
    rose: 'linear-gradient(135deg,#fff0f4 0%,#ffd8e4 100%)',
    mint: 'linear-gradient(135deg,#eefcf7 0%,#c9f2e7 100%)',
    sky: 'linear-gradient(135deg,#eff7ff 0%,#d2e8ff 100%)',
    lavender: 'linear-gradient(135deg,#f6f1ff 0%,#e3d8ff 100%)',
    peach: 'linear-gradient(135deg,#fff5ec 0%,#ffe1cd 100%)',
    butter: 'linear-gradient(135deg,#fffceb 0%,#ffefb0 100%)',
    berry: 'linear-gradient(135deg,#fff1f8 0%,#f3d4ec 100%)',
    ocean: 'linear-gradient(135deg,#edf9ff 0%,#c7ecf5 100%)',
};

export const FANWORK_REALM_EMOJIS = ['✨', '📖', '📚', '🎨', '🎧', '🎬', '🧶', '🎭', '🧸', '🛍️', '🎮', '🎪', '🌈', '🍓'];

export interface FanworkRealm {
    id: string;
    name: string;
    description: string;
    emoji: string;
    tone: FanworkRealmTone;
    source: 'builtin' | 'custom' | 'random';
    createdAt: number;
}

export type FanworkRealmDraft = Pick<FanworkRealm, 'name' | 'description' | 'emoji' | 'tone'> & { source?: FanworkRealm['source'] };

export const BUILT_IN_FANWORK_REALMS: readonly FanworkRealm[] = [
    { id: 'builtin-literature', name: '同人文', emoji: '📖', description: '短篇、脑洞与书单安利', tone: 'rose', source: 'builtin', createdAt: 0 },
    { id: 'builtin-serial', name: '连载', emoji: '📚', description: '长篇连载、更新手记与追更', tone: 'sky', source: 'builtin', createdAt: 0 },
    { id: 'builtin-audiobook', name: '听书', emoji: '🎧', description: '广播剧、有声书与翻唱', tone: 'lavender', source: 'builtin', createdAt: 0 },
    { id: 'builtin-video', name: '视频', emoji: '🎬', description: '剪辑、手书、配音与踩点', tone: 'peach', source: 'builtin', createdAt: 0 },
    { id: 'builtin-illustration', name: '插画', emoji: '🎨', description: '角色图、场景与摸鱼图楼', tone: 'mint', source: 'builtin', createdAt: 0 },
    { id: 'builtin-handmade', name: '手作', emoji: '🧶', description: '粘土、羊毛毡与自制周边', tone: 'butter', source: 'builtin', createdAt: 0 },
    { id: 'builtin-cosplay', name: 'Cosplay', emoji: '🎭', description: '正片、妆造、假发与漫展返图', tone: 'berry', source: 'builtin', createdAt: 0 },
    { id: 'builtin-stall', name: '太太摆摊', emoji: '🛍️', description: '无料交换、摊位预告与约稿', tone: 'ocean', source: 'builtin', createdAt: 0 },
    { id: 'builtin-original', name: '原创OC', emoji: '✨', description: '原创角色、世界观与设定集', tone: 'lavender', source: 'builtin', createdAt: 0 },
    { id: 'builtin-simulation', name: '互动模拟', emoji: '🎮', description: '语录、小剧场与互动脑洞', tone: 'mint', source: 'builtin', createdAt: 0 },
];

const RANDOM_REALM_POOL: FanworkRealmDraft[] = [
    { name: '手书动画', emoji: '🎞️', description: '手书、逐帧与动态分镜', tone: 'peach' },
    { name: '同人音乐', emoji: '🎵', description: '填词、翻唱、原创角色曲', tone: 'lavender' },
    { name: '原创小说', emoji: '✍️', description: '原创故事、世界观与连载', tone: 'rose' },
    { name: '漫展前线', emoji: '🎪', description: '返图、见闻与摊位打卡', tone: 'butter' },
    { name: '谷美摆阵', emoji: '🧸', description: '谷子摆阵、收纳与开箱', tone: 'berry' },
    { name: '同人游戏', emoji: '🕹️', description: '二创游戏、跑团与互动企划', tone: 'mint' },
    { name: '视觉小说', emoji: '🌌', description: '文字冒险、分支剧情与设定', tone: 'sky' },
    { name: '印章手帐', emoji: '📔', description: '印章、拼贴与同人周边手帐', tone: 'peach' },
    { name: '摄影约拍', emoji: '📷', description: '角色摄影、外景与棚拍', tone: 'ocean' },
    { name: '娃圈日常', emoji: '🎀', description: '棉花娃、OB11 与换装', tone: 'berry' },
    { name: '每周追番', emoji: '📺', description: '新番感想、截图与预测', tone: 'sky' },
    { name: '同人文评', emoji: '💬', description: '长评、拆解与作品推荐', tone: 'rose' },
];

export interface FanworkCommunityIdentity {
    key: string;
    name: string;
    avatar?: string;
}

export interface FanworkSocialComment {
    id: string;
    actorKey: string;
    authorName: string;
    text: string;
    createdAt: number;
}

export interface FanworkSocialPost {
    id: string;
    surface: 'square' | 'realm';
    realmId?: string;
    authorKey: string;
    authorName: string;
    authorAvatar?: string;
    title?: string;
    text: string;
    tags: string[];
    createdAt: number;
    likedBy: string[];
    comments: FanworkSocialComment[];
    generated: boolean;
}

export interface FanworkReaderState {
    saved: string[];
    history: string[];
    followedRealms: string[];
}

export const emptyFanworkReaderState = (): FanworkReaderState => ({ saved: [], history: [], followedRealms: [] });
export const fanworkTargetKey = (kind: 'work' | 'post' | 'realm', id: string) => `${kind}:${id}`;
const parseTarget = (value: string): { kind: 'work' | 'post' | 'realm'; id: string } | null => {
    const match = /^(work|post|realm):(.+)$/.exec(value);
    return match ? { kind: match[1] as 'work' | 'post' | 'realm', id: match[2] } : null;
};

function parseRow<T>(row: { id: string; data: string } | undefined, predicate: (value: any) => boolean): T | null {
    if (!row) return null;
    try {
        const value = JSON.parse(row.data);
        return predicate(value) ? value as T : null;
    } catch { return null; }
}

async function readRows<T>(prefix: string, predicate: (value: any) => boolean): Promise<T[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('assets', 'readonly');
        const request = tx.objectStore('assets').getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
        request.onsuccess = () => resolve((request.result as { id: string; data: string }[]).map(row => parseRow<T>(row, predicate)).filter((value): value is T => !!value));
        request.onerror = () => reject(request.error);
        tx.onabort = () => reject(tx.error || new Error('同人社区读取失败'));
    });
}

async function putRow(id: string, data: unknown): Promise<void> {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('assets', 'readwrite');
        tx.objectStore('assets').put({ id, data: JSON.stringify(data) });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('同人社区保存失败'));
        tx.onabort = () => reject(tx.error || new Error('同人社区保存失败'));
    });
}

export async function listFanworkRealms(): Promise<FanworkRealm[]> {
    const custom = await readRows<FanworkRealm>(REALM_PREFIX, value => typeof value?.id === 'string' && typeof value?.name === 'string' && typeof value?.emoji === 'string');
    return [...BUILT_IN_FANWORK_REALMS, ...custom.filter(realm => !BUILT_IN_FANWORK_REALMS.some(builtin => builtin.id === realm.id)).sort((a, b) => a.createdAt - b.createdAt)];
}

export async function createFanworkRealm(input: FanworkRealmDraft): Promise<FanworkRealm> {
    const name = input.name.trim().slice(0, 16);
    const description = input.description.trim().slice(0, 60);
    if (!name) throw new Error('请填写领域名称');
    const existing = await listFanworkRealms();
    if (existing.some(realm => realm.name.toLowerCase() === name.toLowerCase())) throw new Error('已经有同名领域了');
    const realm: FanworkRealm = {
        id: crypto.randomUUID(), name,
        description: description || '等待同好一起补充这个领域',
        emoji: input.emoji.trim().slice(0, 8) || '✨',
        tone: input.tone in FANWORK_REALM_TONES ? input.tone : 'lavender',
        source: input.source === 'random' ? 'random' : 'custom', createdAt: Date.now(),
    };
    await putRow(`${REALM_PREFIX}${realm.id}`, realm);
    return realm;
}

export function pickRandomFanworkRealm(existing: Pick<FanworkRealm, 'name'>[], random = Math.random): FanworkRealmDraft {
    const names = new Set(existing.map(realm => realm.name));
    const unused = RANDOM_REALM_POOL.filter(template => !names.has(template.name));
    const pool = unused.length ? unused : RANDOM_REALM_POOL;
    const picked = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] || pool[0];
    return { ...picked, source: 'random' };
}

function parseSocialPost(value: any): boolean {
    return typeof value?.id === 'string' && (value.surface === 'square' || value.surface === 'realm') && typeof value.text === 'string'
        && typeof value.authorKey === 'string' && typeof value.authorName === 'string';
}

export async function listFanworkSocialPosts(): Promise<FanworkSocialPost[]> {
    const rows = await readRows<FanworkSocialPost>(POST_PREFIX, parseSocialPost);
    return rows.map(post => ({ ...post, title: typeof post.title === 'string' ? post.title : undefined, tags: Array.isArray(post.tags) ? post.tags : [], likedBy: Array.isArray(post.likedBy) ? post.likedBy : [], comments: Array.isArray(post.comments) ? post.comments : [] })).sort((a, b) => b.createdAt - a.createdAt);
}

export interface FanworkSocialPostInput {
    surface: FanworkSocialPost['surface'];
    realmId?: string;
    authorKey: string;
    authorName: string;
    authorAvatar?: string;
    title?: string;
    text: string;
    tags?: string[];
    createdAt?: number;
    likedBy?: string[];
    generated?: boolean;
}

export async function saveFanworkSocialPost(input: FanworkSocialPostInput): Promise<FanworkSocialPost> {
    const text = input.text.trim().slice(0, input.surface === 'square' ? 2000 : 5000);
    const title = input.surface === 'realm' ? (input.title || '').trim().slice(0, 80) : undefined;
    if (!text) throw new Error(input.surface === 'square' ? '请写下说说的内容' : '请填写推荐正文');
    if (input.surface === 'realm' && !title) throw new Error('请填写推荐标题');
    if (input.surface === 'realm' && !input.realmId) throw new Error('请选择推荐领域');
    const post: FanworkSocialPost = {
        id: crypto.randomUUID(), surface: input.surface, ...(input.surface === 'realm' ? { realmId: input.realmId, title } : {}),
        authorKey: input.authorKey, authorName: input.authorName.slice(0, 40), ...(input.authorAvatar ? { authorAvatar: input.authorAvatar } : {}),
        text, tags: [...new Set((input.tags || []).map(tag => tag.trim().slice(0, 20)).filter(Boolean))].slice(0, 8),
        createdAt: input.createdAt ?? Date.now(),
        likedBy: [...new Set(input.likedBy || [])], comments: [], generated: input.generated === true,
    };
    await putRow(`${POST_PREFIX}${post.id}`, post);
    return post;
}

async function changePost(id: string, change: (post: FanworkSocialPost) => FanworkSocialPost): Promise<FanworkSocialPost> {
    const rows = await listFanworkSocialPosts();
    const previous = rows.find(post => post.id === id);
    if (!previous) throw new Error('说说已不存在');
    const next = change(previous);
    await putRow(`${POST_PREFIX}${id}`, next);
    return next;
}

export async function toggleFanworkSocialLike(id: string, actorKey: string): Promise<FanworkSocialPost> {
    return changePost(id, post => ({ ...post, likedBy: post.likedBy.includes(actorKey) ? post.likedBy.filter(key => key !== actorKey) : [...post.likedBy, actorKey] }));
}

export async function commentFanworkSocialPost(id: string, input: { actorKey: string; authorName: string; text: string }): Promise<FanworkSocialPost> {
    const text = input.text.trim().slice(0, 600);
    if (!text) throw new Error('请填写评论');
    return changePost(id, post => ({ ...post, comments: [...post.comments, { id: crypto.randomUUID(), actorKey: input.actorKey, authorName: input.authorName, text, createdAt: Date.now() }] }));
}

export async function deleteFanworkSocialPost(id: string, actorKey: string): Promise<void> {
    const rows = await listFanworkSocialPosts();
    const post = rows.find(item => item.id === id);
    if (!post) return;
    if (post.authorKey !== actorKey) throw new Error('只能删除自己的说说');
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('assets', 'readwrite');
        tx.objectStore('assets').delete(`${POST_PREFIX}${id}`);
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
}

export const FANWORK_GUEST_PERSONAS: readonly FanworkCommunityIdentity[] = [
    { key: 'guest:tangerine', name: '橘子汽水', avatar: '橘' },
    { key: 'guest:milk-tea', name: '半糖奶茶', avatar: '糖' },
    { key: 'guest:strawberry', name: '草莓大福', avatar: '莓' },
    { key: 'guest:cloud', name: '云朵收集员', avatar: '云' },
    { key: 'guest:cat', name: '路过的小猫', avatar: '猫' },
    { key: 'guest:star', name: '追番小行星', avatar: '星' },
    { key: 'guest:rabbit', name: '月兔糖', avatar: '兔' },
    { key: 'guest:peach', name: '蜜桃乌龙', avatar: '桃' },
];

const SQUARE_TEMPLATES: ReadonlyArray<{ text: string; tags: string[] }> = [
    { text: '今晚的更新终于写到名场面了，写的时候比看的时候还紧张。先插个小旗，明天继续爆肝。', tags: ['码字日常', '同人文'] },
    { text: '刚逛完漫展回来，脚已经不是自己的了，但袋子里的谷子让我满血复活。', tags: ['漫展', '谷子'] },
    { text: '这个月的番单已经排满，热血、悬疑、治愈各来一部。谁懂同时追三部的快乐。', tags: ['追番', '补番'] },
    { text: '摸鱼画了一只 Q 版，虽然比例又跑偏了，但可爱就是正义。', tags: ['摸鱼', '插画'] },
    { text: '听广播剧听到凌晨，声线一出来直接清醒。明天还要早起，救命。', tags: ['广播剧', '听书'] },
    { text: '出 Cos 最开心的不是快门，是拍完和同好蹲在路边拆假发夹。', tags: ['Cosplay', '漫展'] },
    { text: '给自推做了一个小挂件，剪到手软，但是成品也太可爱了吧。', tags: ['手作', '谷子'] },
    { text: '剪辑到第三版才找到合适的 BGM，这次一定要让全世界看到这个转场。', tags: ['二创剪辑', '安利'] },
    { text: '原创 OC 的世界观又扩了三千字，主线没动，支线已经能出设定集。', tags: ['原创OC', '世界观'] },
    { text: '卡文的时候就去翻评论，看到有人催更突然又有动力了。今天也谢谢每一个留言的人。', tags: ['创作日常', '同人文'] },
    { text: '把手机里存了三个月的参考图整理成灵感板，终于知道下一张图要画什么了。', tags: ['灵感板', '绘画'] },
    { text: '无料还剩最后几份，准备在下一场漫展带过去交换。希望遇到有缘的同好。', tags: ['无料交换', '太太摆摊'] },
    { text: '有没有人和我一样，看完一部番之后要缓三天才舍得打开下一部。', tags: ['追番', '二次元日常'] },
    { text: '今天也是为别人的绝美爱情流泪的一天。先把这份心动记下来，回头写进文里。', tags: ['嗑到了', '同人文'] },
    { text: '试着用新的修音方式翻唱了角色曲，虽然还有一点抖，但唱得很开心。', tags: ['翻唱', '同人音乐'] },
    { text: '跑团的新剧本终于把大家的角色串进同一条故事线了，周末见分晓。', tags: ['跑团', '互动模拟'] },
];

const REALM_TEMPLATES: Record<string, ReadonlyArray<{ title: string; text: string; tags: string[] }>> = {
    'builtin-literature': [{ title: '求文｜想看那种吵吵闹闹又彼此兜底的同行感', text: '最好是长篇，前面互相嫌弃，后面在关键时刻把后背交给对方。有没有已经完结的宝藏同人？评论区互相安利一下。', tags: ['求文', '同人文', '书单'] }],
    'builtin-serial': [{ title: '连载手记｜第三章终于把伏笔收回来了', text: '写的时候一直担心节奏慢，今天回头看，原来前面每一次停顿都是为了这一章。下一章准备换一个视角。', tags: ['连载', '写作手记'] }],
    'builtin-audiobook': [{ title: '睡前听书清单｜这几集声线也太贴脸了', text: '最近通勤路上在听这一部，情绪转折处理得很细腻。附上最戳我的三句台词，欢迎补充同好。', tags: ['听书', '广播剧'] }],
    'builtin-video': [{ title: '二创剪辑｜这个踩点我能看十遍', text: '从选曲到转场都很顺，尤其是副歌前那一个回眸，和鼓点严丝合缝。把这份快乐分享给还没看过的人。', tags: ['二创剪辑', '踩点'] }],
    'builtin-illustration': [{ title: '摸鱼图楼｜今天的配色是蜜桃汽水', text: '尝试了更柔和的粉橘配色，光从侧后方打过来，头发边缘留了一点暖光。下一张想画雨天的场景。', tags: ['插画', '配色'] }],
    'builtin-handmade': [{ title: '手作记录｜第一次做羊毛毡还不算翻车', text: '戳了整整一个下午，虽然耳朵有点歪，但是摆在桌上看它一眼心情就会变好。', tags: ['手作', '羊毛毡'] }],
    'builtin-cosplay': [{ title: '漫展返图｜妆造和假发终于救回来了', text: '这次把假发分缝重新烫了一遍，眼妆也按角色改了颜色。感谢当天的摄影和一起排队的小伙伴。', tags: ['Cosplay', '漫展返图'] }],
    'builtin-stall': [{ title: '太太摆摊｜无料交换成功，收获一整袋快乐', text: '准备了三十份小方卡和十份贴纸，开场半小时就换得差不多了。下次想试试新的摊位布置。', tags: ['太太摆摊', '无料'] }],
    'builtin-original': [{ title: 'OC 档案｜把世界观里最喜欢的角落画出来了', text: '是角色一直提起的那座旧站台。海报上的时间停在最后一班车，细节藏了一个和主线有关的小彩蛋。', tags: ['原创OC', '世界观'] }],
    'builtin-simulation': [{ title: '互动脑洞｜如果和 TA 一起逛同人展', text: '从进场先买什么、排哪个摊位，到逛累了蹲在角落分一杯汽水。把你们想选的路线写下来，下一篇就按评论写。', tags: ['互动模拟', '同人展'] }],
};

const seedLikes = (random: () => number): string[] => {
    const count = 2 + Math.floor(random() * 18);
    return Array.from({ length: count }, (_, index) => `guest:lurker-${Math.floor(random() * 1_000_000)}-${index}`);
};

export function buildSquarePostSeeds(input: { characters: FanworkCommunityIdentity[]; now?: number; count?: number; random?: () => number; existingTexts?: readonly string[] }): FanworkSocialPostInput[] {
    const now = input.now ?? Date.now();
    const count = Math.max(1, input.count ?? 6);
    const random = input.random ?? Math.random;
    const existing = new Set(input.existingTexts || []);
    const characterCount = Math.min(input.characters.length, Math.max(1, count - 2));
    const guests = FANWORK_GUEST_PERSONAS;
    const authors: FanworkCommunityIdentity[] = [
        ...input.characters.slice(0, characterCount),
        ...Array.from({ length: Math.max(count - characterCount, 0) }, (_, index) => guests[(index + Math.floor(random() * guests.length)) % guests.length]),
    ].slice(0, count);
    let available = SQUARE_TEMPLATES.filter(template => !existing.has(template.text));
    if (!available.length) available = [...SQUARE_TEMPLATES];
    return authors.map((author, index) => {
        const template = available[(Math.floor(random() * available.length) + index) % available.length];
        return {
            surface: 'square', authorKey: author.key, authorName: author.name, ...(author.avatar ? { authorAvatar: author.avatar } : {}),
            text: template.text, tags: template.tags, createdAt: now - index * 23 * 60 * 1000,
            likedBy: seedLikes(random), generated: true,
        };
    });
}

export function buildRealmPostSeeds(input: { realms: FanworkRealm[]; characters: FanworkCommunityIdentity[]; realmId?: string; now?: number; count?: number; random?: () => number; existingTexts?: readonly string[] }): FanworkSocialPostInput[] {
    const now = input.now ?? Date.now();
    const random = input.random ?? Math.random;
    const existing = new Set(input.existingTexts || []);
    const targets = input.realmId ? input.realms.filter(realm => realm.id === input.realmId) : input.realms.filter(realm => REALM_TEMPLATES[realm.id]);
    const count = Math.max(1, input.count ?? targets.length);
    const identities = [...input.characters, ...FANWORK_GUEST_PERSONAS];
    return Array.from({ length: count }, (_, index) => {
        const realm = targets[index % targets.length];
        const templates = REALM_TEMPLATES[realm.id] || [{ title: `宝藏领域安利｜${realm.name}`, text: `最近发现「${realm.name}」这个领域也太好逛了：${realm.description}。有没有同好来补充入坑指南？`, tags: [realm.name, '入坑安利'] }];
        const available = templates.filter(template => !existing.has(`${realm.id}:${template.title}`));
        const template = (available.length ? available : templates)[Math.floor(random() * (available.length || templates.length)) % (available.length || templates.length)];
        const author = index === 0 && input.characters.length
            ? input.characters[0]
            : identities[(Math.floor(random() * identities.length) + index) % identities.length];
        return {
            surface: 'realm', realmId: realm.id, title: template.title, text: template.text, tags: template.tags,
            authorKey: author.key, authorName: author.name, ...(author.avatar ? { authorAvatar: author.avatar } : {}),
            createdAt: now - index * 11 * 60 * 1000, likedBy: seedLikes(random), generated: true,
        };
    });
}

let seedingInFlight: Promise<boolean> | null = null;

/** 首次打开时铺一层本地内容：软件里的角色 + 路人，不调用模型也能看到广场和领域。 */
export function ensureFanworkCommunitySeeded(input: { characters: FanworkCommunityIdentity[]; now?: number; random?: () => number }): Promise<boolean> {
    if (seedingInFlight) return seedingInFlight;
    seedingInFlight = seedFanworkCommunity(input).finally(() => { seedingInFlight = null; });
    return seedingInFlight;
}

async function seedFanworkCommunity(input: { characters: FanworkCommunityIdentity[]; now?: number; random?: () => number }): Promise<boolean> {
    const markerKey = `${META_PREFIX}seeded`;
    const db = await openDB();
    const marker = await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('assets', 'readonly');
        const request = tx.objectStore('assets').get(markerKey);
        request.onsuccess = () => resolve(!!request.result); request.onerror = () => reject(request.error);
    });
    if (marker) return false;
    const existingPosts = await listFanworkSocialPosts();
    if (existingPosts.length === 0) {
        const now = input.now ?? Date.now();
        const square = buildSquarePostSeeds({ characters: input.characters, now: now - 18 * 60 * 1000, count: 7, random: input.random });
        const realms = buildRealmPostSeeds({ realms: [...BUILT_IN_FANWORK_REALMS], characters: input.characters, now: now - 35 * 60 * 1000, count: BUILT_IN_FANWORK_REALMS.length, random: input.random });
        for (const post of [...square, ...realms]) await saveFanworkSocialPost(post);
    }
    await putRow(markerKey, { seededAt: Date.now(), version: 1 });
    return existingPosts.length === 0;
}

function parseReader(row: { id: string; data: string } | undefined): FanworkReaderState {
    const value = parseRow<any>(row, candidate => !!candidate && typeof candidate === 'object');
    const strings = (input: unknown) => Array.isArray(input) ? [...new Set(input.filter((item): item is string => typeof item === 'string'))] : [];
    return { saved: strings(value?.saved), history: strings(value?.history), followedRealms: strings(value?.followedRealms) };
}

export async function loadFanworkReaderState(actorKey: string): Promise<FanworkReaderState> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('assets', 'readonly');
        const request = tx.objectStore('assets').get(`${READER_PREFIX}${actorKey}`);
        request.onsuccess = () => resolve(parseReader(request.result)); request.onerror = () => reject(request.error);
    });
}

async function changeReaderState(actorKey: string, change: (state: FanworkReaderState) => FanworkReaderState): Promise<FanworkReaderState> {
    const previous = await loadFanworkReaderState(actorKey);
    const next = change(previous);
    await putRow(`${READER_PREFIX}${actorKey}`, next);
    return next;
}

export async function toggleFanworkSaved(actorKey: string, target: string): Promise<FanworkReaderState> {
    return changeReaderState(actorKey, state => ({ ...state, saved: state.saved.includes(target) ? state.saved.filter(item => item !== target) : [target, ...state.saved] }));
}

export async function toggleFanworkRealmFollow(actorKey: string, realmId: string): Promise<FanworkReaderState> {
    return changeReaderState(actorKey, state => ({ ...state, followedRealms: state.followedRealms.includes(realmId) ? state.followedRealms.filter(id => id !== realmId) : [...state.followedRealms, realmId] }));
}

export async function recordFanworkHistory(actorKey: string, target: string): Promise<FanworkReaderState> {
    return changeReaderState(actorKey, state => ({ ...state, history: [target, ...state.history.filter(item => item !== target)].slice(0, 40) }));
}

export function matchesFanworkSearch(query: string, fields: Array<string | undefined | null>): boolean {
    const terms = query.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return false;
    const haystack = fields.filter(Boolean).join('\n').normalize('NFKC').toLocaleLowerCase();
    return terms.every(term => haystack.includes(term));
}

export function resolveFanworkTarget(target: string, input: { works: Fanwork[]; posts: FanworkSocialPost[]; realms: FanworkRealm[] }): { kind: 'work' | 'post' | 'realm'; id: string } | null {
    const parsed = parseTarget(target);
    if (!parsed) return null;
    const exists = parsed.kind === 'work' ? input.works.some(work => work.id === parsed.id)
        : parsed.kind === 'post' ? input.posts.some(post => post.id === parsed.id)
        : input.realms.some(realm => realm.id === parsed.id);
    return exists ? parsed : null;
}
