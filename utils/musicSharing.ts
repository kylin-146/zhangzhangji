import { DB } from './db';
import { ensurePublicFriendFeed, publishFriendPost, PUBLIC_FRIEND_FEED } from './friendFeed';

export interface ShareableMusic {
    id: number;
    name: string;
    artists: string;
    album?: string;
    albumPic?: string;
    duration?: number;
    fee?: number;
    local?: boolean;
}

export interface MusicShareSnapshot {
    songId: number;
    name: string;
    artists: string;
    album: string;
    albumPic: string;
    duration: number;
    fee: number;
}

export function musicShareSnapshot(song: ShareableMusic): MusicShareSnapshot {
    return {
        songId: song.id,
        name: String(song.name || '').slice(0, 200),
        artists: String(song.artists || '').slice(0, 200),
        album: String(song.album || '').slice(0, 200),
        albumPic: String(song.albumPic || ''),
        duration: typeof song.duration === 'number' && Number.isFinite(song.duration) ? song.duration : 0,
        fee: typeof song.fee === 'number' && Number.isFinite(song.fee) ? song.fee : 0,
    };
}

export function musicShareText(song: ShareableMusic): string {
    const artists = song.artists?.trim() || '未知歌手';
    const album = song.album?.trim();
    return `♫ 分享一首歌\n《${song.name}》 — ${artists}${album ? `\n专辑：${album}` : ''}`;
}

/** Send a card to a character's private chat. It does not auto-add to their playlist. */
export async function shareSongToCharacter(charId: string, song: ShareableMusic): Promise<number> {
    if (!charId || !(await DB.getCharacter(charId))) throw new Error('角色不存在');
    return DB.saveMessage({
        charId,
        role: 'user',
        type: 'music_card',
        content: '[音乐卡片]',
        metadata: { intent: 'share', song: musicShareSnapshot(song) },
    });
}

/** Publish a text music post to the public friend feed; requires no account or external music API. */
export async function shareSongToFriendFeed(authorName: string, song: ShareableMusic): Promise<string> {
    await ensurePublicFriendFeed();
    return publishFriendPost(PUBLIC_FRIEND_FEED, authorName || '我', musicShareText(song));
}
