import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { INSTALLED_APPS } from '../constants';
import { AppID } from '../types';
import { SELF_SAFE_AREA_APPS } from './safeAreaApps';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

describe('论坛 App 入口与界面', () => {
  it('独立入口在 AppID、INSTALLED_APPS、PhoneShell、appPreload 和 safeAreaApps 登记', () => {
    expect(AppID.Forum).toBe('forum');
    expect(INSTALLED_APPS.find(app => app.id === AppID.Forum)).toMatchObject({ name: '论坛', icon: 'Forum' });
    expect(SELF_SAFE_AREA_APPS.has(AppID.Forum)).toBe(true);
    const phoneShell = read('../components/PhoneShell.tsx');
    expect(phoneShell).toContain("const ForumApp = lazyApp(() => import('../apps/ForumApp'))");
    expect(phoneShell).toContain('[AppID.Forum]: ForumApp');
    expect(phoneShell).toContain('case AppID.Forum: return <ForumApp />');
    expect(read('../components/os/appPreload.ts')).toContain("[AppID.Forum]: () => import('../../apps/ForumApp')");
  });

  it('界面有板块筛选、帖子列表、发帖、回复，并显示角色名和时间', () => {
    const source = read('../apps/ForumApp.tsx');
    for (const required of [
      'forumPostsForBoard', 'createForumPost', 'createForumReply',
      'formatForumTime', 'post.authorName', 'post.createdAt', 'reply.authorName', 'reply.createdAt',
      'OverflowRow', 'aria-label="回复"', 'maxLength={FORUM_TITLE_LIMIT}',
      "paddingTop: 'var(--chrome-top)'",
    ]) {
      expect(source).toContain(required);
    }
    expect(source).toContain('boardId === board.id');
  });

  it('界面采用贴吧式结构：顶部搜索、吧头像横排、吧头信息、最新/热门和楼层', () => {
    const source = read('../apps/ForumApp.tsx');
    for (const required of [
      'aria-label="搜索帖子"', 'BoardCircle', '当前贴吧', 'currentBoardTitle',
      'aria-label={label}', '最新', '热门', 'bg-[#4e6ef2]', '楼主', '全部回复', '发第一贴',
    ]) {
      expect(source).toContain(required);
    }
  });
});
