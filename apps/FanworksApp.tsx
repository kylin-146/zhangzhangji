import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, ChatCircle, PencilSimple, Plus, Trash, PaperPlaneTilt } from '@phosphor-icons/react';
import BackButton from '../components/os/BackButton';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { useOS } from '../context/OSContext';
import { authorKey, commentFanwork, deleteFanwork, listFanworks, saveFanwork, toggleFanworkLike, type Fanwork, type FanworkAuthor } from '../utils/fanworks';
import './fanworks.css';

type Page = 'feed' | 'mine' | 'editor' | 'detail';
const displayDate = (timestamp: number) => new Date(timestamp).toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

export default function FanworksApp() {
    const { closeApp, characters, userProfile } = useOS();
    const [page, setPage] = useState<Page>('feed');
    const [works, setWorks] = useState<Fanwork[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [actorId, setActorId] = useState('player');
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [tags, setTags] = useState('');
    const [subjectId, setSubjectId] = useState('');
    const [comment, setComment] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const busyRef = useRef(false);
    const { requestConfirm, confirmDialog } = useConfirmDialog();
    const actor: FanworkAuthor = actorId === 'player' ? { kind: 'player' } : { kind: 'character', characterId: actorId };
    const actorName = actorId === 'player' ? (userProfile.name || '我') : characters.find(c => c.id === actorId)?.name || '已删除的角色';
    const selected = works.find(work => work.id === selectedId);
    const charNames = useMemo(() => new Map(characters.map(c => [c.id, c.name])), [characters]);
    const refresh = useCallback(async () => setWorks(await listFanworks()), []);
    useEffect(() => { void refresh().catch(() => setError('作品读取失败，请重新打开应用')); }, [refresh]);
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
        setTitle(work?.title ?? ''); setBody(work?.body ?? '');
        setTags(work?.tags.join('，') ?? ''); setSubjectId(work?.characterId ?? '');
        setError(''); setPage('editor');
    }
    async function save(status: Fanwork['status']) {
        const source = selected && owned(selected) ? selected : undefined;
        await run(async () => {
            await saveFanwork({ title, body, tags: tags.split(/[,，#\n]/).map(tag => tag.trim()).filter(Boolean), author: actor, authorName: actorName, characterId: subjectId || undefined }, status, source?.id);
            setPage('mine'); setSelectedId(null);
        });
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
        <header className="fanworks-header"><BackButton onClick={back} /><div className="fanworks-heading"><h1>{page === 'editor' ? '编辑作品' : page === 'detail' ? '作品' : '同人创作'}</h1></div>{page !== 'editor' && page !== 'detail' && <button type="button" className="fanworks-create" onClick={() => startEditor()} aria-label="写作品"><Plus size={20} /></button>}</header>
        {page !== 'editor' && page !== 'detail' && <nav className="fanworks-tabs" aria-label="作品分类"><button type="button" aria-current={page === 'feed' ? 'page' : undefined} onClick={() => setPage('feed')}>发现</button><button type="button" aria-current={page === 'mine' ? 'page' : undefined} onClick={() => setPage('mine')}>我的作品</button></nav>}
        <div className="fanworks-main">
            <label className="fanworks-identity">当前身份 <select value={actorId} onChange={event => { setActorId(event.target.value); setError(''); }} disabled={page === 'editor' && !!selectedId}>{[{ id: 'player', name: userProfile.name || '我' }, ...characters].map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            {error && <p className="fanworks-error" role="alert">{error}</p>}
            {(page === 'feed' || page === 'mine') && <section aria-label="作品列表" className="fanworks-list">
                {!visible.length && <p className="fanworks-empty">{page === 'mine' ? '还没有作品，写下第一篇吧。' : '还没有公开作品。'}</p>}
                {visible.map(work => <article key={work.id} className="fanworks-card">
                    <button type="button" className="fanworks-card-body" onClick={() => { setSelectedId(work.id); setComment(''); setPage('detail'); }}>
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
                <textarea aria-label="正文" placeholder="写下你的故事" maxLength={30000} rows={12} value={body} onChange={event => setBody(event.target.value)} />
                <input aria-label="标签" placeholder="标签，用逗号分隔" value={tags} onChange={event => setTags(event.target.value)} />
                <div className="fanworks-actions"><button type="button" disabled={busy} className="fanworks-secondary" onClick={() => void save('draft')}>保存草稿</button><button type="button" disabled={busy} className="fanworks-primary" onClick={() => void save('published')}><PaperPlaneTilt size={17} /> 发布</button></div>
                {selected && owned(selected) && <button type="button" disabled={busy} className="fanworks-delete" onClick={() => void remove(selected)}><Trash size={16} /> 删除作品</button>}
            </section>}
            {page === 'detail' && selected && <article className="fanworks-detail">
                {selected.status === 'draft' && !owned(selected) ? <p className="fanworks-empty">作品尚未发布</p> : <>
                    <span className="fanworks-byline">{selected.authorName || (selected.author.kind === 'player' ? '我' : charNames.get(selected.author.characterId) || '已删除的角色')} · {displayDate(selected.publishedAt || selected.updatedAt)}</span>
                    <h2>{selected.title || '未命名草稿'}</h2>
                    {selected.characterId && <p className="fanworks-subject">关联角色：{charNames.get(selected.characterId) || '已删除的角色'}</p>}
                    <div className="fanworks-prose">{selected.body}</div>
                    <div>{selected.tags.map(tag => <span key={tag} className="fanworks-tag">#{tag}</span>)}</div>
                    {owned(selected) && <div className="fanworks-detail-tools"><button type="button" onClick={() => startEditor(selected)}><PencilSimple size={16} /> 编辑</button><button type="button" onClick={() => void remove(selected)}><Trash size={16} /> 删除</button></div>}
                    {selected.status === 'published' && <><button type="button" className="fanworks-like" aria-pressed={selected.likedBy.includes(authorKey(actor))} disabled={busy} onClick={() => void run(async () => { await toggleFanworkLike(selected.id, actor); })}><Heart size={19} weight={selected.likedBy.includes(authorKey(actor)) ? 'fill' : 'regular'} /> 喜欢 {selected.likedBy.length}</button>
                        <section className="fanworks-comments"><h3>评论 {selected.comments.length}</h3>{selected.comments.map(item => <div key={item.id} className="fanworks-comment"><strong>{item.name || (item.author.kind === 'player' ? '我' : charNames.get(item.author.characterId) || '已删除的角色')}</strong><time>{displayDate(item.createdAt)}</time><p>{item.text}</p></div>)}<form onSubmit={event => { event.preventDefault(); void run(async () => { await commentFanwork(selected.id, actor, actorName, comment); setComment(''); }); }}><textarea aria-label="写评论" placeholder="写评论" maxLength={1000} rows={3} value={comment} onChange={event => setComment(event.target.value)} /><button type="submit" disabled={!comment.trim() || busy} className="fanworks-primary">发送评论</button></form></section>
                    </>}
                </>}
            </article>}
        </div>{confirmDialog}
    </main>;
}
