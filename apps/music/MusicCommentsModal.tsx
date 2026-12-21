import React, { useEffect, useState } from 'react';
import Modal from '../../components/os/Modal';
import type { APIConfig, CharacterProfile, UserProfile } from '../../types';
import type { ShareableMusic } from '../../utils/musicSharing';
import { addMusicComment, generateCharacterMusicComment, readMusicComments, type MusicComment } from '../../utils/musicComments';
import { trackEvent } from '../../utils/analytics';

interface Props {
    song: ShareableMusic;
    characters: CharacterProfile[];
    userProfile: UserProfile;
    apiConfig: APIConfig;
    onClose: () => void;
}

export default function MusicCommentsModal({ song, characters, userProfile, apiConfig, onClose }: Props) {
    const [comments, setComments] = useState<MusicComment[]>([]);
    const [text, setText] = useState('');
    const [selectedId, setSelectedId] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;
        setComments([]); setError(''); setText(''); setSelectedId('');
        readMusicComments(song.id).then(rows => { if (active) setComments(rows); }).catch(() => { if (active) setError('评论加载失败'); });
        return () => { active = false; };
    }, [song.id]);

    const send = async () => {
        if (busy || !text.trim()) return;
        setBusy(true); setError('');
        try {
            await addMusicComment(song.id, userProfile.name || '我', text);
            setComments(await readMusicComments(song.id));
            setText('');
            trackEvent('歌曲评论', { source: 'user', result: 'success' });
        } catch (cause) { trackEvent('歌曲评论', { source: 'user', result: 'failed' }); setError(cause instanceof Error ? cause.message : '评论保存失败'); }
        finally { setBusy(false); }
    };

    const askCharacter = async () => {
        const char = characters.find(item => item.id === selectedId);
        if (busy || !char) return;
        setBusy(true); setError('');
        try {
            await generateCharacterMusicComment({ song, character: char, user: userProfile, apiConfig });
            setComments(await readMusicComments(song.id));
            trackEvent('歌曲评论', { source: 'character', result: 'success' });
        } catch (cause) { trackEvent('歌曲评论', { source: 'character', result: 'failed' }); setError(cause instanceof Error ? cause.message : '角色评论失败'); }
        finally { setBusy(false); }
    };

    return <Modal isOpen title={`《${song.name}》评论`} onClose={onClose}>
        <div className="space-y-4">
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="space-y-3" aria-live="polite">
                {comments.length ? comments.map(comment => <article key={comment.id} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500"><strong className="min-w-0 truncate text-slate-700">{comment.author}</strong><time dateTime={new Date(comment.createdAt).toISOString()}>{new Date(comment.createdAt).toLocaleDateString()}</time></div>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{comment.text}</p>
                </article>) : <p className="py-5 text-center text-sm text-slate-500">还没有评论</p>}
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-3">
                <label htmlFor="music-comment-input" className="block text-sm font-semibold">写评论</label>
                <textarea id="music-comment-input" value={text} maxLength={500} onChange={event => setText(event.target.value)} rows={3} className="w-full resize-none rounded-xl border border-slate-200 p-3 text-sm focus:border-primary focus:outline-none" />
                <button type="button" disabled={busy || !text.trim()} onClick={() => void send()} className="min-h-11 w-full rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? '处理中…' : '发布评论'}</button>
            </div>
            {!!characters.length && <div className="space-y-2 border-t border-slate-100 pt-3">
                <label htmlFor="music-comment-character" className="block text-sm font-semibold">邀请角色评论</label>
                <select id="music-comment-character" value={selectedId} onChange={event => setSelectedId(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                    <option value="">选择角色</option>
                    {characters.map(char => <option key={char.id} value={char.id}>{char.name}</option>)}
                </select>
                <button type="button" disabled={busy || !selectedId} onClick={() => void askCharacter()} className="min-h-11 w-full rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">{busy ? '正在生成评论…' : '生成角色评论'}</button>
            </div>}
        </div>
    </Modal>;
}
