import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB } from './db';
import { exportActivityTextAsset, isActivityTextAsset } from './activityBackup';
import {
  createForumBoard,
  createForumPost,
  createForumReply,
  emptyForumState,
  formatForumTime,
  FORUM_ALL_BOARDS,
  FORUM_DEFAULT_BOARD_ID,
  FORUM_STORAGE_KEY,
  forumBoardName,
  forumPostsForBoard,
  parseForumState,
  randomForumStrangerName,
  randomForumStrangerNames,
  readForumState,
  updateForumSettings,
} from './forum';

const userPost = {
  boardId: FORUM_DEFAULT_BOARD_ID, title: '周末散步', text: '沿着河边走了很久。',
  authorId: 'user', authorName: '小明', authorKind: 'user' as const, createdAt: 1767225600000,
};
const characterPost = {
  boardId: 'chat', title: '角色动态', text: '今天店里来了位熟客。',
  authorId: 'char-forum-1', authorName: '小满', authorKind: 'character' as const, createdAt: 1767225700000,
};

beforeEach(async () => {
  await DB.saveAsset(FORUM_STORAGE_KEY, JSON.stringify(emptyForumState()));
});
afterEach(() => vi.restoreAllMocks());

describe('论坛存储', () => {
  it('默认带多个板块，用户帖、角色帖和回复重启后仍在，并按板块筛选', async () => {
    const defaults = await readForumState();
    expect(defaults.boards.map(board => board.id)).toEqual(['chat', 'daily', 'ask', 'fanworks', 'whisper']);
    expect(defaults.boards.map(board => board.name)).toEqual(['闲聊灌水', '日常分享', '问答互助', '同人创作', '悄悄话']);
    const post = await createForumPost(userPost);
    const rolePost = await createForumPost(characterPost);
    await createForumReply(post.id, { text: '听起来不错', authorId: 'user', authorName: '小明', authorKind: 'user', createdAt: 1767225650000 });
    await createForumReply(rolePost.id, { text: '是哪位熟客？', authorId: 'char-forum-2', authorName: '阿梨', authorKind: 'character', createdAt: 1767225750000 });

    const reloaded = await readForumState();
    const storedUser = reloaded.posts.find(item => item.id === post.id)!;
    const storedRole = reloaded.posts.find(item => item.id === rolePost.id)!;
    expect(storedUser).toMatchObject({ authorId: 'user', authorName: '小明', authorKind: 'user', createdAt: 1767225600000 });
    expect(storedRole).toMatchObject({ authorId: 'char-forum-1', authorName: '小满', authorKind: 'character', createdAt: 1767225700000 });
    expect(storedUser.replies).toEqual([
      expect.objectContaining({ authorName: '小明', text: '听起来不错', createdAt: 1767225650000 }),
    ]);
    expect(storedRole.replies[0]).toMatchObject({ authorName: '阿梨', authorKind: 'character' });

    expect(forumPostsForBoard(reloaded, FORUM_ALL_BOARDS).map(item => item.id)).toEqual([rolePost.id, post.id]);
    expect(forumPostsForBoard(reloaded, FORUM_DEFAULT_BOARD_ID).map(item => item.id)).toEqual([post.id]);
    expect(forumPostsForBoard(reloaded, 'chat').map(item => item.id)).toEqual([rolePost.id]);
    expect(forumPostsForBoard(reloaded, 'ask')).toEqual([]);
    expect(forumBoardName(reloaded, 'chat')).toBe('闲聊灌水');
    expect(formatForumTime(storedRole.createdAt)).not.toBe('');
    expect(parseForumState(JSON.stringify(reloaded))).toEqual(reloaded);
  });

  it('路人帖以 stranger 身份保存，生成多个路人昵称时不重名也不冒充玩家', async () => {
    const post = await createForumPost({
      boardId: 'fanworks', title: '路过放个脑洞', text: '今天想到一个很好玩的设定。',
      authorId: 'stranger:路过的风', authorName: '路过的风', authorKind: 'stranger',
    });
    const reloaded = await readForumState();
    expect(reloaded.posts.find(item => item.id === post.id)).toMatchObject({
      authorId: 'stranger:路过的风', authorName: '路过的风', authorKind: 'stranger',
    });
    const names = randomForumStrangerNames(5, ['小明', '路过的风']);
    expect(names).toHaveLength(5);
    expect(new Set(names).size).toBe(5);
    expect(names).not.toContain('小明');
    expect(names).not.toContain('路过的风');
  });

  it('论坛设置可保存自动刷新和论坛记忆开关', async () => {
    expect((await readForumState()).settings).toEqual({ memoryEnabled: true, autoRefresh: false });
    const next = await updateForumSettings({ autoRefresh: true, memoryEnabled: false });
    expect(next).toEqual({ memoryEnabled: false, autoRefresh: true });
    expect((await readForumState()).settings).toEqual({ memoryEnabled: false, autoRefresh: true });
    expect(parseForumState(JSON.stringify({ version: 1, boards: [], posts: [] })).settings)
      .toEqual({ memoryEnabled: true, autoRefresh: false });
  });

  it('旧版内置分享吧并入日常分享，旧帖子不丢', () => {
    const legacy = parseForumState(JSON.stringify({
      version: 1,
      boards: [{ id: 'share', name: '分享', description: '把喜欢的东西拿出来', createdAt: 0 }],
      posts: [{
        id: 'legacy-share-post', boardId: 'share', authorId: 'user', authorName: '小明',
        authorKind: 'user', title: '旧分享', text: '旧内容', createdAt: 1767225600000, replies: [],
      }],
    }));
    expect(legacy.boards.some(board => board.id === 'share')).toBe(false);
    expect(legacy.posts.find(post => post.id === 'legacy-share-post')?.boardId).toBe(FORUM_DEFAULT_BOARD_ID);
  });

  it('楼中楼保留父楼与指定对象，旧平铺回复可读，错误引用原子拒绝', async () => {
    const post = await createForumPost(characterPost);
    const first = await createForumReply(post.id, {text: '先回帖', authorId: 'user', authorName: '小明'});
    const second = await createForumReply(post.id, {text: '接你的话', authorId: 'char-forum-2', authorName: '阿梨',
      parentReplyId: first.id, targetParticipantId: 'user'});
    expect(second).toMatchObject({parentReplyId: first.id, targetParticipantId: 'user'});
    expect((await readForumState()).posts[0].replies).toEqual([first, second]);
    await expect(createForumReply(post.id, {text: '坏目标', authorName: '我', parentReplyId: first.id,
      targetParticipantId: 'char-forum-2'})).rejects.toThrow('楼层不一致');
    await expect(createForumReply(post.id, {text: '坏楼层', authorName: '我', parentReplyId: 'absent'})).rejects.toThrow('指定的回复不存在');
    expect((await readForumState()).posts[0].replies).toHaveLength(2);
    const legacy = await DB.getAsset(FORUM_STORAGE_KEY);
    const parsed = JSON.parse(legacy!);
    delete parsed.posts[0].replies[0].parentReplyId;
    delete parsed.posts[0].replies[0].targetParticipantId;
    expect(parseForumState(JSON.stringify(parsed)).posts[0].replies[0]).toEqual(first);
  });

  it('同一个后台任务重复送达只保留第一条，按 taskId 和 id 都幂等', async () => {
    const first = await createForumPost({
      id: 'a10:task-forum-1', taskId: 'task-forum-1', boardId: FORUM_DEFAULT_BOARD_ID,
      title: '散步回来', text: '傍晚沿河走了一圈', authorId: 'char-forum-1', authorName: '小满',
      authorKind: 'character', createdAt: 1767225600000,
    });
    const replay = await createForumPost({
      id: 'a10:task-forum-1', taskId: 'task-forum-1', boardId: FORUM_DEFAULT_BOARD_ID,
      title: '改动后的标题', text: '重复内容', authorId: 'char-forum-1', authorName: '小满',
      authorKind: 'character', createdAt: 1767225600001,
    });
    const sameTaskOtherId = await createForumPost({
      id: 'another-post-id', taskId: 'task-forum-1', boardId: FORUM_DEFAULT_BOARD_ID,
      title: '另一个编号', text: '重复内容', authorId: 'char-forum-1', authorName: '小满',
      authorKind: 'character', createdAt: 1767225600002,
    });
    expect(replay.id).toBe(first.id);
    expect(sameTaskOtherId.id).toBe(first.id);
    const state = await readForumState();
    expect(state.posts).toHaveLength(1);
    expect(state.posts[0]).toMatchObject({ title: '散步回来', text: '傍晚沿河走了一圈', taskId: 'task-forum-1' });
  });

  it('板块可以新增，坏板块或空内容不会写入', async () => {
    const board = await createForumBoard({ name: '摄影', description: '随手拍' });
    const post = await createForumPost({ ...userPost, boardId: board.id, title: '傍晚', text: '一张照片' });
    expect((await readForumState()).posts.find(item => item.id === post.id)?.boardId).toBe(board.id);
    await expect(createForumPost({ ...userPost, boardId: 'missing' })).rejects.toThrow('板块不存在');
    await expect(createForumPost({ ...userPost, title: '   ' })).rejects.toThrow('请填写帖子标题');
    expect((await readForumState()).posts).toHaveLength(1);
  });

  it('新贴吧可以设置角色、自己或随机路人当吧主', async () => {
    const strangerName = randomForumStrangerName();
    const characterBoard = await createForumBoard({
      name: '角色主理', description: '角色当吧主', owner: { kind: 'character', id: 'char-1', name: '小满' },
    });
    const userBoard = await createForumBoard({
      name: '自己主理', owner: { kind: 'user', id: 'user', name: '小明' },
    });
    const strangerBoard = await createForumBoard({
      name: '路人主理', owner: { kind: 'stranger', name: strangerName },
    });
    const state = await readForumState();
    expect(state.boards.find(item => item.id === characterBoard.id)?.owner).toEqual({ kind: 'character', id: 'char-1', name: '小满' });
    expect(state.boards.find(item => item.id === userBoard.id)?.owner).toEqual({ kind: 'user', id: 'user', name: '小明' });
    expect(state.boards.find(item => item.id === strangerBoard.id)?.owner).toEqual({ kind: 'stranger', name: strangerName });
    expect(strangerName.trim().length).toBeGreaterThan(0);
  });

  it('写入事务失败时 reject，不把半截帖子留在库里', async () => {
    const originalPut = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof originalPut>) {
      if (this.name === 'assets') {
        this.transaction.abort();
        return { onsuccess: null, onerror: null } as unknown as IDBRequest;
      }
      return originalPut.apply(this, args);
    });
    try {
      await expect(createForumPost(userPost)).rejects.toBeTruthy();
    } finally {
      put.mockRestore();
    }
    expect((await readForumState()).posts).toEqual([]);
  });

  it('论坛行属于活动文字存档，会随现有文字备份导出', async () => {
    await createForumPost(userPost);
    const row = await DB.getAsset(FORUM_STORAGE_KEY);
    expect(isActivityTextAsset(FORUM_STORAGE_KEY)).toBe(true);
    const exported = exportActivityTextAsset({ id: FORUM_STORAGE_KEY, data: row! });
    expect(exported?.id).toBe(FORUM_STORAGE_KEY);
    const restored = JSON.parse(exported!.data);
    expect(restored.posts[0]).toMatchObject({ title: '周末散步', authorName: '小明', text: '沿着河边走了很久。' });
  });

  it('损坏的论坛存档会报错，不用空数据覆盖', () => {
    expect(() => parseForumState('{bad')).toThrow('论坛数据无法读取');
    expect(() => parseForumState(JSON.stringify({ version: 1, boards: [] }))).toThrow('论坛帖子数据无法读取');
  });
});
