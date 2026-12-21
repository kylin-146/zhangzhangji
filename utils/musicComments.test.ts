import { beforeEach, expect, it, vi } from 'vitest';
import { DB } from './db';
import { addMusicComment, readMusicComments } from './musicComments';

beforeEach(() => { vi.restoreAllMocks(); });

it('每首歌的评论单独存放，旧的无评论歌曲返回空数组', async () => {
  const getAsset = vi.spyOn(DB, 'getAsset').mockResolvedValue(null);
  const saveAsset = vi.spyOn(DB, 'saveAsset').mockResolvedValue(undefined);
  const row = await addMusicComment(42, '我', '  好听  ');
  expect(row.text).toBe('好听');
  expect(getAsset).toHaveBeenCalledWith('music_comments_v1_42');
  expect(saveAsset).toHaveBeenCalledWith('music_comments_v1_42', expect.stringContaining('好听'));
  expect(await readMusicComments(43)).toEqual([]);
});

it('拒绝空白或过长评论且不覆盖已有记录', async () => {
  const saveAsset = vi.spyOn(DB, 'saveAsset');
  await expect(addMusicComment(1, '我', '   ')).rejects.toThrow();
  await expect(addMusicComment(1, '我', 'x'.repeat(501))).rejects.toThrow();
  expect(saveAsset).not.toHaveBeenCalled();
});

it('损坏的存档内容被忽略，正常旧行仍能读取', async () => {
  vi.spyOn(DB, 'getAsset').mockResolvedValue(JSON.stringify([
    { id: 'old', author: '我', text: '喜欢', createdAt: 1000 },
    { id: 12, author: null, text: 'bad', createdAt: 'yesterday' },
  ]));
  expect(await readMusicComments(1)).toEqual([{ id: 'old', author: '我', text: '喜欢', createdAt: 1000 }]);
});
