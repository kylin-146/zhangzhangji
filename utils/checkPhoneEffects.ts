import type {
    CharacterProfile,
    DiaryEntry,
    PhoneEvidence,
    SocialComment,
    SocialPost,
    Task,
    XhsActivityRecord,
    XhsOwnedPost,
} from '../types';
import { DB } from './db';
import { getLocalDateKey } from './localDate';
import { announceSparkPostsRefresh } from './sparkRefresh';
import { ensurePublicFriendFeed, mutateFriendFeed, PUBLIC_FRIEND_FEED, readFriendFeed } from './friendFeed';

/** 查手机能真正写入的 App。只支持这些 App，未知 App 不落库。 */
export type CheckPhoneApp = 'chat' | 'moments' | 'xhs' | 'diary' | 'task' | 'spark';
export type CheckPhoneWriteAction = 'send_message' | 'create_post' | 'comment' | 'like' | 'write_diary' | 'add_task';
export type CheckPhoneSource = 'pickup' | 'letCheck';

export type CheckPhoneActionInput = {
    id: string;
    sessionId: string;
    source: CheckPhoneSource;
    app: CheckPhoneApp;
    action: CheckPhoneWriteAction;
    actorCharId: string;
    /** 捡手机时这部手机属于角色。让 TA 查我时属于玩家，不传。 */
    ownerCharId?: string;
    targetId?: string;
    targetName?: string;
    title?: string;
    content?: string;
    thought?: string;
    createdAt?: number;
};

export type CheckPhoneActionResult = {
    ok: boolean;
    actionId: string;
    message: string;
    deduped?: boolean;
    targetId?: string;
};

const completedActionIds = new Set<string>();

const safePart = (value: string) => String(value || 'action').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 72);
const trimText = (value: unknown) => String(value ?? '').trim();
const actorName = (actor: Pick<CharacterProfile, 'name'>) => actor.name?.trim() || '角色';

const phoneRecordType = (app: CheckPhoneApp): PhoneEvidence['type'] => {
    if (app === 'chat') return 'chat';
    if (app === 'diary' || app === 'task') return 'note';
    return 'social';
};

const recordSourceApp = (app: CheckPhoneApp): NonNullable<PhoneEvidence['sourceApp']> =>
    app === 'chat' || app === 'diary' || app === 'task' ? app : app;

/**
 * 把捡手机 AI 生成的一个瞬间转换成结构化动作。
 * 只有 write=true 才真正写库；纯浏览/心里话永远只读。
 */
export function pickupEventToAction(
    event: {
        kind?: string;
        app?: string;
        title?: string;
        content?: string;
        thought?: string;
        withName?: string;
        write?: boolean;
    },
    targetCharId: string,
    sessionId: string,
    index: number,
): CheckPhoneActionInput | null {
    if (!event.write) return null;
    const kind = String(event.kind || '').toLowerCase();
    const app = String(event.app || '').trim();
    const content = trimText(event.content || event.title);
    const title = trimText(event.title);
    if (!content) return null;
    const id = `${safePart(sessionId)}-${index}`;
    const base = {
        id,
        sessionId,
        source: 'pickup' as const,
        actorCharId: targetCharId,
        ownerCharId: targetCharId,
        title,
        content,
        thought: trimText(event.thought),
    };
    if (kind === 'chat' || kind === 'message') {
        return { ...base, app: 'chat', action: 'send_message', targetName: trimText(event.withName || title) };
    }
    if (kind === 'social' || kind === 'moment' || kind === 'moments' || kind === 'post' || kind === 'xhs') {
        const isXhs = /小红书|red|rednote|xhs/i.test(app);
        return { ...base, app: isXhs ? 'xhs' : 'moments', action: 'create_post' };
    }
    if (kind === 'diary' || kind === 'journal') return { ...base, app: 'diary', action: 'write_diary' };
    if (kind === 'note' || kind === 'memo' || kind === 'task') return { ...base, app: 'task', action: 'add_task' };
    return null;
}

async function appendPickupPhoneRecord(input: CheckPhoneActionInput, actor: CharacterProfile, sourceId?: string): Promise<void> {
    if (!input.ownerCharId) return;
    if (input.app !== 'chat' && input.app !== 'moments' && input.app !== 'xhs') return;
    const record: PhoneEvidence = {
        id: `${safePart(input.id)}-phone`,
        type: phoneRecordType(input.app),
        title: input.app === 'chat'
            ? (input.targetName || input.title || '微聊')
            : (input.title || (input.app === 'xhs' ? '发了一条小红书' : '发了一条朋友圈')),
        detail: input.content || input.title || '',
        timestamp: input.createdAt || Date.now(),
        source: 'pickup',
        sourceApp: recordSourceApp(input.app),
        sourceId,
    };
    // 捡手机是偷看角色自己的手机，不把这份记录再作为 phone_card 发到玩家私聊。
    await DB.savePhoneGeneration(input.ownerCharId, { records: [record] }, input.app === 'xhs' ? '小红书' : input.app === 'moments' ? '朋友圈' : '微聊', { syncToChat: false });
    void actor;
}

function buildXhsPostId(characterId: string, noteId: string): string {
    return `${characterId}:${noteId}`;
}

async function writeXhsPost(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const now = input.createdAt || Date.now();
    const noteId = `cp_${safePart(input.id)}`;
    const title = trimText(input.title) || trimText(input.content).slice(0, 22) || '一条新笔记';
    const body = trimText(input.content) || title;
    const post: XhsOwnedPost = {
        id: buildXhsPostId(actor.id, noteId),
        characterId: actor.id,
        noteId,
        title,
        body,
        tags: [],
        publishedAt: now,
        updatedAt: now,
        likes: 0,
        collects: 0,
        commentCount: 0,
        shareCount: 0,
    };
    await DB.saveXhsOwnedPost(post);
    const activity: XhsActivityRecord = {
        id: `${safePart(input.id)}-xhs-activity`,
        characterId: actor.id,
        timestamp: now,
        actionType: 'post',
        content: { noteId, title, body, tags: [] },
        thinking: input.thought || '把这一刻发到自己的小红书。',
        result: 'success',
        resultMessage: '已发布到小红书',
    };
    await DB.saveXhsActivity(activity);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('a10-activity-changed'));
    return noteId;
}

async function writeFriendFeedPost(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const now = input.createdAt || Date.now();
    const postId = `cp-moment-${safePart(input.id)}`;
    const content = trimText(input.content) || trimText(input.title);
    await ensurePublicFriendFeed();
    await mutateFriendFeed((state, characters) => {
        if (state.posts.some(post => post.id === postId)) return;
        const circle = state.circles.find(item => item.id === PUBLIC_FRIEND_FEED) || state.circles[0];
        if (!circle) throw new Error('朋友圈还没有初始化');
        state.posts.push({
            id: postId,
            circleId: circle.id,
            audienceIds: circle.memberIds.filter(id => characters.some(character => character.id === id)),
            authorId: actor.id,
            authorName: actorName(actor),
            text: content,
            createdAt: now,
            comments: [],
        });
    });
    return postId;
}

async function writeFriendFeedComment(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const postId = trimText(input.targetId);
    if (!postId) throw new Error('没有指定要评论的朋友圈动态');
    await ensurePublicFriendFeed();
    const feed = await readFriendFeed();
    const post = feed.posts.find(item => item.id === postId);
    if (!post) throw new Error('要评论的朋友圈动态已经不存在');
    const commentId = `cp-moment-comment-${safePart(input.id)}`;
    if (!post.comments.some(comment => comment.id === commentId)) {
        await mutateFriendFeed((state) => {
            const target = state.posts.find(item => item.id === postId);
            if (!target) throw new Error('要评论的朋友圈动态已经不存在');
            if (target.comments.some(comment => comment.id === commentId)) return;
            target.comments.push({
                id: commentId,
                authorId: actor.id,
                authorName: actorName(actor),
                text: trimText(input.content) || '……',
                createdAt: input.createdAt || Date.now(),
            });
        });
    }
    return postId;
}

async function writeSparkPost(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const now = input.createdAt || Date.now();
    const postId = `cp-social-${safePart(input.id)}`;
    const content = trimText(input.content) || trimText(input.title);
    const post: SocialPost = {
        id: postId,
        authorName: actorName(actor),
        authorAvatar: actor.avatar || '',
        title: trimText(input.title) || content.slice(0, 24),
        content,
        images: [],
        likes: 0,
        isCollected: false,
        isLiked: false,
        comments: [],
        timestamp: now,
        tags: [],
        authorType: 'character',
        authorCharId: actor.id,
    };
    await DB.saveSocialPost(post);
    announceSparkPostsRefresh();
    return postId;
}

async function writeSparkComment(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const postId = trimText(input.targetId);
    if (!postId) throw new Error('没有指定要评论的动态');
    const posts = await DB.getSocialPosts();
    const post = (posts || []).find(item => item.id === postId);
    if (!post) throw new Error('要评论的动态已经不存在');
    const comment: SocialComment = {
        id: `cp-comment-${safePart(input.id)}`,
        authorName: actorName(actor),
        authorAvatar: actor.avatar || '',
        content: trimText(input.content) || '……',
        likes: 0,
        isCharacter: true,
        authorType: 'character',
        authorCharId: actor.id,
    };
    if (post.comments?.some(item => item.id === comment.id)) return post.id;
    await DB.saveSocialPost({ ...post, comments: [...(post.comments || []), comment] });
    announceSparkPostsRefresh();
    return post.id;
}

async function likeSparkPost(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const postId = trimText(input.targetId);
    if (!postId) throw new Error('没有指定要互动的动态');
    const posts = await DB.getSocialPosts();
    const post = (posts || []).find(item => item.id === postId);
    if (!post) throw new Error('要互动的动态已经不存在');
    const liked = new Set(post.likedByCharIds || []);
    if (!liked.has(actor.id)) {
        liked.add(actor.id);
        await DB.saveSocialPost({ ...post, likes: (post.likes || 0) + 1, likedByCharIds: [...liked] });
        announceSparkPostsRefresh();
    }
    return post.id;
}

async function writeXhsInteraction(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const targetId = trimText(input.targetId);
    if (!targetId) throw new Error('没有指定要互动的小红书笔记');
    const all = await DB.getAllXhsOwnedPosts();
    const post = (all || []).find(item => item.id === targetId || item.noteId === targetId);
    if (!post) throw new Error('要互动的小红书笔记已经不存在');
    const now = input.createdAt || Date.now();
    if (input.action === 'like') {
        const liked = new Set(post.likedByCharIds || []);
        if (!liked.has(actor.id)) {
            liked.add(actor.id);
            await DB.saveXhsOwnedPost({ ...post, likes: (post.likes || 0) + 1, likedByCharIds: [...liked] });
            if (typeof window !== 'undefined') window.dispatchEvent(new Event('a10-activity-changed'));
        }
        return post.noteId;
    }
    const commented = new Set(post.commentedByCharIds || []);
    if (!commented.has(actor.id)) {
        commented.add(actor.id);
        await DB.saveXhsOwnedPost({ ...post, commentCount: (post.commentCount || 0) + 1, commentedByCharIds: [...commented] });
        await DB.saveXhsActivity({
            id: `${safePart(input.id)}-xhs-comment`,
            characterId: actor.id,
            timestamp: now,
            actionType: 'comment',
            content: { noteId: post.noteId, title: post.title, commentTarget: { noteId: post.noteId, title: post.title }, commentText: trimText(input.content) },
            thinking: input.thought || '在她的小红书下面留了一句话。',
            result: 'success',
            resultMessage: '已评论小红书笔记',
        });
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('a10-activity-changed'));
    return post.noteId;
}

async function writeDiary(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const now = input.createdAt || Date.now();
    const date = getLocalDateKey(new Date(now));
    const content = trimText(input.content) || trimText(input.title);
    const previous = await DB.getDiariesByCharId(actor.id);
    const existing = previous.find(entry => entry.date === date);
    if (existing) {
        const prev = existing.charPage?.text || '';
        const next = prev ? `${prev}\n${content}` : content;
        await DB.saveDiary({
            ...existing,
            charPage: { ...(existing.charPage || { paperStyle: 'plain', stickers: [] }), text: next },
            timestamp: now,
        });
        return existing.id;
    }
    const id = `cp-diary-${safePart(input.id)}`;
    const entry: DiaryEntry = {
        id,
        charId: actor.id,
        date,
        userPage: { text: '', paperStyle: 'plain', stickers: [] },
        charPage: { text: content, paperStyle: 'plain', stickers: [] },
        timestamp: now,
        isArchived: false,
        autoSync: false,
    };
    await DB.saveDiary(entry);
    return id;
}

async function writeTask(input: CheckPhoneActionInput, actor: CharacterProfile): Promise<string> {
    const now = input.createdAt || Date.now();
    const content = trimText(input.content) || trimText(input.title);
    const id = `cp-task-${safePart(input.id)}`;
    const task: Task = {
        id,
        title: (trimText(input.title) || content).slice(0, 80),
        supervisorId: actor.id,
        tone: 'gentle',
        createdBy: 'char',
        isCompleted: false,
        createdAt: now,
    };
    await DB.saveTask(task);
    return id;
}

/**
 * 执行一条查手机动作。先校验，再写真实 App，最后写手机记录投影。
 * 返回值会直接显示在查手机界面里，失败不会伪装成成功。
 */
export async function applyCheckPhoneAction(
    input: CheckPhoneActionInput,
    options: { actorChar: CharacterProfile; signal?: AbortSignal },
): Promise<CheckPhoneActionResult> {
    const { actorChar, signal } = options;
    if (signal?.aborted) return { ok: false, actionId: input.id, message: '已阻止，本次动作没有写入。' };
    if (!input.actorCharId || !actorChar?.id) return { ok: false, actionId: input.id, message: '找不到正在使用手机的角色。' };
    if (input.source === 'pickup' && !input.ownerCharId) return { ok: false, actionId: input.id, message: '没有指定手机机主。' };
    const content = trimText(input.content);
    if (input.action === 'send_message' || input.action === 'comment' || input.action === 'create_post' || input.action === 'write_diary') {
        if (!content) return { ok: false, actionId: input.id, message: '内容为空，没有写入。' };
    }
    if (input.action === 'add_task' && !content && !trimText(input.title)) {
        return { ok: false, actionId: input.id, message: '任务标题为空，没有写入。' };
    }
    if (completedActionIds.has(input.id)) {
        return { ok: true, actionId: input.id, message: '这条动作之前已经执行过，已跳过重复写入。', deduped: true };
    }

    try {
        let targetId: string | undefined;
        let message = '';
        if (input.action === 'send_message') {
            if (input.source === 'letCheck') {
                const msgId = await DB.saveMessageOnce(`checkphone:${input.id}`, {
                    charId: actorChar.id,
                    role: 'assistant',
                    type: 'text',
                    content,
                    metadata: { source: 'letCheck', checkPhoneSessionId: input.sessionId, checkPhoneActionId: input.id },
                });
                targetId = String(msgId);
                message = `已用你的微聊给${actorName(actorChar)}发了一条消息。`;
            } else {
                await appendPickupPhoneRecord(input, actorChar);
                message = `${actorName(actorChar)}的手机里留下了一条微聊记录。`;
            }
        } else if (input.action === 'create_post') {
            if (input.app === 'xhs') {
                targetId = await writeXhsPost(input, actorChar);
                message = `已发到小红书：${trimText(input.title) || trimText(input.content).slice(0, 18)}。`;
            } else if (input.app === 'spark') {
                targetId = await writeSparkPost(input, actorChar);
                message = `已发到 Spark：${trimText(input.title) || trimText(input.content).slice(0, 18)}。`;
            } else {
                targetId = await writeFriendFeedPost(input, actorChar);
                message = `已发到朋友圈：${trimText(input.title) || trimText(input.content).slice(0, 18)}。`;
            }
            await appendPickupPhoneRecord(input, actorChar, targetId);
        } else if (input.action === 'comment') {
            if (input.app === 'xhs') targetId = await writeXhsInteraction(input, actorChar);
            else if (input.app === 'spark') targetId = await writeSparkComment(input, actorChar);
            else targetId = await writeFriendFeedComment(input, actorChar);
            message = `已评论${input.app === 'xhs' ? '小红书笔记' : input.app === 'spark' ? 'Spark动态' : '朋友圈动态'}。`;
        } else if (input.action === 'like') {
            if (input.app === 'xhs') targetId = await writeXhsInteraction(input, actorChar);
            else if (input.app === 'spark') targetId = await likeSparkPost(input, actorChar);
            else return { ok: false, actionId: input.id, message: '微信朋友圈不支持点赞，未写入。' };
            message = `已点赞${input.app === 'xhs' ? '小红书笔记' : 'Spark动态'}。`;
        } else if (input.action === 'write_diary') {
            targetId = await writeDiary(input, actorChar);
            message = `已写入${actorName(actorChar)}的日记。`;
        } else if (input.action === 'add_task') {
            targetId = await writeTask(input, actorChar);
            message = `已给${actorName(actorChar)}的备忘录新增一条任务。`;
        } else {
            return { ok: false, actionId: input.id, message: '不支持的动作类型，未写入。' };
        }
        if (signal?.aborted) return { ok: false, actionId: input.id, targetId, message: '已阻止，后续动作没有继续写入。' };
        completedActionIds.add(input.id);
        return { ok: true, actionId: input.id, targetId, message };
    } catch (error) {
        return { ok: false, actionId: input.id, message: error instanceof Error ? error.message : '写入失败，请稍后重试。' };
    }
}

/** 测试和同一会话内的重置用，不影响已经落库的数据。 */
export function resetCheckPhoneEffectDedupe() {
    completedActionIds.clear();
}
