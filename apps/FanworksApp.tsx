import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowClockwise, Bell, BookmarkSimple, BookOpen, CaretRight, ChatCircle, ClockCounterClockwise, Compass, Heart,
    House, MagnifyingGlass, PaperPlaneTilt, PencilSimple, Plus, Receipt, Sparkle, Trash, UserCircle, UsersThree, X,
} from '@phosphor-icons/react';
import BackButton from '../components/os/BackButton';
import OverflowRow from '../components/os/OverflowRow';
import TokenImg from '../components/os/TokenImg';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { useOS } from '../context/OSContext';
import { authorKey, commentFanwork, deleteFanwork, listFanworks, saveFanwork, toggleFanworkLike, type Fanwork, type FanworkAuthor } from '../utils/fanworks';
import {
    BUILT_IN_FANWORK_REALMS, FANWORK_REALM_EMOJIS, FANWORK_REALM_TONES, buildRealmPostSeeds, buildSquarePostSeeds,
    commentFanworkSocialPost, createFanworkRealm, deleteFanworkSocialPost, ensureFanworkCommunitySeeded,
    fanworkTargetKey, listFanworkRealms, listFanworkSocialPosts, loadFanworkReaderState, matchesFanworkSearch,
    pickRandomFanworkRealm, recordFanworkHistory, resolveFanworkTarget, saveFanworkSocialPost, toggleFanworkRealmFollow,
    toggleFanworkSaved, toggleFanworkSocialLike, type FanworkCommunityIdentity, type FanworkReaderState, type FanworkRealm,
    type FanworkSocialPost, type FanworkRealmTone,
} from '../utils/fanworksCommunity';
import { aiJsonText, generateAiText, parseAiJson } from '../utils/aiTextGeneration';
import { readCardPoolModelSettings } from '../utils/characterCardPool';
import { ARCHIVE_OF_OURS_ICON, ARCHIVE_OF_OURS_ID, ensureArchiveOfOursInstalled } from '../utils/bundledArchiveOfOurs';
import { buildRolePortraitPrompt, defaultRoleAppearance, generateImageFromPrompt, readRoleAppearance } from '../utils/roleAppearance';
import './fanworks.css';

type Page = 'main' | 'editor' | 'detail' | 'social';
type BottomTab = 'home' | 'following' | 'recommend' | 'mine';
type HomeTab = 'discover' | 'square';
type Sheet = 'compose' | 'squareCompose' | 'realmCompose' | 'newRealm' | 'liked' | 'subscriptions' | 'history' | 'later'
    | 'likeNotices' | 'commentNotices' | 'chatNotices' | 'systemNotices' | 'creatorOverview' | 'creatorWorks' | 'creatorShowcase' | 'creatorIncome' | null;

const displayDate = (timestamp: number) => new Date(timestamp).toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });
function relativeTime(timestamp: number): string {
    if (!timestamp) return '刚刚';
    const diff = Math.max(0, Date.now() - timestamp);
    if (diff < 60_000) return '刚刚';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
    if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}天前`;
    return displayDate(timestamp);
}
const seedColor = (name: string) => ['#ff8fae', '#79c8ff', '#ffbf6e', '#9b8cff', '#57cdb9', '#f495c8'][Array.from(name).reduce((sum, char) => sum + (char.codePointAt(0) || 0), 0) % 6];

function Avatar({ name, avatar, size = 'md' }: { name: string; avatar?: string; size?: 'sm' | 'md' | 'lg' }) {
    const sizeClass = size === 'lg' ? 'h-20 w-20 text-[28px]' : size === 'sm' ? 'h-8 w-8 text-sm' : 'h-11 w-11 text-base';
    const image = !!avatar && /^(https?:|data:|blob:|\/)/.test(avatar);
    return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-white ${sizeClass}`} style={{ background: image ? '#f2f3f5' : seedColor(name || '?') }}>
        {image ? <TokenImg value={avatar} alt="" className="h-full w-full object-cover" /> : <span>{avatar && avatar.length <= 4 ? avatar : (name || '?').slice(0, 1)}</span>}
    </span>;
}

function FanCount({ count }: { count: number }) {
    if (!count) return null;
    return <span className="fw-unread-badge">{count > 99 ? '99+' : count}</span>;
}

export default function FanworksApp() {
    const { closeApp, openCustomApp, characters, userProfile, apiConfig, addToast } = useOS();
    const [page, setPage] = useState<Page>('main');
    const [bottomTab, setBottomTab] = useState<BottomTab>('home');
    const [homeTab, setHomeTab] = useState<HomeTab>('discover');
    const [sheet, setSheet] = useState<Sheet>(null);
    const [works, setWorks] = useState<Fanwork[]>([]);
    const [realms, setRealms] = useState<FanworkRealm[]>([...BUILT_IN_FANWORK_REALMS]);
    const [posts, setPosts] = useState<FanworkSocialPost[]>([]);
    const [reader, setReader] = useState<FanworkReaderState>({ saved: [], history: [], followedRealms: [] });
    const [selectedRealmId, setSelectedRealmId] = useState<string | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
    const [discoverQuery, setDiscoverQuery] = useState('');
    const [actorId, setActorId] = useState('player');
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [coverImage, setCoverImage] = useState('');
    const [tags, setTags] = useState('');
    const [subjectId, setSubjectId] = useState('');
    const [comment, setComment] = useState('');
    const [socialComment, setSocialComment] = useState('');
    const [busy, setBusy] = useState(false);
    const [aiBusy, setAiBusy] = useState(false);
    const [imageBusy, setImageBusy] = useState(false);
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [aiIdea, setAiIdea] = useState('');
    const [aiSheetOpen, setAiSheetOpen] = useState(false);
    const [aiSheetIdea, setAiSheetIdea] = useState('');
    const [aiSheetSubjectId, setAiSheetSubjectId] = useState('');
    const [error, setError] = useState('');
    const [socialTitle, setSocialTitle] = useState('');
    const [socialText, setSocialText] = useState('');
    const [socialTags, setSocialTags] = useState('');
    const [socialRealmId, setSocialRealmId] = useState('');
    const [newRealmName, setNewRealmName] = useState('');
    const [newRealmDescription, setNewRealmDescription] = useState('');
    const [newRealmEmoji, setNewRealmEmoji] = useState('✨');
    const busyRef = useRef(false);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const { requestConfirm, confirmDialog } = useConfirmDialog({ portal: true });
    const actor: FanworkAuthor = actorId === 'player' ? { kind: 'player' } : { kind: 'character', characterId: actorId };
    const actorKey = authorKey(actor);
    const actorCharacter = actorId === 'player' ? undefined : characters.find(c => c.id === actorId);
    const actorName = actorId === 'player' ? (userProfile.name || '我') : actorCharacter?.name || '已删除的角色';
    const actorAvatar = actorId === 'player' ? userProfile.avatar : actorCharacter?.avatar;
    const workAuthorAvatar = (work: Fanwork) => {
        if (work.author.kind === 'character') {
            const characterId = work.author.characterId;
            return characters.find(c => c.id === characterId)?.avatar;
        }
        return userProfile.avatar;
    };
    const selected = works.find(work => work.id === selectedId);
    const selectedPost = posts.find(post => post.id === selectedPostId);
    const selectedRealm = selectedRealmId ? realms.find(realm => realm.id === selectedRealmId) : undefined;
    const charNames = useMemo(() => new Map(characters.map(c => [c.id, c.name])), [characters]);
    const identities = useMemo<FanworkCommunityIdentity[]>(() => characters.map(c => ({ key: `character:${c.id}`, name: c.name, avatar: c.avatar })), [characters]);
    const palette = Object.keys(FANWORK_REALM_TONES) as FanworkRealmTone[];

    const refreshAll = useCallback(async () => {
        const [nextWorks, nextRealms, nextPosts] = await Promise.all([listFanworks(), listFanworkRealms(), listFanworkSocialPosts()]);
        setWorks(nextWorks); setRealms(nextRealms); setPosts(nextPosts);
    }, []);
    useEffect(() => {
        let active = true;
        (async () => {
            try { await ensureFanworkCommunitySeeded({ characters: identities }); } catch { /* 铺底失败仍读取已有数据 */ }
            if (!active) return;
            try {
                const [nextWorks, nextRealms, nextPosts] = await Promise.all([listFanworks(), listFanworkRealms(), listFanworkSocialPosts()]);
                if (!active) return;
                setWorks(nextWorks); setRealms(nextRealms); setPosts(nextPosts);
            } catch { if (active) setError('同人社区读取失败，请重新打开应用'); }
        })();
        return () => { active = false; };
    }, [identities]);
    useEffect(() => {
        let active = true;
        loadFanworkReaderState(actorKey).then(value => { if (active) setReader(value); }).catch(() => {});
        return () => { active = false; };
    }, [actorKey]);

    const pullDistance = usePullToRefresh(scrollerRef, page === 'main' && !aiSheetOpen && !sheet, async () => {
        try { await refreshAll(); addToast('同人社区已刷新', 'info'); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '刷新失败，请稍后再试'); }
    });

    useLocalBackHandler(() => {
        if (aiSheetOpen) { setAiSheetOpen(false); return true; }
        if (sheet) { setSheet(null); setError(''); return true; }
        if (page !== 'main') { setPage('main'); setError(''); return true; }
        if (bottomTab !== 'home') { setBottomTab('home'); return true; }
        if (homeTab !== 'discover') { setHomeTab('discover'); return true; }
        closeApp();
        return true;
    }, 31, true);

    const owned = (work: Fanwork) => authorKey(work.author) === actorKey;
    const ownedPosts = posts.filter(post => post.authorKey === actorKey);
    const publishedWorks = works.filter(work => work.status === 'published');
    const actorWorks = works.filter(work => authorKey(work.author) === actorKey);
    const publishedActorWorks = actorWorks.filter(work => work.status === 'published');
    const squarePosts = posts.filter(post => post.surface === 'square');
    const realmPosts = posts.filter(post => post.surface === 'realm');
    const realmName = (id?: string) => realms.find(realm => realm.id === id)?.name || '同人领域';
    const authorLabel = (work: Fanwork) => work.authorName || (work.author.kind === 'player' ? (userProfile.name || '我') : charNames.get(work.author.characterId) || '已删除的角色');
    const receivedLikes = [...publishedActorWorks, ...ownedPosts].reduce((sum, item) => sum + ('likedBy' in item ? item.likedBy.length : 0), 0);
    const receivedComments = [...publishedActorWorks, ...ownedPosts].reduce((sum, item) => sum + item.comments.length, 0);
    const articleCount = publishedActorWorks.length + ownedPosts.filter(post => post.surface === 'realm').length;
    const heat = receivedLikes * 10 + receivedComments * 3;
    const fans = heat ? Math.round(Math.sqrt(heat) * 17) : 0;
    const creatorIncome = (heat * 0.01).toFixed(2);

    function showError(cause: unknown, fallback: string) { setError(cause instanceof Error ? cause.message : fallback); }
    async function run(action: () => Promise<void>) {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError('');
        try { await action(); await refreshAll(); }
        catch (cause) { showError(cause, '保存失败，请重试'); }
        finally { busyRef.current = false; setBusy(false); }
    }
    async function rememberTarget(target: string) {
        try { setReader(await recordFanworkHistory(actorKey, target)); } catch { /* 足迹失败不影响阅读 */ }
    }
    function openWork(work: Fanwork) {
        setSelectedId(work.id); setComment(''); setPage('detail'); void rememberTarget(fanworkTargetKey('work', work.id)); scrollerRef.current?.scrollTo({ top: 0 });
    }
    function openSocial(post: FanworkSocialPost) {
        setSelectedPostId(post.id); setSocialComment(''); setPage('social'); void rememberTarget(fanworkTargetKey('post', post.id)); scrollerRef.current?.scrollTo({ top: 0 });
    }
    function openRealm(realm: FanworkRealm) {
        setSheet(null); setBottomTab('home'); setHomeTab('discover'); setDiscoverQuery(''); setSelectedRealmId(realm.id); setPage('main'); void rememberTarget(fanworkTargetKey('realm', realm.id)); scrollerRef.current?.scrollTo({ top: 0 });
    }
    function openTarget(target: string) {
        const resolved = resolveFanworkTarget(target, { works, posts, realms });
        if (!resolved) { addToast('这条内容已经不在了', 'info'); return; }
        setSheet(null);
        if (resolved.kind === 'work') { const work = works.find(item => item.id === resolved.id); if (work) openWork(work); }
        else if (resolved.kind === 'post') { const post = posts.find(item => item.id === resolved.id); if (post) openSocial(post); }
        else { const realm = realms.find(item => item.id === resolved.id); if (realm) openRealm(realm); }
    }
    async function toggleRealmFollow(realmId: string) {
        try { setReader(await toggleFanworkRealmFollow(actorKey, realmId)); }
        catch (cause) { addToast(cause instanceof Error ? cause.message : '关注状态保存失败', 'error'); }
    }
    async function toggleLater(target: string) {
        try {
            const next = await toggleFanworkSaved(actorKey, target); setReader(next);
            addToast(next.saved.includes(target) ? '已加入稍后再看' : '已从稍后再看移除', 'success');
        } catch (cause) { addToast(cause instanceof Error ? cause.message : '稍后再看保存失败', 'error'); }
    }
    function startEditor(work?: Fanwork) {
        setSheet(null); setSelectedId(work?.id ?? null); setTitle(work?.title ?? ''); setBody(work?.body ?? ''); setCoverImage(work?.coverImage ?? '');
        setTags(work?.tags.join('，') ?? ''); setSubjectId(work?.characterId ?? ''); setError(''); setPage('editor');
    }
    async function save(status: Fanwork['status']) {
        const source = selected && owned(selected) ? selected : undefined;
        await run(async () => {
            await saveFanwork({ title, body, coverImage, tags: tags.split(/[,，#\n]/).map(tag => tag.trim()).filter(Boolean), author: actor, authorName: actorName, characterId: subjectId || undefined }, status, source?.id);
            setPage('main'); setBottomTab('mine'); setSelectedId(null); addToast(status === 'draft' ? '草稿已保存' : '作品已发布', 'success');
        });
    }
    async function removeWork(work: Fanwork) {
        if (!await requestConfirm({ title: '删除作品', message: `确定删除《${work.title || '未命名草稿'}》？评论与喜欢也会一并删除。`, confirmText: '删除', variant: 'danger' })) return;
        await run(async () => { await deleteFanwork(work.id, actor); setSelectedId(null); setPage('main'); setBottomTab('mine'); addToast('作品已删除', 'info'); });
    }
    async function removeSocial(post: FanworkSocialPost) {
        if (!await requestConfirm({ title: '删除说说', message: '确定删除这条说说？评论与喜欢也会一并删除。', confirmText: '删除', variant: 'danger' })) return;
        await run(async () => { await deleteFanworkSocialPost(post.id, actorKey); setSelectedPostId(null); if (page === 'social') setPage('main'); addToast('说说已删除', 'info'); });
    }

    async function refreshSquare() {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError('');
        try {
            const seeds = buildSquarePostSeeds({ characters: identities, count: 4, existingTexts: posts.filter(post => post.surface === 'square').map(post => post.text) });
            for (const seed of seeds) await saveFanworkSocialPost(seed);
            await refreshAll(); setHomeTab('square'); setBottomTab('home'); addToast('广场来了几条新说说', 'success');
        } catch (cause) { showError(cause, '广场刷新失败'); }
        finally { busyRef.current = false; setBusy(false); }
    }
    async function randomRealmContent(realmId?: string) {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError('');
        try {
            const targets = realmId ? realms.filter(realm => realm.id === realmId) : realms;
            if (!targets.length) return;
            const seeds = buildRealmPostSeeds({ realms: targets, characters: identities, realmId: realmId || undefined, count: realmId ? 1 : 2, existingTexts: posts.filter(post => post.surface === 'realm' && post.realmId && post.title).map(post => `${post.realmId}:${post.title}`) });
            for (const seed of seeds) await saveFanworkSocialPost(seed);
            await refreshAll(); addToast(realmId ? `「${realmName(realmId)}」有新推荐了` : '推荐内容已更新', 'success');
        } catch (cause) { showError(cause, '随机生成失败'); }
        finally { busyRef.current = false; setBusy(false); }
    }
    async function createRealm() {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError('');
        try {
            const realm = await createFanworkRealm({ name: newRealmName, description: newRealmDescription, emoji: newRealmEmoji, tone: palette[realms.length % palette.length], source: 'custom' });
            await refreshAll(); setNewRealmName(''); setNewRealmDescription(''); setNewRealmEmoji('✨'); setSheet(null);
            setBottomTab('home'); setHomeTab('discover'); setSelectedRealmId(realm.id);
            addToast(`已创建领域「${realm.name}」`, 'success');
        } catch (cause) { showError(cause, '创建领域失败'); }
        finally { busyRef.current = false; setBusy(false); }
    }
    async function randomRealm() {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError('');
        try {
            const draft = pickRandomFanworkRealm(realms);
            const realm = await createFanworkRealm({ ...draft, source: 'random' });
            const seed = buildRealmPostSeeds({ realms: [realm], characters: identities, realmId: realm.id, count: 1, now: Date.now() })[0];
            if (seed) await saveFanworkSocialPost(seed);
            await refreshAll(); setBottomTab('home'); setHomeTab('discover'); setSelectedRealmId(realm.id);
            addToast(`随机生成了「${realm.name}」领域`, 'success');
        } catch (cause) { showError(cause, '随机领域生成失败'); }
        finally { busyRef.current = false; setBusy(false); }
    }
    function openComposer(kind: 'square' | 'realm') {
        setError(''); setSocialTitle(''); setSocialText(''); setSocialTags('');
        setSocialRealmId(kind === 'realm' ? (selectedRealmId || realms[0]?.id || '') : '');
        setSheet(kind === 'square' ? 'squareCompose' : 'realmCompose');
    }
    async function publishSocial() {
        if (busyRef.current || (sheet !== 'squareCompose' && sheet !== 'realmCompose')) return;
        busyRef.current = true; setBusy(true); setError('');
        try {
            const surface = sheet === 'squareCompose' ? 'square' : 'realm';
            await saveFanworkSocialPost({ surface, realmId: surface === 'realm' ? socialRealmId : undefined, authorKey: actorKey, authorName: actorName, authorAvatar: actorAvatar, title: surface === 'realm' ? socialTitle : undefined, text: socialText, tags: socialTags.split(/[,，#\n]/).map(tag => tag.trim()).filter(Boolean), generated: false });
            await refreshAll(); setSheet(null); addToast(surface === 'square' ? '说说已发布到广场' : '推荐已发布到领域', 'success');
            if (surface === 'square') { setBottomTab('home'); setHomeTab('square'); }
            else { setBottomTab('home'); setHomeTab('discover'); setSelectedRealmId(socialRealmId || null); }
        } catch (cause) { showError(cause, '发布失败，请重试'); }
        finally { busyRef.current = false; setBusy(false); }
    }
    async function togglePostLike(post: FanworkSocialPost) {
        await run(async () => { await toggleFanworkSocialLike(post.id, actorKey); });
    }
    async function sendSocialComment(post: FanworkSocialPost) {
        await run(async () => { await commentFanworkSocialPost(post.id, { actorKey, authorName: actorName, text: socialComment }); setSocialComment(''); });
    }
    async function generateDraft(options: { idea?: string; subjectId?: string; openEditor?: boolean } = {}): Promise<boolean> {
        if (busyRef.current || aiBusy) return false;
        setAiBusy(true); setError('');
        try {
            const subjectKey = options.subjectId ?? subjectId;
            const idea = (options.idea ?? aiIdea).trim();
            const subjectName = subjectKey ? characters.find(c => c.id === subjectKey)?.name || '未命名角色' : '';
            const raw = await generateAiText(apiConfig,
                '你是蟑蟑机同人创作的写手。写的同人故事要像真人创作，有具体场景、动作和对话，不解释自己在写作，不输出 Markdown。只输出一个 JSON 对象。',
                `创作者当前身份：${actorName}\n关联角色：${subjectName || '（未指定）'}\nAI 想法/要求：${idea || '（没有，请自然发挥）'}\n请生成一篇短篇同人作品。要求：标题不超过 100 字；正文 400 到 900 字；3 到 6 个标签，每个标签不超过 20 字；不要代码块。只输出 JSON，例如 {"title":"...","body":"...","tags":["标签1","标签2"]}`,
                { maxTokens: 2000 });
            const parsed = parseAiJson(raw) as { title?: unknown; body?: unknown; tags?: unknown } | null;
            const nextTitle = aiJsonText(parsed?.title, 100);
            const nextBody = aiJsonText(parsed?.body, 30000);
            if (!nextTitle || !nextBody) throw new Error('AI 返回的作品不完整，请重试。');
            setTitle(nextTitle); setBody(nextBody);
            if (Array.isArray(parsed?.tags)) setTags(parsed.tags.map(tag => String(tag).trim()).filter(Boolean).slice(0, 8).join('，'));
            else if (typeof parsed?.tags === 'string') setTags(parsed.tags.slice(0, 120));
            setAiIdea(idea);
            if (options.openEditor) { setSelectedId(null); setSubjectId(subjectKey); setCoverImage(''); setPage('editor'); }
            setError(''); addToast('AI 已生成一篇草稿，可以继续修改');
            return true;
        } catch (cause) { showError(cause, 'AI 生成失败，请检查模型设置后重试。'); return false; }
        finally { setAiBusy(false); }
    }
    async function generateCover(options: { idea?: string; subjectId?: string; openEditor?: boolean } = {}): Promise<boolean> {
        if (busyRef.current || imageBusy) return false;
        setImageBusy(true); setError('');
        try {
            const models = await readCardPoolModelSettings();
            if (!models.image.endpoint || !models.image.apiKey || !models.image.model) throw new Error('请先到 设置 → 角色卡池模型 中填写生图模型地址、密钥和模型 ID。');
            const subjectKey = options.subjectId ?? subjectId;
            const subject = subjectKey ? characters.find(c => c.id === subjectKey) : undefined;
            const ideaText = (options.idea ?? aiIdea).trim();
            const idea = options.openEditor ? (ideaText || (subject ? `为${subject.name}创作一幅同人插画` : '根据当前身份创作一幅同人插画')) : (ideaText || title.trim() || body.trim().slice(0, 240) || '根据当前作品气质创作一幅同人插画');
            const appearance = subject ? await readRoleAppearance(subject.id).catch(() => defaultRoleAppearance()) : defaultRoleAppearance();
            const built = buildRolePortraitPrompt({ name: subject?.name || actorName, description: subject?.description || '' }, appearance, `同人作品竖向封面插画，创作想法：${idea}，清晰主体，适度背景，不要文字`);
            const url = await generateImageFromPrompt(built.prompt, models.image);
            setCoverImage(url);
            if (options.openEditor) { setSelectedId(null); setSubjectId(subjectKey); setTitle(ideaText.slice(0, 100) || (subject ? `${subject.name} 同人插画` : 'AI 同人插画')); setBody(''); setTags(''); setAiIdea(ideaText); setPage('editor'); }
            addToast('AI 配图已生成', 'success'); return true;
        } catch (cause) { showError(cause, 'AI 配图失败，请检查生图模型设置后重试。'); return false; }
        finally { setImageBusy(false); }
    }
    function openAiSheet() { setAiSheetIdea(aiIdea.trim()); setAiSheetSubjectId(subjectId); setError(''); setAiSheetOpen(true); }
    async function quickAiArticle() { if (await generateDraft({ idea: aiSheetIdea, subjectId: aiSheetSubjectId, openEditor: true })) { setAiSheetOpen(false); setAiSheetIdea(''); setAiSheetSubjectId(''); } }
    async function quickAiCover() { if (await generateCover({ idea: aiSheetIdea, subjectId: aiSheetSubjectId, openEditor: true })) { setAiSheetOpen(false); setAiSheetIdea(''); setAiSheetSubjectId(''); } }
    async function openArchiveOfOurs() {
        if (busyRef.current) return;
        busyRef.current = true; setArchiveBusy(true); setError('');
        try { await ensureArchiveOfOursInstalled(); setSheet(null); openCustomApp(ARCHIVE_OF_OURS_ID); }
        catch (cause) { showError(cause, 'Archive of Ours 打开失败，请稍后再试。'); }
        finally { busyRef.current = false; setArchiveBusy(false); }
    }
    function backFromSubPage() { setError(''); setPage('main'); if (selected && selected.status === 'draft') setBottomTab('mine'); }

    const normalizedQuery = discoverQuery.trim();
    const matchesPost = (post: FanworkSocialPost, query: string) => matchesFanworkSearch(query, [post.title, post.text, post.authorName, realmName(post.realmId), ...post.tags]);
    const searchRealms = normalizedQuery ? realms.filter(realm => matchesFanworkSearch(normalizedQuery, [realm.name, realm.description])) : [];
    const searchWorks = normalizedQuery ? publishedWorks.filter(work => matchesFanworkSearch(normalizedQuery, [work.title, work.body, work.authorName, ...work.tags])) : [];
    const searchPosts = normalizedQuery ? posts.filter(post => matchesPost(post, normalizedQuery)) : [];
    const searchTotal = searchRealms.length + searchWorks.length + searchPosts.length;
    const feedPosts = selectedRealm ? realmPosts.filter(post => post.realmId === selectedRealm.id) : realmPosts;
    const feedWorks = selectedRealm ? [] : publishedWorks;
    const feedEntries = [
        ...feedPosts.map(post => ({ kind: 'post' as const, at: post.createdAt, post })),
        ...feedWorks.map(work => ({ kind: 'work' as const, at: work.publishedAt || work.updatedAt, work })),
    ].sort((left, right) => right.at - left.at);
    const followingRealms = realms.filter(realm => reader.followedRealms.includes(realm.id));
    const followingFeed = posts.filter(post => post.surface === 'realm' && post.realmId && reader.followedRealms.includes(post.realmId) && (!normalizedQuery || matchesPost(post, normalizedQuery)));
    const likedPosts = posts.filter(post => post.likedBy.includes(actorKey));
    const likedWorks = publishedWorks.filter(work => work.likedBy.includes(actorKey));
    const describeTarget = (target: string) => {
        const resolved = resolveFanworkTarget(target, { works, posts, realms });
        if (!resolved) return null;
        if (resolved.kind === 'work') { const work = works.find(item => item.id === resolved.id)!; return { target, title: work.title || '未命名草稿', subtitle: `${authorLabel(work)} · 同人作品` }; }
        if (resolved.kind === 'post') { const post = posts.find(item => item.id === resolved.id)!; return { target, title: post.title || post.text.slice(0, 28), subtitle: `${post.authorName} · ${post.surface === 'square' ? '广场说说' : realmName(post.realmId)}` }; }
        const realm = realms.find(item => item.id === resolved.id)!; return { target, title: realm.name, subtitle: realm.description };
    };
    const collectionTargets = sheet === 'liked' ? [...likedWorks.map(work => fanworkTargetKey('work', work.id)), ...likedPosts.map(post => fanworkTargetKey('post', post.id))]
        : sheet === 'subscriptions' ? reader.followedRealms.map(id => fanworkTargetKey('realm', id))
        : sheet === 'history' ? reader.history : sheet === 'later' ? reader.saved : [];
    const collectionEntries = collectionTargets.map(describeTarget).filter((item): item is { target: string; title: string; subtitle: string } => !!item);
    const nameForActor = (key: string) => key === 'player' ? (userProfile.name || '我') : key.startsWith('character:') ? (charNames.get(key.slice(10)) || '一位角色') : '一位同好';
    const likeNotices = [
        ...publishedActorWorks.flatMap(work => work.likedBy.filter(key => key !== actorKey).map(key => ({ id: `wl:${work.id}:${key}`, text: `${nameForActor(key)} 喜欢了《${work.title}》`, at: work.publishedAt || work.updatedAt }))),
        ...ownedPosts.flatMap(post => post.likedBy.filter(key => key !== actorKey).map(key => ({ id: `pl:${post.id}:${key}`, text: `${nameForActor(key)} 喜欢了《${post.title || post.text.slice(0, 20)}》`, at: post.createdAt }))),
    ].sort((a, b) => b.at - a.at);
    const commentNotices = [
        ...publishedActorWorks.flatMap(work => work.comments.map(item => ({ id: `wc:${work.id}:${item.id}`, text: `${item.name} 评论了《${work.title}》：${item.text}`, at: item.createdAt }))),
        ...ownedPosts.flatMap(post => post.comments.map(item => ({ id: `pc:${post.id}:${item.id}`, text: `${item.authorName} 评论了《${post.title || post.text.slice(0, 20)}》：${item.text}`, at: item.createdAt }))),
    ].sort((a, b) => b.at - a.at);

    const renderSocialCard = (post: FanworkSocialPost) => <button type="button" key={post.id} onClick={() => openSocial(post)} className="fw-post-card" aria-label={`${post.authorName}的${post.title || '说说'}`}>
        <span className="fw-card-author"><Avatar name={post.authorName} avatar={post.authorAvatar} size="sm" /><span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-semibold text-[#343846]">{post.authorName}</span><span className="block text-[10px] text-[#a0a5b1]">{relativeTime(post.createdAt)}</span></span></span>
        {post.title && <strong className="fw-post-title">{post.title}</strong>}
        <span className={`fw-post-copy ${post.title ? 'line-clamp-4' : 'line-clamp-6'}`}>{post.text}</span>
        {!!post.tags.length && <span className="flex flex-wrap gap-x-1.5 gap-y-1 pt-1">{post.tags.map(tag => <span key={tag} className="fw-hashtag">#{tag}</span>)}</span>}
        <span className="fw-card-footer"><span className="inline-flex items-center gap-1"><Heart size={15} weight={post.likedBy.includes(actorKey) ? 'fill' : 'regular'} />{post.likedBy.length}</span><span className="inline-flex items-center gap-1"><ChatCircle size={15} />{post.comments.length}</span><span className="ml-auto text-[14px] tracking-[.12em] text-[#b7bbC4]">···</span></span>
    </button>;
    const renderWorkCard = (work: Fanwork) => <button type="button" key={work.id} onClick={() => openWork(work)} className="fw-post-card" aria-label={`同人作品《${work.title}》`}>
        {work.coverImage ? <img src={work.coverImage} alt="" className="mb-2.5 aspect-[16/11] w-full rounded-xl object-cover" /> : <span className="mb-2.5 grid h-24 place-items-center rounded-xl bg-[linear-gradient(135deg,#fff1f5,#eaf7ff)] font-serif text-3xl text-white/90">“</span>}
        <span className="fw-card-author"><Avatar name={authorLabel(work)} avatar={workAuthorAvatar(work)} size="sm" /><span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-semibold text-[#343846]">{authorLabel(work)}</span><span className="block text-[10px] text-[#a0a5b1]">{relativeTime(work.publishedAt || work.updatedAt)} · 同人作品</span></span></span>
        <strong className="fw-post-title">{work.title}</strong><span className="fw-post-copy line-clamp-4">{work.body}</span>
        {!!work.tags.length && <span className="flex flex-wrap gap-x-1.5 gap-y-1 pt-1">{work.tags.map(tag => <span key={tag} className="fw-hashtag">#{tag}</span>)}</span>}
        <span className="fw-card-footer"><span className="inline-flex items-center gap-1"><Heart size={15} weight={work.likedBy.includes(actorKey) ? 'fill' : 'regular'} />{work.likedBy.length}</span><span className="inline-flex items-center gap-1"><ChatCircle size={15} />{work.comments.length}</span><span className="ml-auto text-[11px] text-[#a0a5b1]">阅读全文</span></span>
    </button>;
    const renderRealmCard = (realm: FanworkRealm) => {
        const followed = reader.followedRealms.includes(realm.id);
        const count = realmPosts.filter(post => post.realmId === realm.id).length;
        return <div key={realm.id} className="fw-realm-card">
            <button type="button" className="fw-realm-main" onClick={() => openRealm(realm)} style={{ background: FANWORK_REALM_TONES[realm.tone] || FANWORK_REALM_TONES.lavender }}>
                <span className="text-[30px] leading-none">{realm.emoji}</span><span className="mt-3 block text-[16px] font-bold text-[#242837]">{realm.name}</span><span className="mt-1 block line-clamp-2 text-[11px] leading-[18px] text-[#6f7584]">{realm.description}</span>
                <span className="mt-3 flex items-center gap-1 text-[10px] text-[#777d8c]">{count} 条内容<CaretRight size={12} /></span>
            </button>
            <button type="button" aria-pressed={followed} onClick={() => void toggleRealmFollow(realm.id)} className={`fw-follow-btn ${followed ? 'is-followed' : ''}`}>{followed ? '已关注' : '+ 关注'}</button>
        </div>;
    };

    const topTitle = bottomTab === 'following' ? '关注' : bottomTab === 'recommend' ? '推荐领域' : bottomTab === 'mine' ? '我的' : '';
    const sheetTitle = sheet === 'compose' ? '发布创作' : sheet === 'squareCompose' ? '发广场说说' : sheet === 'realmCompose' ? '发领域推荐' : sheet === 'newRealm' ? '创建新领域'
        : sheet === 'liked' ? '喜欢与收藏' : sheet === 'subscriptions' ? '我的订阅' : sheet === 'history' ? '我的足迹' : sheet === 'later' ? '稍后再看'
        : sheet === 'likeNotices' ? '收到的喜欢' : sheet === 'commentNotices' ? '评论' : sheet === 'chatNotices' ? '聊天' : sheet === 'systemNotices' ? '通知'
        : sheet === 'creatorOverview' ? '创作首页' : sheet === 'creatorWorks' ? '作品管理' : sheet === 'creatorShowcase' ? '作者橱窗' : sheet === 'creatorIncome' ? '创作收益' : '';

    if (page === 'editor') {
        return <main className="fanworks fw-subpage" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
            <header className="fw-subheader"><BackButton onClick={backFromSubPage} className="min-h-12 min-w-10" /><h1>编辑作品</h1><span className="w-10" /></header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4">
                {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <section className="fanworks-editor" aria-label="编辑作品">
                    <input aria-label="标题" placeholder="标题" maxLength={100} value={title} onChange={event => setTitle(event.target.value)} />
                    <label>作品关联角色<select value={subjectId} onChange={event => setSubjectId(event.target.value)}><option value="">选择角色</option>{characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                    <div className="fanworks-ai">
                        <input aria-label="AI 创作要求" placeholder="给 AI 的想法（可选）" value={aiIdea} maxLength={200} onChange={event => setAiIdea(event.target.value)} />
                        <button type="button" disabled={busy || aiBusy || imageBusy} className="fanworks-secondary" onClick={() => void generateDraft()}>{aiBusy ? 'AI 正在写…' : 'AI 生成文章'}</button>
                        <button type="button" disabled={busy || aiBusy || imageBusy} className="fanworks-secondary" onClick={() => void generateCover()}>{imageBusy ? 'AI 画图中…' : 'AI 生成配图'}</button>
                    </div>
                    {coverImage && <div className="fanworks-cover-preview"><img src={coverImage} alt="AI 生成的封面" /><button type="button" onClick={() => setCoverImage('')}>移除封面</button></div>}
                    <textarea aria-label="正文" placeholder="写下你的故事" maxLength={30000} rows={12} value={body} onChange={event => setBody(event.target.value)} />
                    <input aria-label="标签" placeholder="标签，用逗号分隔" value={tags} onChange={event => setTags(event.target.value)} />
                    <div className="fanworks-actions"><button type="button" disabled={busy || aiBusy || imageBusy} className="fanworks-secondary" onClick={() => void save('draft')}>保存草稿</button><button type="button" disabled={busy || aiBusy || imageBusy} className="fanworks-primary" onClick={() => void save('published')}><PaperPlaneTilt size={17} /> 发布</button></div>
                    {selected && owned(selected) && <button type="button" disabled={busy} className="fanworks-delete" onClick={() => void removeWork(selected)}><Trash size={16} /> 删除作品</button>}
                </section>
            </div>
            {confirmDialog}
        </main>;
    }

    if (page === 'detail' && selected) {
        return <main className="fanworks fw-subpage" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
            <header className="fw-subheader"><BackButton onClick={backFromSubPage} className="min-h-12 min-w-10" /><h1>作品</h1><button type="button" aria-pressed={reader.saved.includes(fanworkTargetKey('work', selected.id))} onClick={() => void toggleLater(fanworkTargetKey('work', selected.id))} className="fw-save-btn"><BookmarkSimple size={18} weight={reader.saved.includes(fanworkTargetKey('work', selected.id)) ? 'fill' : 'regular'} />{reader.saved.includes(fanworkTargetKey('work', selected.id)) ? '已存' : '稍后再看'}</button></header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4">
                {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <article className="fanworks-detail">
                    {selected.status === 'draft' && !owned(selected) ? <p className="fanworks-empty">作品尚未发布</p> : <>
                        <span className="fanworks-byline">{authorLabel(selected)} · {displayDate(selected.publishedAt || selected.updatedAt)}</span>
                        <h2>{selected.title || '未命名草稿'}</h2>
                        {selected.coverImage && <img className="fanworks-detail-cover" src={selected.coverImage} alt="作品封面" />}
                        {selected.characterId && <p className="fanworks-subject">关联角色：{charNames.get(selected.characterId) || '已删除的角色'}</p>}
                        <div className="fanworks-prose">{selected.body}</div>
                        <div>{selected.tags.map(tag => <span key={tag} className="fanworks-tag">#{tag}</span>)}</div>
                        {owned(selected) && <div className="fanworks-detail-tools"><button type="button" onClick={() => startEditor(selected)}><PencilSimple size={16} /> 编辑</button><button type="button" onClick={() => void removeWork(selected)}><Trash size={16} /> 删除</button></div>}
                        {selected.status === 'published' && <>
                            <button type="button" className="fanworks-like" aria-pressed={selected.likedBy.includes(actorKey)} disabled={busy} onClick={() => void run(async () => { await toggleFanworkLike(selected.id, actor); })}><Heart size={19} weight={selected.likedBy.includes(actorKey) ? 'fill' : 'regular'} /> 喜欢 {selected.likedBy.length}</button>
                            <section className="fanworks-comments"><h3>评论 {selected.comments.length}</h3>{selected.comments.map(item => <div key={item.id} className="fanworks-comment"><strong>{item.name || (item.author.kind === 'player' ? '我' : charNames.get(item.author.characterId) || '已删除的角色')}</strong><time>{displayDate(item.createdAt)}</time><p>{item.text}</p></div>)}<form onSubmit={event => { event.preventDefault(); void run(async () => { await commentFanwork(selected.id, actor, actorName, comment); setComment(''); }); }}><textarea aria-label="写评论" placeholder="写评论" maxLength={1000} rows={3} value={comment} onChange={event => setComment(event.target.value)} /><button type="submit" disabled={!comment.trim() || busy} className="fanworks-primary">发送评论</button></form></section>
                        </>}
                    </>}
                </article>
            </div>
            {confirmDialog}
        </main>;
    }

    if (page === 'social' && selectedPost) {
        const saved = reader.saved.includes(fanworkTargetKey('post', selectedPost.id));
        return <main className="fanworks fw-subpage" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
            <header className="fw-subheader"><BackButton onClick={backFromSubPage} className="min-h-12 min-w-10" /><h1>{selectedPost.surface === 'square' ? '说说' : '推荐详情'}</h1><button type="button" aria-pressed={saved} onClick={() => void toggleLater(fanworkTargetKey('post', selectedPost.id))} className="fw-save-btn"><BookmarkSimple size={18} weight={saved ? 'fill' : 'regular'} />{saved ? '已存' : '稍后再看'}</button></header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4">
                {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <article className="fw-social-detail">
                    <div className="flex items-center gap-2.5"><Avatar name={selectedPost.authorName} avatar={selectedPost.authorAvatar} /><div className="min-w-0 flex-1"><strong className="block truncate text-[15px] text-[#242837]">{selectedPost.authorName}</strong><span className="text-[11px] text-[#a0a5b1]">{relativeTime(selectedPost.createdAt)}{selectedPost.surface === 'realm' ? ` · ${realmName(selectedPost.realmId)}` : ''}</span></div></div>
                    {selectedPost.title && <h2>{selectedPost.title}</h2>}<p className="fw-prose-copy">{selectedPost.text}</p>
                    {!!selectedPost.tags.length && <div className="flex flex-wrap gap-1.5">{selectedPost.tags.map(tag => <span key={tag} className="fw-hashtag">#{tag}</span>)}</div>}
                    <div className="flex items-center gap-5 border-t border-[#f0f1f4] pt-4"><button type="button" aria-pressed={selectedPost.likedBy.includes(actorKey)} onClick={() => void togglePostLike(selectedPost)} className="fw-like-btn"><Heart size={20} weight={selectedPost.likedBy.includes(actorKey) ? 'fill' : 'regular'} /> {selectedPost.likedBy.length} 人喜欢</button>{ownedPosts.some(post => post.id === selectedPost.id) && <button type="button" className="fw-text-danger" onClick={() => void removeSocial(selectedPost)}><Trash size={16} /> 删除</button>}</div>
                    <section className="mt-4 border-t border-[#f0f1f4] pt-4"><h3 className="text-[15px] font-semibold">评论 {selectedPost.comments.length}</h3>
                        {!!selectedPost.comments.length && <div className="mt-2 space-y-3">{selectedPost.comments.map(item => <div key={item.id} className="flex gap-2.5"><Avatar name={item.authorName} avatar={characters.find(c => `character:${c.id}` === item.actorKey)?.avatar || (item.actorKey === 'player' ? userProfile.avatar : undefined)} size="sm" /><div className="min-w-0 flex-1 rounded-xl bg-[#f7f8fb] px-3 py-2"><div className="flex items-center justify-between gap-2"><strong className="truncate text-xs text-[#4b5160]">{item.authorName}</strong><span className="shrink-0 text-[10px] text-[#a0a5b1]">{relativeTime(item.createdAt)}</span></div><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#343846]">{item.text}</p></div></div>)}</div>}
                        <form className="mt-4 space-y-2" onSubmit={event => { event.preventDefault(); void sendSocialComment(selectedPost); }}><textarea aria-label="写评论" placeholder="说点什么…" maxLength={600} rows={3} value={socialComment} onChange={event => setSocialComment(event.target.value)} className="w-full resize-y rounded-xl border border-[#e8eaf0] bg-[#fafbfe] px-3 py-2 text-sm leading-6 outline-none focus:border-[#ff8db3]" /><button type="submit" disabled={!socialComment.trim() || busy} className="fw-primary-btn w-full rounded-xl">发送评论</button></form>
                    </section>
                </article>
            </div>
            {confirmDialog}
        </main>;
    }

    return <main className="fanworks" style={{ paddingTop: 'var(--chrome-top)' }}>
        <header className="fw-top">
            <div className="flex h-11 items-center justify-between gap-2">
                <label className="fw-identity" title="切换当前身份"><Avatar name={actorName} avatar={actorAvatar} size="sm" /><select aria-label="当前身份" value={actorId} onChange={event => { setActorId(event.target.value); setError(''); }}>{[{ id: 'player', name: userProfile.name || '我' }, ...characters].map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                {bottomTab === 'home' ? <div className="fw-top-tabs" role="tablist" aria-label="同人创作内容"><button type="button" role="tab" aria-selected={homeTab === 'discover'} onClick={() => { setHomeTab('discover'); setSheet(null); }}>发现</button><button type="button" role="tab" aria-selected={homeTab === 'square'} onClick={() => { setHomeTab('square'); setSheet(null); }}>广场</button></div> : <h1 className="text-[19px] font-bold tracking-[.06em] text-[#252938]">{topTitle}</h1>}
                <button type="button" aria-label="AI 创作" title="AI 创作" onClick={openAiSheet} className="fw-ai-fab"><Sparkle size={20} weight="fill" /></button>
            </div>
        </header>

        <div ref={scrollerRef} className="fw-main">
            {pullDistance > 0 && <div className="flex items-center justify-center gap-1.5 overflow-hidden text-[11px] text-[#8c929f]" role="status" style={{ height: pullDistance }}><ArrowClockwise size={14} />{pullDistance >= 42 ? '松开刷新' : '下滑刷新'}</div>}
            {error && page === 'main' && <p role="alert" className="mx-4 mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            {page === 'main' && bottomTab === 'home' && homeTab === 'discover' && <div className="pb-6">
                <div className="px-4 pb-2 pt-1">
                    <div className="fw-search"><MagnifyingGlass size={19} /><input aria-label="搜索同人创作" placeholder="搜索领域、作品、说说、标签" value={discoverQuery} onChange={event => setDiscoverQuery(event.target.value)} />{discoverQuery && <button type="button" aria-label="清空搜索" onClick={() => setDiscoverQuery('')}><X size={16} /></button>}</div>
                </div>
                {!normalizedQuery && <>
                    <OverflowRow wrapperClassName="px-4" className="flex gap-2 overflow-x-auto py-1 no-scrollbar" aria-label="推荐领域分类">
                        <button type="button" onClick={() => setSelectedRealmId(null)} aria-pressed={selectedRealmId === null} className={`fw-chip ${selectedRealmId === null ? 'is-active' : ''}`}>推荐</button>
                        {realms.map(realm => <button type="button" key={realm.id} onClick={() => setSelectedRealmId(realm.id)} aria-pressed={selectedRealmId === realm.id} className={`fw-chip ${selectedRealmId === realm.id ? 'is-active' : ''}`}><span>{realm.emoji}</span>{realm.name}</button>)}
                        <button type="button" onClick={() => { setError(''); setSheet('newRealm'); }} className="fw-chip is-dashed"><Plus size={13} />新领域</button>
                    </OverflowRow>
                    {selectedRealm && <section className="fw-realm-banner mx-4 mt-2" style={{ background: FANWORK_REALM_TONES[selectedRealm.tone] || FANWORK_REALM_TONES.lavender }}>
                        <span className="text-[28px]">{selectedRealm.emoji}</span><div className="min-w-0 flex-1"><h2 className="text-[16px] font-bold text-[#252938]">{selectedRealm.name}</h2><p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-[#6f7584]">{selectedRealm.description}</p></div>
                        <button type="button" aria-pressed={reader.followedRealms.includes(selectedRealm.id)} onClick={() => void toggleRealmFollow(selectedRealm.id)} className={`fw-follow-btn ${reader.followedRealms.includes(selectedRealm.id) ? 'is-followed' : ''}`}>{reader.followedRealms.includes(selectedRealm.id) ? '已关注' : '+ 关注'}</button>
                    </section>}
                    <div className="mt-4 flex items-center justify-between px-4"><h2 className="text-[17px] font-bold text-[#252938]">{selectedRealm ? `${selectedRealm.name} · 推荐` : '为你推荐'}</h2><button type="button" disabled={busy} onClick={() => void randomRealmContent(selectedRealm?.id)} className="fw-mini-action"><Sparkle size={14} weight="fill" />随机生成</button></div>
                    {!feedEntries.length && <div className="fw-empty"><span>{selectedRealm ? '这个领域还没有内容' : '还没有推荐内容'}</span><div className="mt-3 flex justify-center gap-2"><button type="button" className="fw-soft-btn" onClick={() => { setSocialRealmId(selectedRealm?.id || realms[0]?.id || ''); setSheet('realmCompose'); }}>发第一条推荐</button><button type="button" disabled={busy} className="fw-soft-btn" onClick={() => void randomRealmContent(selectedRealm?.id || undefined)}>随机生成</button></div></div>}
                    <div className="fw-masonry mt-2">{feedEntries.map(entry => entry.kind === 'post' ? renderSocialCard(entry.post) : renderWorkCard(entry.work))}</div>
                </>}
                {normalizedQuery && <div className="px-4 pb-4">
                    <div className="mb-3 flex items-center justify-between"><p className="text-xs text-[#8f95a3]">搜索 “{normalizedQuery}” · {searchTotal} 个结果</p><button type="button" className="text-xs font-medium text-[#ff5b94]" onClick={() => setDiscoverQuery('')}>取消搜索</button></div>
                    {searchTotal === 0 && <div className="fw-empty">没有找到相关领域、作品或说说。<br />换个关键词试试。</div>}
                    {!!searchRealms.length && <section className="mb-4"><h2 className="mb-2 text-sm font-bold text-[#343846]">领域</h2><div className="grid grid-cols-2 gap-2.5">{searchRealms.map(renderRealmCard)}</div></section>}
                    {!!searchPosts.length && <section className="mb-4"><h2 className="mb-2 text-sm font-bold text-[#343846]">说说与推荐</h2><div className="fw-masonry">{searchPosts.map(renderSocialCard)}</div></section>}
                    {!!searchWorks.length && <section><h2 className="mb-2 text-sm font-bold text-[#343846]">同人作品</h2><div className="fw-masonry">{searchWorks.map(renderWorkCard)}</div></section>}
                </div>}
            </div>}

            {page === 'main' && bottomTab === 'home' && homeTab === 'square' && <div className="px-4 pb-6 pt-1">
                <div className="mb-3 flex items-end justify-between"><div><h2 className="text-[20px] font-bold text-[#252938]">广场</h2><p className="mt-1 text-xs leading-5 text-[#8c919e]">角色和路人的同人创作、二次元日常</p></div><button type="button" disabled={busy} onClick={() => void refreshSquare()} className="fw-mini-action"><Sparkle size={14} weight="fill" />刷新说说</button></div>
                {squarePosts.length ? <div className="space-y-2.5">{squarePosts.map(post => renderSocialCard(post))}</div> : <div className="fw-empty">广场还很安静，来发第一条说说吧。</div>}
            </div>}

            {page === 'main' && bottomTab === 'following' && <div className="px-4 pb-6 pt-1">
                {!followingRealms.length ? <div className="fw-empty"><BookOpen size={40} className="mx-auto mb-3 text-[#c7ccd6]" /><p>还没有关注的领域</p><p className="mt-1 text-xs">去「推荐」逛逛，关注感兴趣的领域。</p><button type="button" className="fw-primary-btn mt-4 rounded-full px-5" onClick={() => setBottomTab('recommend')}>看看推荐领域</button></div> : <>
                    <p className="mb-2 text-xs text-[#8c919e]">已关注 {followingRealms.length} 个领域</p>
                    <div className="mb-4 flex flex-wrap gap-2">{followingRealms.map(realm => <button type="button" key={realm.id} className="fw-chip is-active" onClick={() => openRealm(realm)}>{realm.emoji}{realm.name}</button>)}</div>
                    {followingFeed.length ? <div className="fw-masonry">{followingFeed.map(renderSocialCard)}</div> : <div className="fw-empty">关注的领域暂时没有新推荐。</div>}
                </>}
            </div>}

            {page === 'main' && bottomTab === 'recommend' && <div className="px-4 pb-6 pt-2">
                <div className="fw-recommend-head"><div><h2 className="text-[21px] font-bold text-[#252938]">找到你的同人舒适区</h2><p className="mt-1 text-xs leading-5 text-[#7f8594]">同人文、插画、听书、手作、Cos…每个领域都能自己创建或随机生成。</p></div><Sparkle size={34} weight="fill" className="mt-0.5 shrink-0 text-[#ffb0c7]" /></div>
                <div className="mt-3 grid grid-cols-2 gap-2.5"><button type="button" className="fw-realm-action fw-realm-create" onClick={() => { setNewRealmName(''); setNewRealmDescription(''); setNewRealmEmoji('✨'); setError(''); setSheet('newRealm'); }}><span className="grid h-8 w-8 place-items-center rounded-full bg-[#fff0f5] text-[#ff5b94]"><Plus size={19} /></span><span><strong className="block text-sm text-[#343846]">创建领域</strong><small className="text-[10px] text-[#989eac]">自己定义新种类</small></span></button><button type="button" disabled={busy} className="fw-realm-action fw-realm-random" onClick={() => void randomRealm()}><span className="grid h-8 w-8 place-items-center rounded-full bg-[#edf9fb] text-[#21b8b0]"><Sparkle size={19} weight="fill" /></span><span><strong className="block text-sm text-[#343846]">随机生成领域</strong><small className="text-[10px] text-[#989eac]">{busy ? '正在生成…' : '看看会开出什么'}</small></span></button></div>
                <h2 className="mb-2 mt-5 text-[15px] font-bold text-[#343846]">全部领域 <span className="ml-1 text-xs font-normal text-[#a0a5b1]">{realms.length}</span></h2>
                <div className="grid grid-cols-2 gap-2.5">{realms.map(renderRealmCard)}</div>
            </div>}

            {page === 'main' && bottomTab === 'mine' && <div className="fw-me pb-6">
                <section className="fw-me-hero">
                    <div className="flex items-start gap-3.5">
                        <div className="relative"><Avatar name={actorName} avatar={actorAvatar} size="lg" /><span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-[#20c8bd] text-[11px] font-bold text-white">V</span></div>
                        <div className="min-w-0 flex-1 pt-1"><button type="button" className="flex max-w-full items-center gap-1 text-left" onClick={() => setSheet('creatorOverview')}><h2 className="truncate text-[23px] font-bold tracking-wide text-[#202433]">{actorName}</h2><CaretRight size={18} className="shrink-0 text-[#aab0bd]" /></button><p className="mt-1 text-[11px] text-[#89909f]">{actorId === 'player' ? '同人创作者 · 正在产出热爱' : `${actorCharacter?.description || '同人创作者'} · 同人社区`}</p></div>
                    </div>
                    <div className="mt-5 grid grid-cols-4 text-center">
                        {[['文章', articleCount], ['热度', heat], ['粉丝', fans], ['关注', reader.followedRealms.length]].map(([label, value]) => <div key={label}><strong className="block text-[19px] font-bold tabular-nums text-[#202433]">{value}</strong><span className="mt-0.5 block text-[11px] text-[#8b91a0]">{label}</span></div>)}
                    </div>
                </section>
                <div className="px-3">
                    <section className="fw-me-card fw-quick-card" aria-label="我的快捷入口">
                        <button type="button" onClick={() => setSheet('liked')}><span className="fw-quick-icon bg-[#ffe9f1] text-[#ff5f9a]"><Heart size={23} weight="fill" /></span><span>喜欢/收藏</span><FanCount count={likedWorks.length + likedPosts.length} /></button>
                        <button type="button" onClick={() => setSheet('subscriptions')}><span className="fw-quick-icon bg-[#dff8f5] text-[#20bcb3]"><BookmarkSimple size={23} weight="fill" /></span><span>我的订阅</span><FanCount count={reader.followedRealms.length} /></button>
                        <button type="button" onClick={() => setSheet('history')}><span className="fw-quick-icon bg-[#e4f4ff] text-[#5db9ee]"><ClockCounterClockwise size={23} weight="fill" /></span><span>我的足迹</span></button>
                        <button type="button" onClick={() => setSheet('later')}><span className="fw-quick-icon bg-[#fff1d9] text-[#f4b04d]"><Receipt size={23} weight="fill" /></span><span>稍后再看</span><FanCount count={reader.saved.length} /></button>
                    </section>
                    <button type="button" className="fw-me-tip" onClick={() => { if (followingFeed[0]) openSocial(followingFeed[0]); else { setBottomTab('recommend'); } }}>
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white text-[#5bc9bd]"><Bell size={15} weight="fill" /></span>
                        <span className="min-w-0 flex-1 truncate text-left">{followingFeed[0] ? `你关注的「${realmName(followingFeed[0].realmId)}」有更新：${followingFeed[0].title}` : '去推荐看看，订阅你喜欢的同人领域'}</span><CaretRight size={17} className="shrink-0 text-[#b2b7c2]" />
                    </button>
                    <button type="button" className="fw-archive-banner" onClick={() => void openArchiveOfOurs()} disabled={archiveBusy} aria-label="打开 Archive of Ours 同人文库">
                        <span className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/15"><img src={ARCHIVE_OF_OURS_ICON} alt="" className="h-full w-full object-cover" /></span><span className="min-w-0 text-left"><strong className="block truncate font-serif text-[16px] tracking-wide text-[#fff5e5]">Archive of Ours</strong><small className="mt-0.5 block truncate text-[11px] text-white/70">围绕角色与真实聊天的同人文库</small></span></span>
                        <span className="shrink-0 rounded-full bg-[#ffe6a9] px-3 py-1.5 text-[11px] font-semibold text-[#5c4420]">{archiveBusy ? '打开中…' : '进入'}</span>
                    </button>
                    <section className="fw-me-card mb-3" aria-label="我的消息">
                        <h3 className="fw-section-title">我的消息</h3>
                        <div className="fw-message-grid">
                            <button type="button" onClick={() => setSheet('likeNotices')}><span className="fw-msg-icon text-[#ff6d9d]"><Heart size={23} weight="fill" /></span><FanCount count={likeNotices.length} /><span>收到的喜欢</span></button>
                            <button type="button" onClick={() => setSheet('commentNotices')}><span className="fw-msg-icon text-[#20b8b4]"><ChatCircle size={23} weight="fill" /></span><FanCount count={commentNotices.length} /><span>评论</span></button>
                            <button type="button" onClick={() => setSheet('chatNotices')}><span className="fw-msg-icon text-[#6cc6f3]"><UsersThree size={23} weight="fill" /></span><span>聊天</span></button>
                            <button type="button" onClick={() => setSheet('systemNotices')}><span className="fw-msg-icon text-[#f2ae43]"><Bell size={23} weight="fill" /></span><span>通知</span></button>
                        </div>
                    </section>
                    <section className="fw-me-card mb-3" aria-label="创作者中心">
                        <h3 className="fw-section-title">创作者中心</h3>
                        <div className="fw-creator-grid">
                            <button type="button" onClick={() => setSheet('creatorOverview')}><span className="fw-creator-icon"><PencilSimple size={23} weight="fill" /></span><span>创作首页</span></button>
                            <button type="button" onClick={() => setSheet('creatorWorks')}><span className="fw-creator-icon"><Receipt size={23} weight="fill" /></span><span>作品管理</span></button>
                            <button type="button" onClick={() => setSheet('creatorShowcase')}><span className="fw-creator-icon"><Compass size={23} weight="fill" /></span><span>作者橱窗</span></button>
                            <button type="button" onClick={() => setSheet('creatorIncome')}><span className="fw-creator-icon"><span className="text-[19px] font-bold">¥</span></span><span>创作收益</span></button>
                        </div>
                        <div className="fw-creator-note"><span className="grid h-5 w-5 place-items-center rounded-full bg-[#d9f6f2] text-[#20b9af]"><Sparkle size={12} weight="fill" /></span><span className="min-w-0 flex-1 truncate">本机同人创作激励：{publishedActorWorks.length + ownedPosts.length} 份作品正在被看见</span></div>
                    </section>
                    <section className="fw-me-card" aria-label="我的账户">
                        <div className="flex items-center justify-between"><h3 className="fw-section-title !mb-0">我的账户</h3><button type="button" onClick={() => setSheet('creatorOverview')} className="rounded-full border border-[#ffd5e2] px-3 py-1 text-[11px] font-medium text-[#ff5b94]">创作者档案</button></div>
                        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[#fafbfe] px-3 py-2.5"><Avatar name={actorName} avatar={actorAvatar} size="sm" /><div className="min-w-0 flex-1"><strong className="block truncate text-sm text-[#343846]">{actorName}</strong><span className="text-[11px] text-[#969ca9]">{actorId === 'player' ? '玩家账号' : '角色账号'} · 发布于本机同人社区</span></div></div>
                    </section>
                    <p className="px-3 pb-2 pt-5 text-center text-[10px] leading-5 text-[#a3a8b4]">同人创作与角色、路人的说说均为本地模拟内容，不涉及真实交易或对外发布。</p>
                </div>
            </div>}
        </div>

        {page === 'main' && <nav className="fw-bottom-nav" aria-label="同人创作主导航">
            <button type="button" aria-current={bottomTab === 'home' ? 'page' : undefined} onClick={() => { setBottomTab('home'); setSheet(null); }}><House size={23} weight={bottomTab === 'home' ? 'fill' : 'regular'} /><span>首页</span></button>
            <button type="button" aria-current={bottomTab === 'following' ? 'page' : undefined} onClick={() => { setBottomTab('following'); setSheet(null); }}><Heart size={23} weight={bottomTab === 'following' ? 'fill' : 'regular'} /><span>关注</span></button>
            <button type="button" aria-label="发布创作" aria-haspopup="dialog" onClick={() => setSheet('compose')} className="fw-nav-plus"><Plus size={26} weight="bold" /></button>
            <button type="button" aria-current={bottomTab === 'recommend' ? 'page' : undefined} onClick={() => { setBottomTab('recommend'); setSheet(null); }}><Sparkle size={23} weight={bottomTab === 'recommend' ? 'fill' : 'regular'} /><span>推荐</span></button>
            <button type="button" aria-current={bottomTab === 'mine' ? 'page' : undefined} onClick={() => { setBottomTab('mine'); setSheet(null); }}><UserCircle size={24} weight={bottomTab === 'mine' ? 'fill' : 'regular'} /><span>我的</span></button>
        </nav>}

        {sheet && <div className="fw-sheet-backdrop" role="dialog" aria-modal="true" aria-label={sheetTitle} onClick={() => { if (!busyRef.current) { setSheet(null); setError(''); } }}>
            <div className="fw-sheet" onClick={event => event.stopPropagation()}>
                <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-[18px] font-bold text-[#252938]">{sheetTitle}</h2><button type="button" aria-label="关闭面板" onClick={() => { setSheet(null); setError(''); }} className="grid h-8 w-8 place-items-center rounded-full bg-[#f2f3f6] text-[#7d8492]"><X size={17} /></button></div>
                {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                {sheet === 'compose' && <div className="space-y-2.5">
                    <button type="button" className="fw-compose-option" onClick={() => startEditor()}><span className="fw-compose-icon bg-[#fff0f5] text-[#ff5b94]"><PencilSimple size={22} weight="fill" /></span><span className="min-w-0 flex-1"><strong className="block text-[15px] text-[#2e3342]">写同人作品</strong><small className="mt-0.5 block text-[11px] text-[#969ca9]">长文、连载、草稿，支持 AI 草稿与配图</small></span><CaretRight size={18} className="text-[#b5bac5]" /></button>
                    <button type="button" className="fw-compose-option" onClick={() => openComposer('square')}><span className="fw-compose-icon bg-[#e7faf7] text-[#20b8b4]"><ChatCircle size={22} weight="fill" /></span><span className="min-w-0 flex-1"><strong className="block text-[15px] text-[#2e3342]">发广场说说</strong><small className="mt-0.5 block text-[11px] text-[#969ca9]">用当前身份分享今天的二次元日常</small></span><CaretRight size={18} className="text-[#b5bac5]" /></button>
                    <button type="button" className="fw-compose-option" onClick={() => openComposer('realm')}><span className="fw-compose-icon bg-[#eef4ff] text-[#6b9ff5]"><Sparkle size={22} weight="fill" /></span><span className="min-w-0 flex-1"><strong className="block text-[15px] text-[#2e3342]">发领域推荐</strong><small className="mt-0.5 block text-[11px] text-[#969ca9]">给喜欢的领域安利一篇宝藏内容</small></span><CaretRight size={18} className="text-[#b5bac5]" /></button>
                </div>}
                {sheet === 'squareCompose' && <div className="space-y-3">
                    <textarea autoFocus aria-label="说说内容" placeholder="分享此刻的同人创作或二次元日常…" maxLength={2000} rows={5} value={socialText} onChange={event => setSocialText(event.target.value)} className="fw-field resize-none" />
                    <input aria-label="说说标签" placeholder="标签，用空格或逗号分隔（可选）" value={socialTags} onChange={event => setSocialTags(event.target.value)} className="fw-field" />
                    <p className="text-[11px] text-[#9ba1ae]">将以「{actorName}」发布到广场</p>
                    <button type="button" disabled={busy || !socialText.trim()} onClick={() => void publishSocial()} className="fw-primary-btn w-full rounded-xl">{busy ? '发布中…' : '发布说说'}</button>
                </div>}
                {sheet === 'realmCompose' && <div className="space-y-3">
                    <label className="block text-xs font-medium text-[#6e7585]">推荐领域<select aria-label="推荐领域" value={socialRealmId} onChange={event => setSocialRealmId(event.target.value)} className="fw-field mt-1">{realms.map(realm => <option key={realm.id} value={realm.id}>{realm.emoji} {realm.name}</option>)}</select></label>
                    <input aria-label="推荐标题" placeholder="给这条推荐起个标题" maxLength={80} value={socialTitle} onChange={event => setSocialTitle(event.target.value)} className="fw-field" />
                    <textarea autoFocus aria-label="推荐正文" placeholder="写下你的安利或脑洞…" maxLength={5000} rows={5} value={socialText} onChange={event => setSocialText(event.target.value)} className="fw-field resize-none" />
                    <input aria-label="推荐标签" placeholder="标签，用空格或逗号分隔（可选）" value={socialTags} onChange={event => setSocialTags(event.target.value)} className="fw-field" />
                    <p className="text-[11px] text-[#9ba1ae]">将以「{actorName}」发布到「{realmName(socialRealmId)}」</p>
                    <button type="button" disabled={busy || !socialText.trim() || !socialTitle.trim()} onClick={() => void publishSocial()} className="fw-primary-btn w-full rounded-xl">{busy ? '发布中…' : '发布推荐'}</button>
                </div>}
                {sheet === 'newRealm' && <div className="space-y-3">
                    <div className="flex gap-2"><select aria-label="领域图标" value={newRealmEmoji} onChange={event => setNewRealmEmoji(event.target.value)} className="fw-field w-[86px] shrink-0 px-2 text-center">{FANWORK_REALM_EMOJIS.map(emoji => <option key={emoji} value={emoji}>{emoji}</option>)}</select><input aria-label="领域名称" placeholder="领域名称（最多 16 字）" maxLength={16} value={newRealmName} onChange={event => setNewRealmName(event.target.value)} className="fw-field min-w-0 flex-1" /></div>
                    <textarea aria-label="领域介绍" placeholder="这个领域聊什么？（可选）" maxLength={60} rows={3} value={newRealmDescription} onChange={event => setNewRealmDescription(event.target.value)} className="fw-field resize-none" />
                    <button type="button" disabled={busy || !newRealmName.trim()} onClick={() => void createRealm()} className="fw-primary-btn w-full rounded-xl">{busy ? '创建中…' : '创建领域'}</button>
                </div>}
                {['liked', 'subscriptions', 'history', 'later'].includes(sheet || '') && <div>
                    {collectionEntries.length === 0 ? <div className="fw-empty !py-10">{sheet === 'subscriptions' ? '还没有关注领域，去「推荐」逛逛吧。' : sheet === 'history' ? '还没有浏览足迹。' : sheet === 'later' ? '还没有加入稍后再看的内容。' : '还没有喜欢或收藏的内容。'}</div> : <div className="space-y-2">{collectionEntries.map((entry, index) => <button type="button" key={`${entry.target}:${index}`} onClick={() => openTarget(entry.target)} className="fw-list-row"><span className="fw-list-emoji">{entry.subtitle.includes('领域') || realms.find(realm => entry.title === realm.name) ? (realms.find(realm => entry.title === realm.name)?.emoji || '📁') : '📝'}</span><span className="min-w-0 flex-1"><strong className="block truncate text-sm text-[#303544]">{entry.title}</strong><small className="mt-0.5 block truncate text-[11px] text-[#9aa0ad]">{entry.subtitle}</small></span><CaretRight size={17} className="shrink-0 text-[#b8bdc7]" /></button>)}</div>}
                </div>}
                {['likeNotices', 'commentNotices', 'chatNotices', 'systemNotices'].includes(sheet || '') && <div>
                    {(() => {
                        const notices = sheet === 'likeNotices' ? likeNotices : sheet === 'commentNotices' ? commentNotices : [];
                        if (!notices.length) return <div className="fw-empty !py-10">{sheet === 'chatNotices' ? '暂无聊天消息。' : sheet === 'systemNotices' ? '暂无新通知。' : sheet === 'likeNotices' ? '还没有收到喜欢，发布作品或说说试试吧。' : '还没有收到评论。'}</div>;
                        return <div className="space-y-2">{notices.slice(0, 40).map(item => <div key={item.id} className="fw-list-row !cursor-default"><span className="fw-list-emoji">{sheet === 'likeNotices' ? '♥' : '💬'}</span><span className="min-w-0 flex-1"><span className="block text-sm leading-6 text-[#444a59]">{item.text}</span><small className="mt-0.5 block text-[11px] text-[#9aa0ad]">{relativeTime(item.at)}</small></span></div>)}</div>;
                    })()}
                </div>}
                {['creatorOverview', 'creatorWorks', 'creatorShowcase', 'creatorIncome'].includes(sheet || '') && <div>
                    {sheet === 'creatorOverview' && <div className="space-y-3"><div className="flex items-center gap-3 rounded-2xl bg-[#fff6f9] p-3"><Avatar name={actorName} avatar={actorAvatar} /><div><strong className="block text-base text-[#252938]">{actorName}</strong><span className="text-xs text-[#8f95a3]">同人社区创作者 · 当前身份</span></div></div><div className="grid grid-cols-2 gap-2.5">{[['已发布文章', publishedActorWorks.length], ['说说与推荐', ownedPosts.length], ['收到喜欢', receivedLikes], ['收到评论', receivedComments]].map(([label, value]) => <div key={label} className="rounded-2xl bg-[#f7f8fb] p-3"><strong className="block text-xl tabular-nums text-[#2b3040]">{value}</strong><span className="mt-1 block text-[11px] text-[#969ca9]">{label}</span></div>)}</div><button type="button" className="fw-primary-btn w-full rounded-xl" onClick={() => setSheet('creatorWorks')}>进入作品管理</button></div>}
                    {sheet === 'creatorWorks' && <div className="space-y-4">
                        <div><h3 className="mb-2 text-sm font-semibold text-[#4d5363]">同人作品 <span className="font-normal text-[#9da3b0]">{actorWorks.length}</span></h3>{actorWorks.length ? <div className="space-y-2">{actorWorks.map(work => <div key={work.id} className="fw-manage-row"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setSheet(null); openWork(work); }}><strong className="block truncate text-sm text-[#303544]">{work.title || '未命名草稿'}</strong><small className="mt-0.5 block text-[11px] text-[#9aa0ad]">{work.status === 'draft' ? '草稿' : '已发布'} · {work.likedBy.length} 喜欢 · {work.comments.length} 评论</small></button><button type="button" aria-label={`编辑${work.title || '未命名草稿'}`} onClick={() => startEditor(work)} className="fw-manage-edit"><PencilSimple size={15} /></button><button type="button" aria-label={`删除${work.title || '未命名草稿'}`} onClick={() => void removeWork(work)} className="fw-manage-delete"><Trash size={15} /></button></div>)}</div> : <p className="text-xs text-[#9aa0ad]">还没有同人作品。</p>}</div>
                        <div><h3 className="mb-2 text-sm font-semibold text-[#4d5363]">说说与推荐 <span className="font-normal text-[#9da3b0]">{ownedPosts.length}</span></h3>{ownedPosts.length ? <div className="space-y-2">{ownedPosts.map(post => <div key={post.id} className="fw-manage-row"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setSheet(null); openSocial(post); }}><strong className="block truncate text-sm text-[#303544]">{post.title || post.text.slice(0, 26)}</strong><small className="mt-0.5 block text-[11px] text-[#9aa0ad]">{post.surface === 'square' ? '广场说说' : realmName(post.realmId)} · {post.likedBy.length} 喜欢 · {post.comments.length} 评论</small></button><button type="button" aria-label={`删除${post.title || '说说'}`} onClick={() => void removeSocial(post)} className="fw-manage-delete"><Trash size={15} /></button></div>)}</div> : <p className="text-xs text-[#9aa0ad]">还没有发布说说或推荐。</p>}</div>
                    </div>}
                    {sheet === 'creatorShowcase' && <div>{publishedActorWorks.length + ownedPosts.length === 0 ? <div className="fw-empty !py-10">发布作品或说说后，这里会展示你的橱窗。</div> : <div className="fw-masonry">{publishedActorWorks.map(renderWorkCard)}{ownedPosts.map(renderSocialCard)}</div>}</div>}
                    {sheet === 'creatorIncome' && <div className="text-center"><div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#fff5d8] text-[26px] font-bold text-[#e3a431]">¥</div><p className="mt-3 text-[12px] text-[#9096a3]">本机虚拟创作激励</p><p className="mt-1 text-[32px] font-bold tabular-nums text-[#282d3c]">¥ {creatorIncome}</p><div className="mt-3 space-y-1 rounded-2xl bg-[#f7f8fb] p-3 text-xs leading-6 text-[#7f8594]"><p>创作热度 {heat} · 收到喜欢 {receivedLikes} · 收到评论 {receivedComments}</p><p>仅用于同人创作中心展示，不计入钱包，也不涉及真实收益。</p></div></div>}
                </div>}
            </div>
        </div>}

        {aiSheetOpen && <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/35 p-3" role="dialog" aria-modal="true" aria-label="AI 生成同人作品" onClick={() => setAiSheetOpen(false)}>
            <div className="w-full max-w-md rounded-3xl bg-[#fbf7f0] p-5 text-[#302823] shadow-2xl" onClick={event => event.stopPropagation()}>
                <div className="flex items-start justify-between gap-3"><div><h2 className="flex items-center gap-1.5 text-[17px] font-semibold"><Sparkle size={18} weight="fill" className="text-[#a44d53]" />AI 创作</h2><p className="mt-1 text-xs leading-5 text-[#7d7169]">可以直接生成一篇文章，也可以只生成一张配图；结果会放进作品编辑器，发布前还能改。</p></div><button type="button" aria-label="关闭AI生成" onClick={() => setAiSheetOpen(false)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/70 text-[#7d7169]"><X size={18} /></button></div>
                <label className="mt-4 block text-xs font-medium text-[#7d7169]">创作想法<textarea aria-label="AI生成想法" rows={3} value={aiSheetIdea} maxLength={300} onChange={event => setAiSheetIdea(event.target.value)} placeholder="可选：想写的场景、关系、氛围或方向，留空就让 AI 自由发挥" className="mt-1 w-full resize-y rounded-xl border border-[#e6d9cb] bg-white px-3 py-2 text-sm leading-6 text-[#302823] outline-none placeholder:text-[#b3a69b] focus:border-[#a44d53]" /></label>
                <label className="mt-3 block text-xs font-medium text-[#7d7169]">关联角色<select aria-label="AI生成关联角色" value={aiSheetSubjectId} onChange={event => setAiSheetSubjectId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[#e6d9cb] bg-white px-3 text-sm text-[#302823] outline-none focus:border-[#a44d53]"><option value="">不指定（按当前身份创作）</option>{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label>
                {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">{error}</p>}
                <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" disabled={busy || aiBusy || imageBusy} onClick={() => void quickAiArticle()} className="min-h-11 rounded-xl bg-[#a44d53] px-3 text-sm font-semibold text-white disabled:opacity-50">{aiBusy ? 'AI 写作中…' : 'AI 生成文章'}</button><button type="button" disabled={busy || aiBusy || imageBusy} onClick={() => void quickAiCover()} className="min-h-11 rounded-xl border border-[#a44d53] bg-white/60 px-3 text-sm font-semibold text-[#a44d53] disabled:opacity-50">{imageBusy ? 'AI 画图中…' : 'AI 生成配图'}</button></div>
            </div>
        </div>}
        {confirmDialog}
    </main>;
}
