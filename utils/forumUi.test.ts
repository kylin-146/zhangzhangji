// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB } from './db';
import {
  createForumPost, createForumReply, emptyForumState, formatForumTime, FORUM_DEFAULT_BOARD_ID, FORUM_STORAGE_KEY, readForumState,
} from './forum';

const ai = vi.hoisted(() => ({ generateAiText: vi.fn() }));
const os = vi.hoisted(() => ({
  closeApp: vi.fn(), addToast: vi.fn(),
  userProfile: { name: '小明', avatar: '', bio: '' },
  characters: [{ id: 'char-forum-ui', name: '小满', avatar: '', description: '' }],
}));
vi.mock('../context/OSContext', () => ({ useOS: () => os }));
vi.mock('../utils/aiTextGeneration', async () => {
  const actual = await vi.importActual<typeof import('../utils/aiTextGeneration')>('../utils/aiTextGeneration');
  return { ...actual, generateAiText: ai.generateAiText };
});

import ForumApp from '../apps/ForumApp';

let host: HTMLDivElement;
let root: Root;
const userPost = {
  id: 'forum-user-post-ui', boardId: FORUM_DEFAULT_BOARD_ID, title: '周末散步', text: '沿着河边走了很久。',
  authorId: 'user', authorName: '小明', authorKind: 'user' as const, createdAt: 1767225600000,
};
const characterPost = {
  id: 'forum-character-post-ui', boardId: 'chat', title: '角色动态', text: '今天店里来了位熟客。',
  authorId: 'char-forum-ui', authorName: '小满', authorKind: 'character' as const, createdAt: 1767225700000,
};

async function settle(check: () => void, timeout = 2000) {
  const started = Date.now();
  for (;;) {
    try { check(); return; } catch (error) {
      if (Date.now() - started > timeout) throw error;
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    }
  }
}

function button(label: string, contains = false) {
  const found = Array.from(host.querySelectorAll<HTMLButtonElement>('button'))
    .find(item => contains ? item.textContent?.includes(label) : item.textContent?.trim() === label);
  expect(found, `缺少按钮：${label}`).toBeTruthy();
  return found!;
}

function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function setSelect(element: HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  os.closeApp.mockClear();
  os.addToast.mockClear();
  ai.generateAiText.mockReset();
  await DB.saveAsset(FORUM_STORAGE_KEY, JSON.stringify(emptyForumState()));
  await createForumPost(userPost);
  await createForumPost(characterPost);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

describe('论坛界面', () => {
  it('读取帖子列表并显示角色名和时间，能按板块筛选、打开帖子并回复', async () => {
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => {
      expect(host.textContent).toContain('周末散步');
      expect(host.textContent).toContain('角色动态');
    });
    expect(host.textContent).toContain('小满');
    expect(host.textContent).toContain(formatForumTime(characterPost.createdAt));
    expect(host.textContent).toContain('角色');

    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="进入闲聊灌水吧"]')!.click(); });
    await settle(() => {
      expect(host.textContent).toContain('角色动态');
      expect(host.textContent).not.toContain('周末散步');
    });

    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="全部"]')!.click(); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { button('周末散步', true).click(); });
    await settle(() => expect(host.querySelector('textarea[aria-label="回复"]')).toBeTruthy());
    const reply = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="回复"]')!;
    await act(async () => {
      setValue(reply, '听起来不错');
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    let saved!: Awaited<ReturnType<typeof readForumState>>;
    await act(async () => { saved = await readForumState(); });
    const started = Date.now();
    while (!saved.posts.find(post => post.id === userPost.id)?.replies.some(item => item.text === '听起来不错') && Date.now() - started < 2000) {
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
        saved = await readForumState();
      });
    }
    expect(saved.posts.find(post => post.id === userPost.id)?.replies).toEqual([
      expect.objectContaining({ authorName: '小明', text: '听起来不错' }),
    ]);
    expect(os.addToast).not.toHaveBeenCalled();
  });

  it('在回复楼层后展示线程和指定对象，刷新读回仍保持楼层关系', async () => {
    const parent = await createForumReply(characterPost.id, {authorId:'char-forum-ui', authorName:'小满', authorKind:'character', text:'谁来讨论？'});
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('角色动态'));
    await act(async () => { button('角色动态', true).click(); });
    await settle(() => expect(host.querySelector(`[data-reply-id="${parent.id}"]`)).toBeTruthy());
    const floor = host.querySelector<HTMLElement>(`[data-reply-id="${parent.id}"]`)!;
    await act(async () => { floor.querySelector<HTMLButtonElement>('button[aria-label="回复 小满"]')!.click(); });
    expect(host.textContent).toContain('回复 @小满');
    await act(async () => {
      setValue(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="回复"]')!, '你想聊什么？');
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await settle(() => expect(host.querySelector('[data-parent-reply-id="' + parent.id + '"]')).toBeTruthy());
    const saved = await readForumState();
    expect(saved.posts.find(post => post.id === characterPost.id)?.replies).toEqual(expect.arrayContaining([
      expect.objectContaining({parentReplyId:parent.id,targetParticipantId:parent.authorId,text:'你想聊什么？'}),
    ]));
  });

  it('AI 生成以随机路人身份一次发布多条，并可按截图里的分类发到对应板块', async () => {
    ai.generateAiText.mockResolvedValue(JSON.stringify({
      posts: [
        { title: '路人帖子一', text: '今天路过，随便说两句。' },
        { title: '路人帖子二', text: '我也来水一贴，大家好。' },
        { title: '路人帖子三', text: '这个问题我也想问问大家。' },
        { title: '路人帖子四', text: '分享一个刚遇到的小事。' },
        { title: '路人帖子五', text: '我想说一句悄悄话，只说一遍。' },
      ],
    }));
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="AI 生成帖子"]')!.click(); });
    await settle(() => expect(host.querySelector('[role="dialog"][aria-label="AI 生成帖子"]')).toBeTruthy());
    const dialog = host.querySelector<HTMLElement>('[role="dialog"][aria-label="AI 生成帖子"]')!;
    for (const category of [
      '指定角色发帖', '自动刷新', '论坛记忆', '这次不带记忆',
      '生成新帖子', '续写旧帖子',
      '随机板块', '闲聊灌水', '日常分享', '问答互助', '同人创作', '悄悄话',
    ]) {
      expect(dialog.textContent).toContain(category);
    }
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('button[aria-label="AI 生成到闲聊灌水"]')!.click();
    });
    await settle(() => expect(host.textContent).toContain('路人帖子一'), 4000);
    expect(ai.generateAiText.mock.calls[0][2]).toContain('论坛里最近的帖子');
    expect(ai.generateAiText.mock.calls[0][2]).toContain('周末散步');
    const saved = await readForumState();
    const generated = saved.posts.filter(post => post.title.startsWith('路人帖子'));
    expect(generated.length).toBeGreaterThanOrEqual(2);
    expect(generated.length).toBeLessThanOrEqual(5);
    expect(generated.every(post => post.boardId === 'chat')).toBe(true);
    expect(generated.every(post => post.authorKind === 'stranger')).toBe(true);
    expect(generated.every(post => post.authorId.startsWith('stranger:'))).toBe(true);
    expect(generated.every(post => post.authorName !== '小明')).toBe(true);
    expect(new Set(generated.map(post => post.authorName)).size).toBe(generated.length);
    expect(os.addToast).toHaveBeenCalledWith(`已发布 ${generated.length} 条路人帖子`, 'success');
  });

  it('指定角色发帖会以角色身份写一条新帖，归类到所选板块', async () => {
    ai.generateAiText.mockResolvedValue(JSON.stringify({ title: '小满的新帖', text: '今天店里来了一个很特别的客人。' }));
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="AI 生成帖子"]')!.click(); });
    await settle(() => expect(host.querySelector('[role="dialog"][aria-label="AI 生成帖子"]')).toBeTruthy());
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="指定角色发帖"]')!.click(); });
    await settle(() => expect(host.querySelector('select[aria-label="选择发帖角色"]')).toBeTruthy());
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="选择发帖角色"]')!.value).toBe('char-forum-ui');
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="指定角色发帖到日常分享"]')!.click();
    });
    await settle(() => expect(host.textContent).toContain('小满的新帖'), 4000);
    const saved = await readForumState();
    expect(saved.posts.find(post => post.title === '小满的新帖')).toMatchObject({
      boardId: FORUM_DEFAULT_BOARD_ID, authorId: 'char-forum-ui', authorName: '小满', authorKind: 'character',
    });
    expect(os.addToast).toHaveBeenCalledWith('小满已在日常分享吧发帖', 'success');
  });

  it('续写旧帖子会把路人续写回复发进旧帖', async () => {
    ai.generateAiText.mockResolvedValue(JSON.stringify({ text: '我也来接过这个话头。' }));
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="AI 生成帖子"]')!.click(); });
    await settle(() => expect(host.querySelector('[role="dialog"][aria-label="AI 生成帖子"]')).toBeTruthy());
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="续写旧帖子到闲聊灌水"]')!.click();
    });
    await settle(() => expect(host.textContent).toContain('我也来接过这个话头。'), 4000);
    const saved = await readForumState();
    const source = saved.posts.find(post => post.id === characterPost.id)!;
    expect(source.replies).toEqual(expect.arrayContaining([
      expect.objectContaining({ text: '我也来接过这个话头。', authorKind: 'stranger' }),
    ]));
    expect(source.replies.find(reply => reply.text === '我也来接过这个话头。')?.authorName).not.toBe('小明');
    expect(os.addToast).toHaveBeenCalledWith(expect.stringContaining('已续写'), 'success');
  });

  it('可以切换论坛记忆、自动刷新和这次不带记忆', async () => {
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="AI 生成帖子"]')!.click(); });
    await settle(() => expect(host.querySelector('[role="dialog"][aria-label="AI 生成帖子"]')).toBeTruthy());

    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="这次不带记忆"]')!.click();
    });
    expect(host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="这次不带记忆"]')!.getAttribute('aria-checked')).toBe('true');

    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="打开论坛记忆设置"]')!.click(); });
    await settle(() => expect(host.querySelector('button[role="switch"][aria-label="启用论坛记忆"]')).toBeTruthy());
    await act(async () => { host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="启用论坛记忆"]')!.click(); });
    await settle(() => expect(host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="启用论坛记忆"]')!.getAttribute('aria-checked')).toBe('false'));
    let saved = await readForumState();
    expect(saved.settings?.memoryEnabled).toBe(false);

    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="返回 AI 生成菜单"]')!.click(); });
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="打开自动刷新设置"]')!.click(); });
    await settle(() => expect(host.querySelector('button[role="switch"][aria-label="自动刷新"]')).toBeTruthy());
    await act(async () => { host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="自动刷新"]')!.click(); });
    await settle(() => expect(host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="自动刷新"]')!.getAttribute('aria-checked')).toBe('true'));
    saved = await readForumState();
    expect(saved.settings?.autoRefresh).toBe(true);
    expect(saved.settings?.memoryEnabled).toBe(false);
  });

  it('这次不带记忆时下一次生成不读取旧帖记忆，生成后自动恢复', async () => {
    ai.generateAiText.mockResolvedValue(JSON.stringify({
      posts: [
        { title: '不带记忆帖一', text: '第一帖正文。' },
        { title: '不带记忆帖二', text: '第二帖正文。' },
        { title: '不带记忆帖三', text: '第三帖正文。' },
        { title: '不带记忆帖四', text: '第四帖正文。' },
        { title: '不带记忆帖五', text: '第五帖正文。' },
      ],
    }));
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="AI 生成帖子"]')!.click(); });
    await settle(() => expect(host.querySelector('[role="dialog"][aria-label="AI 生成帖子"]')).toBeTruthy());
    await act(async () => { host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="这次不带记忆"]')!.click(); });
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="AI 生成到闲聊灌水"]')!.click(); });
    await settle(() => expect(host.textContent).toContain('不带记忆帖一'), 4000);
    expect(ai.generateAiText.mock.calls[0][2]).not.toContain('论坛里最近的帖子');
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="AI 生成帖子"]')!.click(); });
    await settle(() => expect(host.querySelector('button[aria-label="AI 生成帖子"]')).toBeTruthy());
    expect(host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="这次不带记忆"]')!.getAttribute('aria-checked')).toBe('false');
  });

  it('贴吧顶部可以搜索帖子并切换热门排序', async () => {
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    const search = host.querySelector<HTMLInputElement>('input[aria-label="搜索帖子"]')!;
    await act(async () => { setValue(search, '小满'); });
    await settle(() => {
      expect(host.textContent).toContain('角色动态');
      expect(host.textContent).not.toContain('周末散步');
    });
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="清空搜索"]')!.click(); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="热门"]')!.click(); });
    expect(host.querySelector<HTMLButtonElement>('button[aria-label="热门"]')!.getAttribute('aria-current')).toBe('page');
  });

  it('发帖表单能把用户帖子写入新板块', async () => {
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { button('发帖').click(); });
    await settle(() => expect(host.textContent).toContain('板块'));
    await act(async () => {
      setValue(host.querySelector<HTMLInputElement>('form input')!, '傍晚的天空');
      setValue(host.querySelector<HTMLTextAreaElement>('form textarea')!, '云被染成了橘色。');
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await settle(() => expect(host.textContent).toContain('傍晚的天空'));
    let saved!: Awaited<ReturnType<typeof readForumState>>;
    await act(async () => { saved = await readForumState(); });
    expect(saved.posts.find(post => post.title === '傍晚的天空')).toMatchObject({
      boardId: FORUM_DEFAULT_BOARD_ID, authorId: 'user', authorName: '小明', authorKind: 'user',
      text: '云被染成了橘色。',
    });
    expect(os.addToast).toHaveBeenCalledWith('已发布', 'success');
  });

  it('可以创建新贴吧，并把角色设为吧主', async () => {
    await act(async () => { root.render(React.createElement(ForumApp)); });
    await settle(() => expect(host.textContent).toContain('周末散步'));
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="创建贴吧"]')!.click(); });
    await settle(() => expect(host.querySelector('[role="dialog"][aria-label="创建贴吧"]')).toBeTruthy());
    const dialog = host.querySelector<HTMLElement>('[role="dialog"][aria-label="创建贴吧"]')!;
    await act(async () => {
      setValue(dialog.querySelector<HTMLInputElement>('input')!, '摄影');
      const ownerSelect = dialog.querySelectorAll<HTMLSelectElement>('select')[0]!;
      setSelect(ownerSelect, 'character');
    });
    await settle(() => expect(host.querySelector('select[aria-label="选择吧主角色"]')).toBeTruthy());
    await act(async () => {
      dialog.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await settle(() => expect(host.textContent).toContain('摄影吧'));
    let saved!: Awaited<ReturnType<typeof readForumState>>;
    await act(async () => { saved = await readForumState(); });
    expect(saved.boards.find(board => board.name === '摄影')?.owner).toEqual({ kind: 'character', id: 'char-forum-ui', name: '小满' });
    expect(os.addToast).toHaveBeenCalledWith('已创建摄影吧，吧主：小满', 'success');
  });
});
