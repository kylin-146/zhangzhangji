import { beforeEach, expect, it, vi } from 'vitest';

const feed = vi.hoisted(() => ({
    ensure: vi.fn(async () => {}),
    publish: vi.fn(async () => 'post-id'),
}));
vi.mock('./friendFeed', () => ({
    ensurePublicFriendFeed: feed.ensure,
    publishFriendPost: feed.publish,
    PUBLIC_FRIEND_FEED: 'public',
}));

import { DB } from './db';
import { musicShareSnapshot, musicShareText, shareSongToCharacter, shareSongToFriendFeed } from './musicSharing';

const song = { id: 42, name: '  晚风来信  ', artists: ' 林言 ', album: ' 夜间电台 ', albumPic: 'https://example.invalid/cover.jpg', duration: 180, fee: 1 };

beforeEach(() => {
    feed.ensure.mockClear(); feed.publish.mockClear();
});

it('生成歌曲卡片快照和分享文案', () => {
    expect(musicShareSnapshot(song)).toEqual({
        songId: 42, name: '  晚风来信  ', artists: ' 林言 ', album: ' 夜间电台 ', albumPic: 'https://example.invalid/cover.jpg', duration: 180, fee: 1,
    });
    expect(musicShareText(song)).toContain('♫ 分享一首歌');
    expect(musicShareText(song)).toContain('《  晚风来信  》 — 林言');
    expect(musicShareText(song)).toContain('专辑：夜间电台');
});

it('分享给角色会写入本地音乐卡片，不直接改角色歌单', async () => {
    vi.spyOn(DB, 'getCharacter').mockResolvedValue({ id: 'char-1', name: '小林' } as any);
    const save = vi.spyOn(DB, 'saveMessage').mockResolvedValue(7);
    await shareSongToCharacter('char-1', song);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
        charId: 'char-1', role: 'user', type: 'music_card', content: '[音乐卡片]',
        metadata: { intent: 'share', song: musicShareSnapshot(song) },
    }));
    vi.restoreAllMocks();
});

it('角色不存在时分享失败', async () => {
    vi.spyOn(DB, 'getCharacter').mockResolvedValue(undefined);
    await expect(shareSongToCharacter('missing', song)).rejects.toThrow('角色不存在');
    vi.restoreAllMocks();
});

it('分享到朋友圈写入公共广场文本动态', async () => {
    await shareSongToFriendFeed('我', song);
    expect(feed.ensure).toHaveBeenCalledTimes(1);
    expect(feed.publish).toHaveBeenCalledWith('public', '我', musicShareText(song));
});
