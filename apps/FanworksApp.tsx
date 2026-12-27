import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowClockwise, Heart, ChatCircle, PencilSimple, Plus, Sparkle, Trash, PaperPlaneTilt, X } from '@phosphor-icons/react';
import BackButton from '../components/os/BackButton';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { useOS } from '../context/OSContext';
import { authorKey, commentFanwork, deleteFanwork, listFanworks, saveFanwork, toggleFanworkLike, type Fanwork, type FanworkAuthor } from '../utils/fanworks';
import { aiJsonText, generateAiText, parseAiJson } from '../utils/aiTextGeneration';
import { readCardPoolModelSettings } from '../utils/characterCardPool';
import { ARCHIVE_OF_OURS_ICON, ARCHIVE_OF_OURS_ID, ensureArchiveOfOursInstalled } from '../utils/bundledArchiveOfOurs';
import { buildRolePortraitPrompt, defaultRoleAppearance, generateImageFromPrompt, readRoleAppearance } from '../utils/roleAppearance';
import './fanworks.css';

type Page = 'feed' | 'mine' | 'editor' | 'detail';
const displayDate = (timestamp: number) => new Date(timestamp).toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

export default function FanworksApp() {
    const { closeApp, openCustomApp, characters, userProfile, apiConfig, addToast } = useOS();
    const [page, setPage] = useState<Page>('feed');
    const [works, setWorks] = useState<Fanwork[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [actorId, setActorId] = useState('player');
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [coverImage, setCoverImage] = useState('');
    const [tags, setTags] = useState('');
    const [subjectId, setSubjectId] = useState('');
    const [comment, setComment] = useState('');
    const [busy, setBusy] = useState(false);
    const [aiBusy, setAiBusy] = useState(false);
    const [imageBusy, setImageBusy] = useState(false);
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [aiIdea, setAiIdea] = useState('');
    const [aiSheetOpen, setAiSheetOpen] = useState(false);
    const [aiSheetIdea, setAiSheetIdea] = useState('');
    const [aiSheetSubjectId, setAiSheetSubjectId] = useState('');
    const [error, setError] = useState('');
    const busyRef = useRef(false);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const { requestConfirm, confirmDialog } = useConfirmDialog();
    const actor: FanworkAuthor = actorId === 'player' ? { kind: 'player' } : { kind: 'character', characterId: actorId };
    const actorName = actorId === 'player' ? (userProfile.name || '我') : characters.find(c => c.id === actorId)?.name || '已删除的角色';
    const selected = works.find(work => work.id === selectedId);
    const charNames = useMemo(() => new Map(characters.map(c => [c.id, c.name])), [characters]);
    const refresh = useCallback(async () => setWorks(await listFanworks()), []);
    const pullDistance = usePullToRefresh(
        scrollerRef,
        (page === 'feed' || page === 'mine') && !aiSheetOpen,
        async () => {
            try {
                await refresh();
                addToast('同人作品已刷新', 'info');
            } catch (cause) {
                setError(cause instanceof Error ? cause.message : '作品刷新失败，请稍后再试');
            }
        },
    );
    useEffect(() => { void refresh().catch(() => setError('作品读取失败，请重新打开应用')); }, [refresh]);

    useLocalBackHandler(() => {
        if (!aiSheetOpen) return false;
        setAiSheetOpen(false);
        return true;
    }, 35, aiSheetOpen);
    const owned = (work: Fanwork) => authorKey(work.author) === authorKey(actor);
    const visible = page === 'mine' ? works.filter(owned) : works.filter(work => work.status === 'published');

    async function run(action: () => Promise<void>) {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError('');
        try { await action(); await refresh(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '保存失败，请重试'); }
        finally { busyRef.current = false; setBusy(false); }
    }
    function startEditor(work?: Fanwork) {
        setSelectedId(work?.id ?? null);
        setTitle(work?.title ?? ''); setBody(work?.body ?? ''); setCoverImage(work?.coverImage ?? '');
        setTags(work?.tags.join('，') ?? ''); setSubjectId(work?.characterId ?? '');
        setError(''); setPage('editor');
    }
    async function save(status: Fanwork['status']) {
        const source = selected && owned(selected) ? selected : undefined;
        await run(async () => {
            await saveFanwork({ title, body, coverImage, tags: tags.split(/[,，#\n]/).map(tag => tag.trim()).filter(Boolean), author: actor, authorName: actorName, characterId: subjectId || undefined }, status, source?.id);
            setPage('mine'); setSelectedId(null);
        });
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
            if (Array.isArray(parsed?.tags)) {
                setTags(parsed.tags.map(tag => String(tag).trim()).filter(Boolean).slice(0, 8).join('，'));
            } else if (typeof parsed?.tags === 'string') {
                setTags(parsed.tags.slice(0, 120));
            }
            setAiIdea(idea);
            if (options.openEditor) {
                setSelectedId(null);
                setSubjectId(subjectKey);
                setCoverImage('');
                setPage('editor');
            }
            setError(''); addToast('AI 已生成一篇草稿，可以继续修改');
            return true;
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'AI 生成失败，请检查模型设置后重试。');
            return false;
        } finally { setAiBusy(false); }
    }
    async function generateCover(options: { idea?: string; subjectId?: string; openEditor?: boolean } = {}): Promise<boolean> {
        if (busyRef.current || imageBusy) return false;
        setImageBusy(true); setError('');
        try {
            const models = await readCardPoolModelSettings();
            if (!models.image.endpoint || !models.image.apiKey || !models.image.model) {
                throw new Error('请先到 设置 → 角色卡池模型 中填写生图模型地址、密钥和模型 ID。');
            }
            const subjectKey = options.subjectId ?? subjectId;
            const subject = subjectKey ? characters.find(c => c.id === subjectKey) : undefined;
            const ideaText = (options.idea ?? aiIdea).trim();
            const idea = options.openEditor
                ? (ideaText || (subject ? `为${subject.name}创作一幅同人插画` : '根据当前身份创作一幅同人插画'))
                : (ideaText || title.trim() || body.trim().slice(0, 240) || '根据当前作品气质创作一幅同人插画');
            const appearance = subject ? await readRoleAppearance(subject.id).catch(() => defaultRoleAppearance()) : defaultRoleAppearance();
            const built = buildRolePortraitPrompt(
                { name: subject?.name || actorName, description: subject?.description || '' },
                appearance,
                `同人作品竖向封面插画，创作想法：${idea}，清晰主体，适度背景，不要文字`,
            );
            const url = await generateImageFromPrompt(built.prompt, models.image);
            setCoverImage(url);
            if (options.openEditor) {
                setSelectedId(null);
                setSubjectId(subjectKey);
                setTitle(ideaText.slice(0, 100) || (subject ? `${subject.name} 同人插画` : 'AI 同人插画'));
                setBody('');
                setTags('');
                setAiIdea(ideaText);
                setPage('editor');
            }
            addToast('AI 配图已生成', 'success');
            return true;
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'AI 配图失败，请检查生图模型设置后重试。');
            return false;
        } finally { setImageBusy(false); }
    }

    function openAiSheet() {
        setAiSheetIdea(aiIdea.trim());
        setAiSheetSubjectId(subjectId);
        setError('');
        setAiSheetOpen(true);
    }

    async function quickAiArticle() {
        const ok = await generateDraft({ idea: aiSheetIdea, subjectId: aiSheetSubjectId, openEditor: true });
        if (!ok) return;
        setAiSheetOpen(false);
        setAiSheetIdea('');
        setAiSheetSubjectId('');
    }

    async function quickAiCover() {
        const ok = await generateCover({ idea: aiSheetIdea, subjectId: aiSheetSubjectId, openEditor: true });
        if (!ok) return;
        setAiSheetOpen(false);
        setAiSheetIdea('');
        setAiSheetSubjectId('');
    }
    async function openArchiveOfOurs() {
        if (busyRef.current) return;
        busyRef.current = true;
        setArchiveBusy(true);
        setError('');
        try {
            await ensureArchiveOfOursInstalled();
            openCustomApp(ARCHIVE_OF_OURS_ID);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Archive of Ours 打开失败，请稍后再试。');
        } finally {
            busyRef.current = false;
            setArchiveBusy(false);
        }
    }
    async function remove(work: Fanwork) {
        if (!await requestConfirm({ title: '删除作品', message: `确定删除《${work.title || '未命名草稿'}》？评论与喜欢也会一并删除。`, confirmText: '删除', variant: 'danger' })) return;
        await run(async () => { await deleteFanwork(work.id, actor); setSelectedId(null); setPage('mine'); });
    }
    function back() {
        if (page === 'editor' || page === 'detail') { setPage(page === 'editor' && selected?.status === 'draft' ? 'mine' : 'feed'); setError(''); }
        else if (page === 'mine') setPage('feed');
        else closeApp();
    }

    return <main className="fanworks" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="fanworks-header"><BackButton onClick={back} /><div className="fanworks-heading"><h1>{page === 'editor' ? '编辑作品' : page === 'detail' ? '作品' : '同人创作'}</h1></div>{page !== 'editor' && page !== 'detail' && <div className="fanworks-header-actions"><button type="button" className="fanworks-ai-create" onClick={openAiSheet}><Sparkle size={15} weight="fill" />AI 生成</button><button type="button" className="fanworks-create" onClick={() => startEditor()} aria-label="写作品"><Plus size={20} /></button></div>}</header>
        {page !== 'editor' && page !== 'detail' && <nav className="fanworks-tabs" aria-label="作品分类"><button type="button" aria-current={page === 'feed' ? 'page' : undefined} onClick={() => setPage('feed')}>发现</button><button type="button" aria-current={page === 'mine' ? 'page' : undefined} onClick={() => setPage('mine')}>我的作品</button></nav>}
        <div ref={scrollerRef} className="fanworks-main">
            {pullDistance > 0 && <div className="fanworks-pull" role="status" style={{ height: pullDistance }}><ArrowClockwise size={14} />{pullDistance >= 42 ? '松开刷新' : '下滑刷新'}</div>}
            <label className="fanworks-identity">当前身份 <select value={actorId} onChange={event => { setActorId(event.target.value); setError(''); }} disabled={page === 'editor' && !!selectedId}>{[{ id: 'player', name: userProfile.name || '我' }, ...characters].map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            {error && <p className="fanworks-error" role="alert">{error}</p>}
            {(page === 'feed' || page === 'mine') && <button type="button" className="fanworks-archive-entry" onClick={() => void openArchiveOfOurs()} disabled={archiveBusy} aria-label="打开 Archive of Ours 同人文库">
                <img src={ARCHIVE_OF_OURS_ICON} alt="" className="fanworks-archive-icon" />
                <span className="fanworks-archive-copy"><strong>Archive of Ours</strong><span>围绕角色与真实聊天的同人文库 · 分章阅读与收藏</span></span>
                <span className="fanworks-archive-action">{archiveBusy ? '正在打开…' : '进入'}</span>
            </button>}
            {(page === 'feed' || page === 'mine') && <section aria-label="作品列表" className="fanworks-list">
                {!visible.length && <p className="fanworks-empty">{page === 'mine' ? '还没有作品，写下第一篇吧。' : '还没有公开作品。'}</p>}
                {visible.map(work => <article key={work.id} className="fanworks-card">
                    <button type="button" className="fanworks-card-body" onClick={() => { setSelectedId(work.id); setComment(''); setPage('detail'); }}>
                        {work.coverImage && <img className="fanworks-cover" src={work.coverImage} alt="" />}
                        <span className="fanworks-byline">{work.authorName || (work.author.kind === 'player' ? '我' : charNames.get(work.author.characterId) || '已删除的角色')} · {displayDate(work.publishedAt || work.updatedAt)}{work.status === 'draft' && ' · 草稿'}</span>
                        <h2>{work.title || '未命名草稿'}</h2><p>{work.body || '正文待写'}</p>
                        {work.characterId && <span className="fanworks-subject">{charNames.get(work.characterId) || '已删除的角色'}</span>}
                        {work.tags.map(tag => <span key={tag} className="fanworks-tag">#{tag}</span>)}
                    </button><div className="fanworks-card-footer"><Heart size={16} /> {work.likedBy.length}<ChatCircle size={16} /> {work.comments.length}{owned(work) && <button type="button" onClick={() => startEditor(work)}><PencilSimple size={16} /> 编辑</button>}</div>
                </article>)}
            </section>}
            {page === 'editor' && <section className="fanworks-editor" aria-label="编辑作品">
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
                {selected && owned(selected) && <button type="button" disabled={busy} className="fanworks-delete" onClick={() => void remove(selected)}><Trash size={16} /> 删除作品</button>}
            </section>}
            {page === 'detail' && selected && <article className="fanworks-detail">
                {selected.status === 'draft' && !owned(selected) ? <p className="fanworks-empty">作品尚未发布</p> : <>
                    <span className="fanworks-byline">{selected.authorName || (selected.author.kind === 'player' ? '我' : charNames.get(selected.author.characterId) || '已删除的角色')} · {displayDate(selected.publishedAt || selected.updatedAt)}</span>
                    <h2>{selected.title || '未命名草稿'}</h2>
                    {selected.coverImage && <img className="fanworks-detail-cover" src={selected.coverImage} alt="作品封面" />}
                    {selected.characterId && <p className="fanworks-subject">关联角色：{charNames.get(selected.characterId) || '已删除的角色'}</p>}
                    <div className="fanworks-prose">{selected.body}</div>
                    <div>{selected.tags.map(tag => <span key={tag} className="fanworks-tag">#{tag}</span>)}</div>
                    {owned(selected) && <div className="fanworks-detail-tools"><button type="button" onClick={() => startEditor(selected)}><PencilSimple size={16} /> 编辑</button><button type="button" onClick={() => void remove(selected)}><Trash size={16} /> 删除</button></div>}
                    {selected.status === 'published' && <><button type="button" className="fanworks-like" aria-pressed={selected.likedBy.includes(authorKey(actor))} disabled={busy} onClick={() => void run(async () => { await toggleFanworkLike(selected.id, actor); })}><Heart size={19} weight={selected.likedBy.includes(authorKey(actor)) ? 'fill' : 'regular'} /> 喜欢 {selected.likedBy.length}</button>
                        <section className="fanworks-comments"><h3>评论 {selected.comments.length}</h3>{selected.comments.map(item => <div key={item.id} className="fanworks-comment"><strong>{item.name || (item.author.kind === 'player' ? '我' : charNames.get(item.author.characterId) || '已删除的角色')}</strong><time>{displayDate(item.createdAt)}</time><p>{item.text}</p></div>)}<form onSubmit={event => { event.preventDefault(); void run(async () => { await commentFanwork(selected.id, actor, actorName, comment); setComment(''); }); }}><textarea aria-label="写评论" placeholder="写评论" maxLength={1000} rows={3} value={comment} onChange={event => setComment(event.target.value)} /><button type="submit" disabled={!comment.trim() || busy} className="fanworks-primary">发送评论</button></form></section>
                    </>}
                </>}
            </article>}
        </div>
        {aiSheetOpen && <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/35 p-3" role="dialog" aria-modal="true" aria-label="AI 生成同人作品" onClick={() => setAiSheetOpen(false)}>
            <div className="w-full max-w-md rounded-3xl bg-[#fbf7f0] p-5 text-[#302823] shadow-2xl" onClick={event => event.stopPropagation()}>
                <div className="flex items-start justify-between gap-3">
                    <div><h2 className="flex items-center gap-1.5 text-[17px] font-semibold"><Sparkle size={18} weight="fill" className="text-[#a44d53]" />AI 创作</h2><p className="mt-1 text-xs leading-5 text-[#7d7169]">可以直接生成一篇文章，也可以只生成一张配图；结果会放进作品编辑器，发布前还能改。</p></div>
                    <button type="button" aria-label="关闭AI生成" onClick={() => setAiSheetOpen(false)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/70 text-[#7d7169]"><X size={18} /></button>
                </div>
                <label className="mt-4 block text-xs font-medium text-[#7d7169]">创作想法<textarea aria-label="AI生成想法" rows={3} value={aiSheetIdea} maxLength={300} onChange={event => setAiSheetIdea(event.target.value)} placeholder="可选：想写的场景、关系、氛围或方向，留空就让 AI 自由发挥" className="mt-1 w-full resize-y rounded-xl border border-[#e6d9cb] bg-white px-3 py-2 text-sm leading-6 text-[#302823] outline-none placeholder:text-[#b3a69b] focus:border-[#a44d53]" /></label>
                <label className="mt-3 block text-xs font-medium text-[#7d7169]">关联角色<select aria-label="AI生成关联角色" value={aiSheetSubjectId} onChange={event => setAiSheetSubjectId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[#e6d9cb] bg-white px-3 text-sm text-[#302823] outline-none focus:border-[#a44d53]"><option value="">不指定（按当前身份创作）</option>{characters.map(character => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label>
                {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">{error}</p>}
                <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" disabled={busy || aiBusy || imageBusy} onClick={() => void quickAiArticle()} className="min-h-11 rounded-xl bg-[#a44d53] px-3 text-sm font-semibold text-white disabled:opacity-50">{aiBusy ? 'AI 写作中…' : 'AI 生成文章'}</button><button type="button" disabled={busy || aiBusy || imageBusy} onClick={() => void quickAiCover()} className="min-h-11 rounded-xl border border-[#a44d53] bg-white/60 px-3 text-sm font-semibold text-[#a44d53] disabled:opacity-50">{imageBusy ? 'AI 画图中…' : 'AI 生成配图'}</button></div>
            </div>
        </div>}
        {confirmDialog}
    </main>;
}
