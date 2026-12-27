import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {DB} from './db';
import {FRIEND_FEED_KEY, emptyFriendFeed, ensurePublicFriendFeed, readFriendFeed} from './friendFeed';
import {applyA10ActivityResult, A10_RESULT_KIND, defaultA10Settings, normalizeA10Settings, parseA10Result, readA10Settings, saveA10Settings} from './a10Activity';
import {getBlobForRef} from './blobRef';
import {dispatchAmsgResult} from './amsgResults';
import {emptyForumState, FORUM_DEFAULT_BOARD_ID, FORUM_STORAGE_KEY, readForumState} from './forum';

const char = (id: string) => ({id, name: '小满', systemPrompt: '说话温柔而简短。'} as any);
const result = (overrides: Record<string, unknown> = {}) => ({
  resultKind: A10_RESULT_KIND, taskId: 'task-a10-1', activityKind: 'submission', charId: 'char-a10-ui',
  createdAt: 1767225600000, title: '午后的风', text: '第一段\n第二段', imageUrl: 'https://example.invalid/a.png', ...overrides,
});

beforeEach(async () => {
  await DB.saveAsset(FRIEND_FEED_KEY, JSON.stringify(emptyFriendFeed()));
  await DB.saveAsset(FORUM_STORAGE_KEY, JSON.stringify(emptyForumState()));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  await DB.saveCharacter(char('char-a10-ui'));
});
afterEach(() => vi.unstubAllGlobals());

describe('A10 客户端设置和结果落地', () => {
  it('默认带可发送的角色口吻，保存后读回并根据坏值归一化', async () => {
    const c = char('char-a10-settings');
    const defaults = defaultA10Settings(c);
    expect(defaults.prompt).toContain('小满');
    expect(Object.values(defaults.roles).every(role => !role.enabled)).toBe(true);
    const saved = normalizeA10Settings(c, {...defaults, prompt: '  ', roles: {forum_post: {enabled: true, intervalMinutes: 60}, submission: {enabled: false, intervalMinutes: 360}, free_roam: {enabled: false, intervalMinutes: 360}}});
    expect(saved.prompt).toContain('小满');
    expect(saved.roles.forum_post.intervalMinutes).toBe(360);
    await saveA10Settings(c, saved);
    expect((await readA10Settings(c)).prompt).toBe(saved.prompt);
  });

  it('图文结果写入正确作者和单张本地图，不改用户的公共广场设置；重复任务不重复入库', async () => {
    expect(parseA10Result(result())?.title).toBe('午后的风');
    expect(await applyA10ActivityResult(result())).toBe(true);
    expect(await applyA10ActivityResult(result())).toBe(true);
    const feed = await readFriendFeed();
    expect(feed.publicFeed).not.toBe(true);
    const posts = feed.posts.filter(p => p.id === 'a10:task-a10-1');
    expect(posts).toHaveLength(1);
    expect(posts[0].authorId).toBe('char-a10-ui');
    expect(posts[0].submission).toEqual({title: '午后的风', segments: ['第一段', '第二段']});
    expect(posts[0].images?.[0].url).toMatch(/^blobref:/);
    expect(await getBlobForRef(posts[0].images![0].url)).toBeTruthy();
    expect(feed.circles.some(circle => circle.memberIds.includes('char-a10-ui'))).toBe(true);
  });

  it('自由活动结果写回同一活动存储并可按任务 ID 去重', async () => {
    const free = result({taskId: 'task-free-1', activityKind: 'free_roam', text: '去公园散了步', imageUrl: undefined});
    expect(await applyA10ActivityResult(free)).toBe(true);
    expect(await applyA10ActivityResult(free)).toBe(true);
    const activities = await DB.getXhsActivities('char-a10-ui');
    expect(activities.filter(a => a.id === 'a10:task-free-1')).toEqual([expect.objectContaining({actionType: 'post', content: expect.objectContaining({body: '去公园散了步'})})]);
  });

  it('角色后台普通发帖写进论坛而不是朋友圈，同一任务只落一条', async () => {
    const forum = result({taskId: 'task-forum-1', activityKind: 'forum_post', title: '散步回来', text: '傍晚沿河走了一圈', imageUrl: undefined});
    expect(await applyA10ActivityResult(forum)).toBe(true);
    expect(await applyA10ActivityResult(forum)).toBe(true);
    const state = await readForumState();
    expect(state.posts.filter(post => post.id === 'a10:task-forum-1')).toEqual([
      expect.objectContaining({
        boardId: FORUM_DEFAULT_BOARD_ID, authorId: 'char-a10-ui', authorName: '小满',
        authorKind: 'character', title: '散步回来', text: '傍晚沿河走了一圈', createdAt: 1767225600000,
        taskId: 'task-forum-1', replies: [],
      }),
    ]);
    expect((await readFriendFeed()).posts).toHaveLength(0);
  });

  it('论坛写入失败时结果不销账，也不会改写朋友圈', async () => {
    const originalPut = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof originalPut>) {
      if (this.name === 'assets') {
        this.transaction.abort();
        return { onsuccess: null, onerror: null } as unknown as IDBRequest;
      }
      return originalPut.apply(this, args);
    });
    try {
      expect(await dispatchAmsgResult(result({taskId: 'task-forum-fail', activityKind: 'forum_post', imageUrl: undefined}))).toBe(false);
    } finally {
      put.mockRestore();
    }
    expect((await readForumState()).posts).toHaveLength(0);
    expect((await readFriendFeed()).posts).toHaveLength(0);
  });

  it('缺少任务 ID 的坏结果不销账，不写任何内容', async () => {
    expect(parseA10Result(result({taskId: ''}))).toBeNull();
    expect(await applyA10ActivityResult(result({taskId: ''}))).toBe(false);
    expect((await readFriendFeed()).posts).toHaveLength(0);
  });

  it('公共广场初始化后结果直接进入 public 圈子', async () => {
    await ensurePublicFriendFeed();
    expect(await applyA10ActivityResult(result({taskId: 'task-public-1'}))).toBe(true);
    const feed = await readFriendFeed();
    expect(feed.posts.find(p => p.id === 'a10:task-public-1')).toMatchObject({circleId: 'public', authorId: 'char-a10-ui'});
  });

  it('住院中的角色不会把已排程的后台动态写进公共内容', async () => {
    const hospitalized = {
      ...char('char-a10-ui'),
      medical: { conditions: [{ id: 'cond-1', diseaseId: 'flu', name: '流感', severity: 'moderate', startedAt: 1, source: 'random', hospitalized: true }] },
    };
    await DB.saveCharacter(hospitalized);
    expect(await applyA10ActivityResult(result({ taskId: 'task-admitted-1' }))).toBe(true);
    expect(await applyA10ActivityResult(result({ taskId: 'task-admitted-free', activityKind: 'free_roam', imageUrl: undefined }))).toBe(true);
    expect((await readFriendFeed()).posts.filter(post => post.id.includes('task-admitted-1'))).toHaveLength(0);
    expect((await DB.getXhsActivities('char-a10-ui')).filter(item => item.id.includes('task-admitted-free'))).toHaveLength(0);
  });
});
