import React, { useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import type { FriendPost } from '../../utils/friendFeed';
import { ensurePublicFriendFeed, publishFriendPost, readFriendFeed, subscribeFriendFeed } from '../../utils/friendFeed';
import { putImageBlob } from '../../utils/blobRef';
import { processImageToBlob } from '../../utils/file';
import { FRIEND_POST_TEXT_LIMIT } from '../../utils/friendFeedLimits';
import { aiJsonText, generateAiText, parseAiJson } from '../../utils/aiTextGeneration';
import { readCardPoolModelSettings } from '../../utils/characterCardPool';
import { buildRolePortraitPrompt, defaultRoleAppearance, generateImageFromPrompt, readRoleAppearance } from '../../utils/roleAppearance';
import { trackEvent } from '../../utils/analytics';
import TokenImg from '../../components/os/TokenImg';

const segmentsOf = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const randomNames = ['路过的观众', '便利店的夜班店员', '隔壁桌的陌生人', '刚下班的上班族', '巷口拍照的人'];
type AuthorKind = 'me' | 'character' | 'random';

export default function SubmissionPanel({ authorName }: { authorName: string }) {
    const { characters, apiConfig, addToast } = useOS();
    const [posts, setPosts] = useState<FriendPost[]>([]), [selected, setSelected] = useState<FriendPost | null>(null);
    const [title, setTitle] = useState(''), [script, setScript] = useState(''), [photo, setPhoto] = useState<Blob | null>(null);
    const [preview, setPreview] = useState(''), [segment, setSegment] = useState(0), [playing, setPlaying] = useState(false);
    const [busy, setBusy] = useState(false), [aiBusy, setAiBusy] = useState(false), [error, setError] = useState('');
    const [authorKind, setAuthorKind] = useState<AuthorKind>('me'), [authorId, setAuthorId] = useState('');
    const [randomAuthor, setRandomAuthor] = useState(''), [aiIdea, setAiIdea] = useState('');
    const currentCharacter = authorKind === 'character' ? characters.find(item => item.id === authorId) : undefined;
    const effectiveAuthorName = authorKind === 'me' ? (authorName || '我') : authorKind === 'character' ? (currentCharacter?.name || '') : randomAuthor.trim();

    useEffect(() => { if (!photo) { setPreview(''); return; } const url = URL.createObjectURL(photo); setPreview(url); return () => URL.revokeObjectURL(url); }, [photo]);
    useEffect(() => {
        let alive = true;
        const refresh = () => {
            void readFriendFeed().then(feed => { if (alive) setPosts(feed.posts.filter(p => p.submission).sort((a, b) => b.createdAt - a.createdAt)); })
                .catch(e => { if (alive) setError(e instanceof Error ? e.message : '稿件读取失败'); });
        };
        refresh();
        const unsubscribe = subscribeFriendFeed(refresh);
        return () => { alive = false; unsubscribe(); };
    }, []);
    useEffect(() => {
        if (!playing || !selected) return;
        const lines = selected.submission?.segments || [];
        if (segment >= lines.length - 1) { setPlaying(false); return; }
        const timer = window.setTimeout(() => setSegment(segment + 1), Math.max(1800, Math.min(9000, lines[segment].length * 180)));
        return () => window.clearTimeout(timer);
    }, [playing, selected, segment]);

    const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type) || file.size > 10 * 1024 * 1024) {
            setError('请选择不超过 10 MB 的 JPG、PNG、WebP、GIF 或 AVIF 图片'); return;
        }
        setBusy(true); setError('');
        try { const image = await processImageToBlob(file, { maxWidth: 1600, quality: .85 }); if (image.size > 24 * 1024 * 1024) throw Error('图片处理后不能超过 24 MB'); setPhoto(image); }
        catch (e) { setError(e instanceof Error ? e.message : '图片读取失败'); }
        finally { setBusy(false); }
    };

    const generateSubmission = async () => {
        if (busy || aiBusy) return;
        if (authorKind === 'character' && !currentCharacter) { setError('请选择投稿角色'); return; }
        setAiBusy(true); setError('');
        let textReady = false;
        try {
            const raw = await generateAiText(apiConfig,
                '你是蟑蟑机直播/图文区的投稿写手。写适合手机竖屏播放的图文视频稿：一张画面配分行字幕。内容像真人随手分享，不解释 AI 身份，不使用 Markdown。只输出一个 JSON 对象。',
                `投稿人类型：${authorKind === 'me' ? '玩家本人' : authorKind === 'character' ? `角色（${currentCharacter?.name || ''}）` : '随机路人（请自拟一个自然的昵称）'}\n投稿人名字：${effectiveAuthorName || '待生成'}\n角色简介：${currentCharacter?.description || ''}\nAI 想法：${aiIdea.trim() || '（没有，请自然发挥）'}\n要求：标题不超过 80 字；字幕 4 到 10 段，每段一句、不超过 120 字；另写一段 imagePrompt 描述画面。只输出 JSON，例如 {"authorName":"可选","title":"...","segments":["..."],"imagePrompt":"..."}`,
                { maxTokens: 1600 });
            const parsed = parseAiJson(raw) as { authorName?: unknown; title?: unknown; segments?: unknown; imagePrompt?: unknown } | null;
            const nextTitle = aiJsonText(parsed?.title, 80);
            const nextSegments = Array.isArray(parsed?.segments) ? parsed.segments.map(value => typeof value === 'string' ? value.trim().slice(0, 200) : '').filter(Boolean).slice(0, 40) : [];
            const aiAuthor = aiJsonText(parsed?.authorName, 40);
            const nextImagePrompt = aiJsonText(parsed?.imagePrompt, 500);
            if (!nextTitle || !nextSegments.length || !nextImagePrompt) throw new Error('AI 返回的图文稿不完整，请重试。');
            setTitle(nextTitle); setScript(nextSegments.join('\n')); textReady = true;
            if (authorKind === 'random' && !randomAuthor.trim()) setRandomAuthor(aiAuthor || randomNames[Math.floor(Math.random() * randomNames.length)]);
            const models = await readCardPoolModelSettings();
            if (!models.image.endpoint || !models.image.apiKey || !models.image.model) {
                setError('文案已生成，但还没有配置生图模型。请到 设置 → 角色卡池模型，或手动选择画面。'); return;
            }
            setBusy(true);
            const appearance = currentCharacter ? await readRoleAppearance(currentCharacter.id).catch(() => defaultRoleAppearance()) : defaultRoleAppearance();
            const built = buildRolePortraitPrompt(
                { name: currentCharacter?.name || effectiveAuthorName || '未命名作者', description: currentCharacter?.description || '' },
                appearance,
                `手机竖屏图文视频封面，${nextImagePrompt}，主体清晰，适度背景`,
            );
            const imageUrl = await generateImageFromPrompt(built.prompt, models.image);
            const response = await fetch(imageUrl);
            if (!response.ok) throw new Error(`配图下载失败（${response.status}）`);
            const imageBlob = await response.blob();
            if (!imageBlob.type.startsWith('image/')) throw new Error('生图接口返回的不是图片');
            setPhoto(imageBlob);
            addToast('AI 图文稿已生成，可以继续修改后发布', 'success');
        } catch (cause) {
            setError(textReady ? `文案已生成，但配图失败：${cause instanceof Error ? cause.message : '请手动选择画面'}` : cause instanceof Error ? cause.message : 'AI 生成失败，请检查模型设置后重试。');
        } finally { setAiBusy(false); setBusy(false); }
    };

    const publish = async (event: React.FormEvent) => {
        event.preventDefault();
        const lines = segmentsOf(script);
        if (!photo || !title.trim() || title.length > 80 || !lines.length || lines.length > 40 || lines.some(s => s.length > 200) || `${title.trim()}\n${lines.join('\n')}`.length > FRIEND_POST_TEXT_LIMIT) {
            setError('请填写标题、选择图片并输入 1–40 段文字（每段最多 200 字，合计最多 4000 字）'); return;
        }
        if (!effectiveAuthorName) { setError('请选择或填写投稿人'); return; }
        setBusy(true); setError('');
        try {
            await ensurePublicFriendFeed();
            const url = await putImageBlob(photo);
            await publishFriendPost('public', effectiveAuthorName, `${title.trim()}\n${lines.join('\n')}`, undefined, [{ url, thumbnail: url }], 'main', undefined, { title: title.trim(), segments: lines });
            trackEvent('角色直播图文投稿成功');
            setTitle(''); setScript(''); setPhoto(null);
        } catch (e) {
            trackEvent('角色直播图文投稿失败'); setError(e instanceof Error ? e.message : '发布失败，请重试');
        } finally { setBusy(false); }
    };

    return <main className="a02-content a02-submissions">
        {selected ? <><button type="button" className="a02-secondary" onClick={() => { setSelected(null); setPlaying(false); }}>返回稿件</button><h2>{selected.submission?.title}</h2><div className="a02-stage">{selected.images?.[0]?.url && <TokenImg value={selected.images[0].url} alt={selected.submission?.title || '稿件画面'} />}<div className="a02-subtitle" role="status">{selected.submission?.segments[segment]}</div></div><div className="a02-controls"><button type="button" onClick={() => { setSegment(0); setPlaying(true); }}>从头播放</button><button type="button" onClick={() => setPlaying(false)}>暂停</button><button type="button" disabled={segment >= (selected.submission?.segments.length || 1) - 1} onClick={() => { setSegment(i => i + 1); setPlaying(false); }}>下一段</button><span>{segment + 1} / {selected.submission?.segments.length}</span></div></> :
            <><h2>图文投稿</h2>
                <div className="a02-list">{posts.length ? posts.map(post => <button type="button" key={post.id} onClick={() => { setSelected(post); setSegment(0); setPlaying(false); }}>{post.images?.[0]?.url && <TokenImg value={post.images[0].url} alt="" />}<span><strong>{post.submission?.title}</strong><br />{post.authorName} · {new Date(post.createdAt).toLocaleString()}</span></button>) : <p>还没有图文稿件</p>}</div>
                <form className="a02-panel a02-form" onSubmit={publish}>
                    <label htmlFor="a02-post-author">投稿人</label>
                    <select id="a02-post-author" value={authorKind} onChange={e => { const next = e.target.value as AuthorKind; setAuthorKind(next); if (next === 'character' && !authorId && characters[0]) setAuthorId(characters[0].id); }} disabled={busy || aiBusy}>
                        <option value="me">我（{authorName || '我'}）</option>
                        <option value="character" disabled={!characters.length}>角色</option>
                        <option value="random">随机路人</option>
                    </select>
                    {authorKind === 'character' && <><label htmlFor="a02-post-character">投稿角色</label><select id="a02-post-character" value={authorId} onChange={e => setAuthorId(e.target.value)} disabled={busy || aiBusy}>{characters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></>}
                    {authorKind === 'random' && <><label htmlFor="a02-post-random">路人名字</label><input id="a02-post-random" value={randomAuthor} maxLength={40} placeholder="留空时由 AI 生成" onChange={e => setRandomAuthor(e.target.value)} disabled={busy || aiBusy} /></>}
                    <label htmlFor="a02-post-idea">AI 想法（可选）</label>
                    <input id="a02-post-idea" value={aiIdea} maxLength={200} placeholder="比如：雨夜便利店、刚下班的角色" onChange={e => setAiIdea(e.target.value)} disabled={busy || aiBusy} />
                    <button type="button" className="a02-primary" disabled={busy || aiBusy} onClick={() => void generateSubmission()}>{aiBusy ? '正在生成图文稿…' : 'AI 生成图文稿'}</button>
                    <label htmlFor="a02-post-title">标题</label>
                    <input id="a02-post-title" value={title} maxLength={80} onChange={e => setTitle(e.target.value)} disabled={busy || aiBusy} />
                    <label htmlFor="a02-post-image">画面图片</label>
                    <input id="a02-post-image" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" disabled={busy || aiBusy} onChange={e => void pick(e)} />
                    {preview && <img className="a02-post-preview" src={preview} alt="稿件预览" />}
                    <label htmlFor="a02-post-script">字幕（每行一段）</label>
                    <textarea id="a02-post-script" value={script} onChange={e => setScript(e.target.value)} maxLength={8040} disabled={busy || aiBusy} />
                    <button type="submit" className="a02-primary" disabled={busy || aiBusy}>{busy ? '保存中…' : '发布稿件'}</button>
                </form></>}
        {error && <p className="a02-feedback" role="alert">{error}</p>}
    </main>;
}
