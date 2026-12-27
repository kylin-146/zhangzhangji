import type { CharacterProfile } from '../types';
import { DB, openDB } from './db';
import { createLocalId } from './localId.js';
import { addFriendFeedNote, announceFriendFeedHistory } from './friendFeedNotes';
import { addFriendSocialInteractionMemories } from './friendFeedSocial';
import { friendFeedExcerpt } from './friendFeedMaterial';

/** 论坛数据存在当前用户空间主库的 assets 行里：随用户空间隔离，也随备份整行迁移。 */
export const FORUM_STORAGE_KEY = 'forum_v1';
export const FORUM_CHANGED = 'forum-changed';
export const FORUM_ALL_BOARDS = 'all';
export const FORUM_DEFAULT_BOARD_ID = 'daily';
export const FORUM_USER_AUTHOR_ID = 'user';
export const FORUM_TITLE_LIMIT = 80;
export const FORUM_BOARD_NAME_LIMIT = 20;
export const FORUM_BOARD_DESCRIPTION_LIMIT = 80;
export const FORUM_POST_TEXT_LIMIT = 4000;
export const FORUM_REPLY_TEXT_LIMIT = 2000;
export const FORUM_AUTHOR_NAME_LIMIT = 80;

export type ForumAuthorKind = 'user' | 'character' | 'stranger';
export type ForumBoardOwnerKind = 'user' | 'character' | 'stranger';

export interface ForumBoardOwner {
  kind: ForumBoardOwnerKind;
  /** 自己是 user、角色是 characterId；随机路人不需要 id。 */
  id?: string;
  name: string;
}

export interface ForumBoard {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  /** 新贴吧的吧主；内置贴吧和旧数据可以没有。 */
  owner?: ForumBoardOwner;
}

export interface ForumReply {
  id: string;
  authorId: string;
  authorName: string;
  authorKind: ForumAuthorKind;
  text: string;
  createdAt: number;
  /** 回复同帖已有回复；旧平铺回复缺省即顶层。 */
  parentReplyId?: string;
  /** 指定接话对象，必须是帖主或该帖已参与的人。 */
  targetParticipantId?: string;
}

export interface ForumPost {
  id: string;
  boardId: string;
  authorId: string;
  authorName: string;
  authorKind: ForumAuthorKind;
  title: string;
  text: string;
  createdAt: number;
  replies: ForumReply[];
  /** 后台活动任务编号；同一个任务重复送达时据此保持幂等。 */
  taskId?: string;
}

export interface ForumSettings {
  /** AI 生成或续写帖子时，是否读取最近的论坛帖子作为记忆。 */
  memoryEnabled: boolean;
  /** 论坛打开期间，是否定时自动生成一批新的路人帖。 */
  autoRefresh: boolean;
}

export interface ForumState {
  version: 1;
  boards: ForumBoard[];
  posts: ForumPost[];
  settings?: ForumSettings;
}

export const FORUM_AUTO_REFRESH_INTERVAL_MS = 30 * 60 * 1000;

export const DEFAULT_FORUM_SETTINGS: ForumSettings = {
  memoryEnabled: true,
  autoRefresh: false,
};

export const FORUM_BOARDS: readonly ForumBoard[] = [
  { id: 'chat', name: '闲聊灌水', description: '想到什么说什么，随便水水', createdAt: 0 },
  { id: FORUM_DEFAULT_BOARD_ID, name: '日常分享', description: '分享今天遇到的小事和心情', createdAt: 0 },
  { id: 'ask', name: '问答互助', description: '有问题一起想办法，互相帮忙', createdAt: 0 },
  { id: 'fanworks', name: '同人创作', description: '同人文、短篇、连载和脑洞都可以发', createdAt: 0 },
  { id: 'whisper', name: '悄悄话', description: '说点只想偷偷告诉别人的心事', createdAt: 0 },
];

export const emptyForumState = (): ForumState => ({
  version: 1,
  boards: FORUM_BOARDS.map(board => ({ ...board })),
  posts: [],
  settings: { ...DEFAULT_FORUM_SETTINGS },
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isTime = (value: unknown, min = 1): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min;
const isBoardOwner = (value: unknown): value is ForumBoardOwner =>
  isObject(value)
  && (value.kind === 'user' || value.kind === 'character' || value.kind === 'stranger')
  && isText(value.name, FORUM_AUTHOR_NAME_LIMIT)
  && (value.id === undefined || isText(value.id, 160));

function readBoardOwner(value: unknown): ForumBoardOwner | undefined {
  if (value === undefined) return undefined;
  if (!isBoardOwner(value)) throw new Error('论坛板块数据无法读取，请保留备份后重试');
  return { kind: value.kind, name: value.name, ...(value.id ? { id: value.id } : {}) };
}

const FORUM_STRANGER_NAMES = [
  '路过的小透明', '贴吧巡逻员', '打酱油的猫', '路过的风', '热心的网友',
  '今天也在摸鱼', '半夜刷帖的人', '不爱起名', '刚来的新朋友', '吃瓜群众',
  '柠檬气泡水', '小熊软糖', '雨夜读书人', '晚睡冠军', '阿橘不吃鱼',
  '是栗子呀', '风吹麦浪', '只想安静吃瓜', '南巷旧人', '摸鱼选手',
  '清醒的猫', '树洞收纳员', '一杯冰美式', '凌晨三点', '路过的云',
  '今天也要早睡', '认真回帖的人', '小声说一句', '隔壁桌同学', '匿名小马甲',
];

/** 给新贴吧随机安排一位路人吧主 / 发帖路人；不写入角色或玩家资料。 */
export function randomForumStrangerName(): string {
  return FORUM_STRANGER_NAMES[Math.floor(Math.random() * FORUM_STRANGER_NAMES.length)] || '路过的小透明';
}

/** 一次取多个互不重复的路人昵称，排除玩家和角色名，避免把路人帖误认成本人或角色。 */
export function randomForumStrangerNames(count: number, exclude: readonly string[] = []): string[] {
  const blocked = new Set(exclude.map(name => name.trim()).filter(Boolean));
  const pool = FORUM_STRANGER_NAMES.filter(name => !blocked.has(name));
  const shuffled = [...pool];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  const countToPick = Math.max(0, Math.floor(count));
  return Array.from({ length: countToPick }, (_, index) => shuffled[index % shuffled.length] || randomForumStrangerName());
}

function readBoards(value: unknown): ForumBoard[] {
  if (!Array.isArray(value) || value.length > 256 || !value.every((board): board is ForumBoard =>
    isObject(board)
    && isText(board.id, 160)
    && isText(board.name, FORUM_BOARD_NAME_LIMIT)
    && typeof board.description === 'string' && board.description.length <= FORUM_BOARD_DESCRIPTION_LIMIT
    && isTime(board.createdAt, 0)
    && (board.owner === undefined || isBoardOwner(board.owner)))) {
    throw new Error('论坛板块数据无法读取，请保留备份后重试');
  }
  const normalized = value.map(board => {
    const owner = readBoardOwner(board.owner);
    return owner ? { ...board, owner } : { ...board };
  });
  const saved = new Map(normalized.map(board => [board.id, board]));
  const defaults = FORUM_BOARDS.map(board => {
    const existing = saved.get(board.id);
    // 内置分类的名称和简介由版本升级决定，旧存档里的旧名字需要跟着更新。
    return existing ? { ...board, ...existing, name: board.name, description: board.description } : { ...board };
  });
  const builtInIds = new Set(FORUM_BOARDS.map(board => board.id));
  // 旧版内置的「分享」并入「日常分享」：保留里面的帖子，但不再是单独的分类。
  const legacyBuiltInIds = new Set(['share']);
  return [...defaults, ...normalized.filter(board => !builtInIds.has(board.id) && !legacyBuiltInIds.has(board.id))];
}

function readReplies(value: unknown): ForumReply[] {
  if (!Array.isArray(value) || !value.every((reply): reply is ForumReply =>
    isObject(reply)
    && isText(reply.id, 200)
    && isText(reply.authorId, 160)
    && isText(reply.authorName, FORUM_AUTHOR_NAME_LIMIT)
    && (reply.authorKind === 'user' || reply.authorKind === 'character' || reply.authorKind === 'stranger')
    && isText(reply.text, FORUM_REPLY_TEXT_LIMIT)
    && isTime(reply.createdAt)
    && (reply.parentReplyId === undefined || isText(reply.parentReplyId, 200))
    && (reply.targetParticipantId === undefined || isText(reply.targetParticipantId, 160)))) {
    throw new Error('论坛回复数据无法读取，请保留备份后重试');
  }
  const ids = new Set(value.map(reply => reply.id));
  if (ids.size !== value.length || value.some(reply => reply.parentReplyId === reply.id ||
    (reply.parentReplyId && !ids.has(reply.parentReplyId)))) {
    throw new Error('论坛回复数据无法读取，请保留备份后重试');
  }
  return value;
}

function readSettings(value: unknown): ForumSettings {
  if (value === undefined) return { ...DEFAULT_FORUM_SETTINGS };
  if (!isObject(value) || typeof value.memoryEnabled !== 'boolean' || typeof value.autoRefresh !== 'boolean') {
    throw new Error('论坛设置数据无法读取，请保留备份后重试');
  }
  return { memoryEnabled: value.memoryEnabled, autoRefresh: value.autoRefresh };
}

function readPosts(value: unknown): ForumPost[] {
  if (!Array.isArray(value) || !value.every((post): post is ForumPost =>
    isObject(post)
    && isText(post.id, 240)
    && isText(post.boardId, 160)
    && isText(post.authorId, 160)
    && isText(post.authorName, FORUM_AUTHOR_NAME_LIMIT)
    && (post.authorKind === 'user' || post.authorKind === 'character' || post.authorKind === 'stranger')
    && isText(post.title, FORUM_TITLE_LIMIT)
    && isText(post.text, FORUM_POST_TEXT_LIMIT)
    && isTime(post.createdAt)
    && (post.taskId === undefined || isText(post.taskId, 200))
    && Array.isArray(post.replies))) {
    throw new Error('论坛帖子数据无法读取，请保留备份后重试');
  }
  return value.map(post => ({ ...post, replies: readReplies(post.replies) }));
}

/** Missing/old local rows open with the built-in boards; corrupted rows throw instead of being overwritten. */
export function parseForumState(raw: string | null): ForumState {
  if (!raw) return emptyForumState();
  let data: unknown;
  try { data = JSON.parse(raw); }
  catch { throw new Error('论坛数据无法读取，请保留备份后重试'); }
  if (!isObject(data) || data.version !== 1 || !Array.isArray(data.boards)) {
    throw new Error('论坛数据无法读取，请保留备份后重试');
  }
  const boards = readBoards(data.boards);
  const boardIds = new Set(boards.map(board => board.id));
  const posts = readPosts(data.posts).map(post => boardIds.has(post.boardId)
    ? post : { ...post, boardId: FORUM_DEFAULT_BOARD_ID });
  return { version: 1, boards, posts, settings: readSettings(data.settings) };
}

export async function readForumState(): Promise<ForumState> {
  return parseForumState(await DB.getAsset(FORUM_STORAGE_KEY));
}

interface ForumMemoryContext {
  tx: IDBTransaction;
  characters: CharacterProfile[];
}

const forumPostExcerpt = (post: Pick<ForumPost, 'title' | 'text'>) =>
  friendFeedExcerpt(`${post.title}\n${post.text}`);

/** A character's own forum post is its experience; old/duplicate tasks must not write it twice. */
function rememberForumPost(tx: IDBTransaction, post: ForumPost, characters: Pick<CharacterProfile, 'id'>[]): string[] {
  if (post.authorKind !== 'character' || !characters.some(character => character.id === post.authorId)) return [];
  addFriendFeedNote(tx, post.authorId, {
    platform: 'forum', kind: 'post', postId: post.id, commentId: post.id,
    postAuthor: post.authorName, postExcerpt: forumPostExcerpt(post), comment: '',
  });
  return [post.authorId];
}

function rememberForumReply(
  tx: IDBTransaction, post: ForumPost, reply: ForumReply, characters: Pick<CharacterProfile, 'id'>[],
): string[] {
  const target = reply.targetParticipantId === post.authorId ? post :
    post.replies.find(item => item.authorId === reply.targetParticipantId && item.id !== reply.id);
  const parent = post.replies.find(item => item.id === reply.parentReplyId);
  const addressed = parent?.authorId === reply.targetParticipantId ? parent : target;
  return addFriendSocialInteractionMemories(tx, {
    platform: 'forum', eventId: reply.id, kind: 'comment',
    actorId: reply.authorId, actorName: reply.authorName,
    postId: post.id, postAuthorId: post.authorId, postAuthor: post.authorName,
    postExcerpt: forumPostExcerpt(post), text: reply.text,
    ...(addressed ? { replyTo: { authorId: addressed.authorId, authorName: addressed.authorName,
      text: addressed.text } } : {}),
  }, characters);
}

/** Reads and rewrites one row in a single transaction; rejections propagate so callers never ack a failed write. */
export async function mutateForumState(
  update: (state: ForumState) => void,
  after?: (state: ForumState, memory: ForumMemoryContext) => void,
): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['assets', 'messages', 'characters'], 'readwrite');
    const store = tx.objectStore('assets');
    const request = store.get(FORUM_STORAGE_KEY);
    const charactersRequest = tx.objectStore('characters').getAll();
    let pending = 2, failure: unknown;
    const ready = () => {
      if (--pending) return;
      try {
        const state = parseForumState(request.result?.data ?? null);
        update(state);
        after?.(state, { tx, characters: charactersRequest.result as CharacterProfile[] });
        store.put({ id: FORUM_STORAGE_KEY, data: JSON.stringify(state) });
      } catch (error) { failure = error; tx.abort(); }
    };
    request.onsuccess = ready;
    charactersRequest.onsuccess = ready;
    request.onerror = () => { failure = request.error; tx.abort(); };
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(failure || tx.error || new Error('论坛保存失败，请重试'));
  });
  announceForumChanged();
}

export function announceForumChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(FORUM_CHANGED));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(FORUM_CHANGED);
    channel.postMessage('changed');
    channel.close();
  }
}

export function subscribeForum(refresh: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(FORUM_CHANGED, refresh);
  window.addEventListener('focus', refresh);
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(FORUM_CHANGED) : null;
  if (channel) channel.onmessage = refresh;
  return () => {
    window.removeEventListener(FORUM_CHANGED, refresh);
    window.removeEventListener('focus', refresh);
    channel?.close();
  };
}

export function forumPostsForBoard(state: ForumState, boardId: string | null | undefined): ForumPost[] {
  const posts = !boardId || boardId === FORUM_ALL_BOARDS
    ? state.posts : state.posts.filter(post => post.boardId === boardId);
  return [...posts].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

export function forumBoardName(state: ForumState, boardId: string): string {
  return state.boards.find(board => board.id === boardId)?.name ?? '';
}

/** UI 显示用：角色后台帖的 createdAt 是服务器结果时间，不随打开 App 的时间改变。 */
export function formatForumTime(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleString('zh-CN', {
    ...(sameYear ? {} : { year: 'numeric' as const }),
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export interface ForumPostInput {
  id?: string;
  taskId?: string;
  boardId: string;
  title: string;
  text: string;
  authorId: string;
  authorName: string;
  authorKind?: ForumAuthorKind;
  createdAt?: number;
}

const authorKindOf = (value: ForumAuthorKind | undefined, authorId: string): ForumAuthorKind =>
  value === 'user' ? 'user' : value === 'character' ? 'character' : value === 'stranger' ? 'stranger' : authorId === FORUM_USER_AUTHOR_ID ? 'user' : 'character';

function normalizePost(input: ForumPostInput): ForumPost {
  const boardId = typeof input?.boardId === 'string' ? input.boardId.trim() : '';
  const title = typeof input?.title === 'string' ? input.title.trim().slice(0, FORUM_TITLE_LIMIT) : '';
  const text = typeof input?.text === 'string' ? input.text.trim().slice(0, FORUM_POST_TEXT_LIMIT) : '';
  const authorId = typeof input?.authorId === 'string' ? input.authorId.trim() : '';
  const authorName = typeof input?.authorName === 'string' ? input.authorName.trim().slice(0, FORUM_AUTHOR_NAME_LIMIT) : '';
  const createdAt = input?.createdAt === undefined ? Date.now() : input.createdAt;
  const taskId = typeof input?.taskId === 'string' && input.taskId.trim() ? input.taskId.trim() : undefined;
  if (!boardId || boardId.length > 160) throw new Error('请选择板块');
  if (!title) throw new Error('请填写帖子标题');
  if (!text) throw new Error('请填写帖子正文');
  if (!authorId || authorId.length > 160 || !authorName) throw new Error('缺少发帖人');
  if (!Number.isFinite(createdAt) || createdAt <= 0) throw new Error('帖子时间不正确');
  if (taskId !== undefined && taskId.length > 200) throw new Error('帖子任务编号不正确');
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : createLocalId();
  if (id.length > 240) throw new Error('帖子编号过长');
  return {
    id,
    boardId, authorId, authorName, authorKind: authorKindOf(input.authorKind, authorId),
    title, text, createdAt, replies: [], ...(taskId ? { taskId } : {}),
  };
}

/** Idempotent by id/taskId inside the write transaction, so replaying a result cannot duplicate a thread. */
export async function createForumPost(input: ForumPostInput): Promise<ForumPost> {
  const post = normalizePost(input);
  let saved = post;
  let created = false;
  const changed: string[] = [];
  await mutateForumState(state => {
    const existing = state.posts.find(item => item.id === post.id
      || (post.taskId !== undefined && item.taskId === post.taskId));
    if (existing) { saved = existing; return; }
    if (!state.boards.some(board => board.id === post.boardId)) throw new Error('板块不存在');
    state.posts.push(post);
    created = true;
  }, (state, memory) => {
    if (!created) return;
    const stored = state.posts.find(item => item.id === post.id);
    if (stored) changed.push(...rememberForumPost(memory.tx, stored, memory.characters));
  });
  announceFriendFeedHistory(changed);
  return saved;
}

export interface ForumReplyInput {
  text: string;
  parentReplyId?: string;
  targetParticipantId?: string;
  authorId?: string;
  authorName: string;
  authorKind?: ForumAuthorKind;
  createdAt?: number;
}

export async function createForumReply(postId: string, input: ForumReplyInput): Promise<ForumReply> {
  const normalizedPostId = typeof postId === 'string' ? postId.trim() : '';
  const text = typeof input?.text === 'string' ? input.text.trim().slice(0, FORUM_REPLY_TEXT_LIMIT) : '';
  const authorId = typeof input?.authorId === 'string' && input.authorId.trim()
    ? input.authorId.trim() : FORUM_USER_AUTHOR_ID;
  const authorName = typeof input?.authorName === 'string' ? input.authorName.trim().slice(0, FORUM_AUTHOR_NAME_LIMIT) : '';
  const createdAt = input?.createdAt === undefined ? Date.now() : input.createdAt;
  if (!normalizedPostId) throw new Error('帖子不存在');
  if (!text) throw new Error('请填写回复内容');
  if (!authorName) throw new Error('缺少回复人');
  if (!Number.isFinite(createdAt) || createdAt <= 0) throw new Error('回复时间不正确');
  const parentReplyId = input?.parentReplyId;
  const targetParticipantId = input?.targetParticipantId;
  if (parentReplyId !== undefined && (!isText(parentReplyId, 200))) throw new Error('指定的回复不存在');
  if (targetParticipantId !== undefined && (!isText(targetParticipantId, 160))) throw new Error('指定的参与者不存在');
  const reply: ForumReply = {
    id: createLocalId(), authorId, authorName, authorKind: authorKindOf(input.authorKind, authorId), text, createdAt,
    ...(parentReplyId ? { parentReplyId } : {}),
    ...(targetParticipantId ? { targetParticipantId } : {}),
  };
  let repliedPost: ForumPost | undefined;
  const changed: string[] = [];
  await mutateForumState(state => {
    const post = state.posts.find(item => item.id === normalizedPostId);
    if (!post) throw new Error('帖子不存在或已被删除');
    const parent = parentReplyId ? post.replies.find(item => item.id === parentReplyId) : undefined;
    if (parentReplyId && !parent) throw new Error('指定的回复不存在');
    if (targetParticipantId && targetParticipantId !== post.authorId &&
      !post.replies.some(item => item.authorId === targetParticipantId)) throw new Error('指定的参与者不存在');
    if (parent && targetParticipantId && parent.authorId !== targetParticipantId) throw new Error('回复对象与楼层不一致');
    if (parent && !targetParticipantId) reply.targetParticipantId = parent.authorId;
    post.replies.push(reply);
    repliedPost = post;
  }, (state, memory) => {
    if (!repliedPost) return;
    const current = state.posts.find(item => item.id === repliedPost!.id) ?? repliedPost;
    changed.push(...rememberForumReply(memory.tx, current, reply, memory.characters));
  });
  announceFriendFeedHistory(changed);
  return reply;
}

export interface ForumBoardInput {
  id?: string;
  name: string;
  description?: string;
  owner?: ForumBoardOwner;
}

export async function updateForumSettings(patch: Partial<ForumSettings>): Promise<ForumSettings> {
  let next: ForumSettings = { ...DEFAULT_FORUM_SETTINGS };
  await mutateForumState(state => {
    const current = state.settings ?? DEFAULT_FORUM_SETTINGS;
    next = {
      memoryEnabled: typeof patch.memoryEnabled === 'boolean' ? patch.memoryEnabled : current.memoryEnabled,
      autoRefresh: typeof patch.autoRefresh === 'boolean' ? patch.autoRefresh : current.autoRefresh,
    };
    state.settings = next;
  });
  return next;
}

export async function createForumBoard(input: ForumBoardInput): Promise<ForumBoard> {
  const name = typeof input?.name === 'string' ? input.name.trim().slice(0, FORUM_BOARD_NAME_LIMIT) : '';
  const description = typeof input?.description === 'string'
    ? input.description.trim().slice(0, FORUM_BOARD_DESCRIPTION_LIMIT) : '';
  if (!name) throw new Error('请填写板块名称');
  let owner: ForumBoardOwner | undefined;
  if (input?.owner) {
    if (!isBoardOwner(input.owner)) throw new Error('请选择吧主');
    owner = {
      kind: input.owner.kind,
      name: input.owner.name.trim().slice(0, FORUM_AUTHOR_NAME_LIMIT),
      ...(input.owner.id ? { id: input.owner.id.trim().slice(0, 160) } : {}),
    };
  }
  const board: ForumBoard = {
    id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : createLocalId(),
    name, description, createdAt: Date.now(),
    ...(owner ? { owner } : {}),
  };
  await mutateForumState(state => {
    if (state.boards.some(item => item.id === board.id || item.name === board.name)) {
      throw new Error('板块已存在');
    }
    state.boards.push(board);
  });
  return board;
}
