import React, { useState } from 'react';
import Modal from '../../components/os/Modal';
import type { CharacterProfile, Toast } from '../../types';
import type { ShareableMusic } from '../../utils/musicSharing';
import { shareSongToCharacter, shareSongToFriendFeed } from '../../utils/musicSharing';
import { trackEvent } from '../../utils/analytics';

interface Props {
    song: ShareableMusic;
    characters: CharacterProfile[];
    userName: string;
    addToast: (message: string, type?: Toast['type']) => void;
    addListeningPartner: (charId: string) => void;
    onClose: () => void;
}

/** Share the current song to a character or the public friend feed; "一起听" only joins the local session. */
export default function MusicShareModal({ song, characters, userName, addToast, addListeningPartner, onClose }: Props) {
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');

    const shareToCharacter = async (char: CharacterProfile, together: boolean) => {
        if (busy) return;
        setBusy(`${char.id}:${together ? 'listen' : 'share'}`); setError('');
        try {
            await shareSongToCharacter(char.id, song);
            if (together) addListeningPartner(char.id);
            trackEvent('分享歌曲', { destination: together ? 'together' : 'character', result: 'success' });
            addToast(together ? `已分享给 ${char.name}，并开始一起听` : `已分享给 ${char.name}`, 'success');
        } catch (cause) { trackEvent('分享歌曲', { destination: together ? 'together' : 'character', result: 'failed' }); setError(cause instanceof Error ? cause.message : '分享失败'); }
        finally { setBusy(''); }
    };

    const shareToFeed = async () => {
        if (busy) return;
        setBusy('feed'); setError('');
        try {
            await shareSongToFriendFeed(userName, song);
            trackEvent('分享歌曲', { destination: 'feed', result: 'success' });
            addToast('已分享到微博公共广场', 'success');
        } catch (cause) { trackEvent('分享歌曲', { destination: 'feed', result: 'failed' }); setError(cause instanceof Error ? cause.message : '动态分享失败'); }
        finally { setBusy(''); }
    };

    return <Modal isOpen title="分享歌曲" onClose={onClose}>
        <div className="space-y-4">
            <div className="rounded-2xl bg-slate-50 p-3"><strong className="text-sm">{song.name}</strong><p className="mt-1 text-xs text-slate-500">{song.artists}</p></div>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <section className="space-y-2">
                <h4 className="text-xs font-bold text-slate-500">分享给角色</h4>
                {characters.length ? characters.map(char => <div key={char.id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{char.name}</span>
                    <button type="button" disabled={!!busy} onClick={() => void shareToCharacter(char, false)} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-50">分享</button>
                    <button type="button" disabled={!!busy} onClick={() => void shareToCharacter(char, true)} className="rounded-lg bg-pink-50 px-3 py-2 text-xs font-bold text-pink-700 disabled:opacity-50">一起听</button>
                </div>) : <p className="text-sm text-slate-400">还没有角色，请先创建角色。</p>}
            </section>
            <section className="space-y-2">
                <h4 className="text-xs font-bold text-slate-500">分享到朋友圈</h4>
                <button type="button" disabled={!!busy} onClick={() => void shareToFeed()} className="w-full rounded-xl bg-sky-50 px-3 py-3 text-sm font-bold text-sky-700 disabled:opacity-50">{busy === 'feed' ? '分享中…' : '分享到微博公共广场'}</button>
                <p className="text-xs leading-relaxed text-slate-400">分享会生成一条本地动态，不会上传音频文件；分享给角色会发送一张歌曲卡片，不会自动加入角色歌单。</p>
            </section>
        </div>
    </Modal>;
}
