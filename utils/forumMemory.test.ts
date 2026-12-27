import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DB } from './db';
import {
  createForumPost, createForumReply, emptyForumState, FORUM_DEFAULT_BOARD_ID, FORUM_STORAGE_KEY,
} from './forum';
import { ChatPrompts } from './chatPrompts';
import { loadCharacterContextMessages, loadCharacterContextRange } from './chatContextRange';
import { buildChatRequestPayload } from './chatRequestPayload';
import * as palace from './memoryPalace/pipeline';
import type { CharacterProfile, UserProfile } from '../types';

const user = { name: '小明' } as UserProfile;
const a = {
  id: 'forum-char-a', name: '小满', systemPrompt: '小满的私人设定', memories: [], mountedWorldbooks: [],
  contextRangePolicyVersion: 1, contextRangeMode: 'manual', contextLimit: 50,
} as unknown as CharacterProfile;
const b = { ...a, id: 'forum-char-b', name: '阿梨', systemPrompt: '阿梨的私人设定' };
const c = { ...a, id: 'forum-char-c', name: '小陈', systemPrompt: '小陈的私人设定' };

beforeEach(async () => {
  await DB.deleteDB();
  localStorage.clear();
  await DB.saveCharacter(a); await DB.saveCharacter(b); await DB.saveCharacter(c);
  await DB.saveUserProfile(user);
  await DB.saveAsset(FORUM_STORAGE_KEY, JSON.stringify(emptyForumState()));
});
afterEach(() => vi.restoreAllMocks());

const cards = async (id: string) => (await DB.getMessagesByCharId(id, true))
  .filter(message => message.type === 'friend_feed_card');
const cardText = async (id: string) => (await cards(id)).map(message => message.content).join('\n');

it('writes a user reply on a character’s forum post into that character’s own memory, not another character’s', async () => {
  const post = await createForumPost({
    boardId: FORUM_DEFAULT_BOARD_ID, title: '今天店里的事', text: '下午来了一位老客人。',
    authorId: a.id, authorName: a.name, authorKind: 'character',
  });
  expect(await cardText(a.id)).toContain('已发布的帖子');
  const reply = await createForumReply(post.id, {
    text: '那位客人后来怎么样了？', authorId: 'user', authorName: user.name, authorKind: 'user',
  });

  const aCards = await cards(a.id);
  expect(aCards).toHaveLength(2);
  expect(aCards.map(message => message.content).join('\n')).toContain(`小明：${reply.text}`);
  expect(await cardText(a.id)).toContain('自己的帖子收到回复');
  expect(await cardText(a.id)).toContain('今天店里的事');
  expect(await cards(b.id)).toEqual([]);
  expect(await cards(c.id)).toEqual([]);

  const history = await loadCharacterContextMessages(a);
  const { apiMessages } = ChatPrompts.buildMessageHistory(history, 50, a, user, []);
  expect(JSON.stringify(apiMessages)).toContain(reply.text);
  expect(JSON.stringify(apiMessages)).toContain('[论坛记录');
  expect(JSON.stringify(apiMessages)).toContain('小明：');
});

it('carries the forum reply into private context and recall input, and the uninvolved character stays empty', async () => {
  const post = await createForumPost({
    boardId: FORUM_DEFAULT_BOARD_ID, title: '周末散步', text: '沿着河边走了很久。',
    authorId: a.id, authorName: a.name, authorKind: 'character',
  });
  const reply = await createForumReply(post.id, {
    text: '下次带我一起。', authorId: 'user', authorName: user.name, authorKind: 'user',
  });
  await DB.saveCharacter({ ...a, memoryPalaceEnabled: true } as CharacterProfile);
  const current = (await DB.getCharacter(a.id))!;
  const recall = vi.spyOn(palace, 'injectMemoryPalace').mockImplementation(async char => {
    char.memoryPalaceInjection = '召回测试';
    return { stages: [] } as any;
  });
  const range = await loadCharacterContextRange(current);
  const chat = await buildChatRequestPayload({
    scene: 'chat.private', char: current, userProfile: user, groups: [], emojis: [], categories: [],
    historyMsgs: range.messages, contextLimit: Math.max(1, range.messages.length), contextHighWaterMark: range.hwm,
    recallEntryPoint: 'chat_app',
  });
  expect(JSON.stringify(chat.fullMessages)).toContain(reply.text);
  expect(JSON.stringify(chat.fullMessages)).toContain('[论坛记录');
  expect(recall.mock.calls.some(call => JSON.stringify(call[1]).includes(reply.text))).toBe(true);

  const other = (await DB.getCharacter(b.id))!;
  expect(await loadCharacterContextMessages(other)).toEqual([]);
});

it('writes both sides when one character replies to another character’s post, and only the actor on a user post', async () => {
  const post = await createForumPost({
    boardId: FORUM_DEFAULT_BOARD_ID, title: '做了新点心', text: '试了三次才成功。',
    authorId: a.id, authorName: a.name, authorKind: 'character',
  });
  await createForumReply(post.id, {
    text: '看起来很好吃。', authorId: b.id, authorName: b.name, authorKind: 'character',
  });
  expect(await cardText(a.id)).toContain('阿梨：看起来很好吃。');
  expect(await cardText(b.id)).toContain('已发布的回复');
  expect(await cardText(b.id)).toContain('小满的帖子');
  expect(await cards(c.id)).toEqual([]);

  const userPost = await createForumPost({
    boardId: FORUM_DEFAULT_BOARD_ID, title: '我的帖子', text: '随手记一下。',
    authorId: 'user', authorName: user.name, authorKind: 'user',
  });
  await createForumReply(userPost.id, {
    text: '看到了。', authorId: b.id, authorName: b.name, authorKind: 'character',
  });
  expect((await cards(b.id)).length).toBe(2);
  expect(await cards(c.id)).toEqual([]);
});

it('nested reply writes only the speaker, post author and addressed participant memories', async () => {
  const post = await createForumPost({boardId: FORUM_DEFAULT_BOARD_ID, title: '讨论', text: '三个人在聊',
    authorId: a.id, authorName: a.name, authorKind: 'character'});
  const parent = await createForumReply(post.id, {text: '我来看看', authorId: b.id, authorName: b.name, authorKind: 'character'});
  await createForumReply(post.id, {text: '回复阿梨', authorId: c.id, authorName: c.name, authorKind: 'character',
    parentReplyId: parent.id, targetParticipantId: b.id});
  expect(await cardText(a.id)).toContain('回复阿梨');
  expect(await cardText(b.id)).toContain('自己的回复收到回复');
  expect(await cardText(c.id)).toContain('阿梨：我来看看');
  expect((await cards(b.id)).length).toBe(2);
  expect((await cards(a.id)).length).toBe(3);
});

it('does not write memory for user-to-user replies or missing characters, and replaying a task does not duplicate it', async () => {
  const userPost = await createForumPost({
    boardId: FORUM_DEFAULT_BOARD_ID, title: '我的帖子', text: '随手记一下。',
    authorId: 'user', authorName: user.name, authorKind: 'user',
  });
  await createForumReply(userPost.id, {
    text: '补充一句。', authorId: 'user', authorName: user.name, authorKind: 'user',
  });
  expect(await cards(a.id)).toEqual([]);
  expect(await cards(b.id)).toEqual([]);

  const missingPost = await createForumPost({
    boardId: FORUM_DEFAULT_BOARD_ID, title: '不存在的角色', text: '只存在于测试里。',
    authorId: 'missing-character', authorName: '无名', authorKind: 'character',
  });
  await createForumReply(missingPost.id, {
    text: '路过。', authorId: 'user', authorName: user.name, authorKind: 'user',
  });
  expect(await cards(a.id)).toEqual([]);
  expect(await cards(b.id)).toEqual([]);

  const task = { id: 'forum-task-post', taskId: 'forum-task-1', boardId: FORUM_DEFAULT_BOARD_ID,
    title: '后台帖子', text: '角色自己发的帖子。', authorId: a.id, authorName: a.name, authorKind: 'character' as const };
  await createForumPost(task);
  await createForumPost({ ...task, title: '重复内容', text: '不应再写一遍。' });
  expect((await cards(a.id)).filter(message => message.content.includes('后台帖子'))).toHaveLength(1);
});
