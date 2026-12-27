import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DB } from './db';
import {
    commentOnFriendPost, ensurePublicFriendFeed, mutateFriendFeed, readFriendFeed,
    saveFriendFeedSettings,
} from './friendFeed';
import { defaultFriendFeedSettings } from './friendFeedSettings';
import { landFriendFeedEmotionAction, prepareFriendFeedEmotionTask } from './friendFeedEmotion';
import {
    friendPostInteractionWeight, friendPostRelationshipKnown, friendRelationshipTone,
    friendSocialInteractionMemories,
} from './friendFeedSocial';
import { buildChatRequestPayload } from './chatRequestPayload';
import { loadCharacterContextRange, loadCharacterContextMessages } from './chatContextRange';
import * as palace from './memoryPalace/pipeline';
import { runRealConversation } from './relationshipChat';
import { ContextBuilder } from './context';
import { refreshFriendFeed } from './friendFeedRefresh';
import { friendFeedCommentContext } from './friendFeedNotes';
import { safeFetchJson } from './safeApi';
import type { APIConfig, CharacterProfile, UserProfile } from '../types';

vi.mock('./safeApi', async original => ({
    ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn(),
}));

const a = {
    id: 'rel-a', name: '阿白', systemPrompt: '只有阿白知道的设定', memories: [], mountedWorldbooks: [],
    contextRangePolicyVersion: 1, contextRangeMode: 'manual', contextLimit: 50,
} as unknown as CharacterProfile;
const b = { ...a, id: 'rel-b', name: '阿绿', systemPrompt: '只有阿绿知道的设定' };
const c = { ...a, id: 'rel-c', name: '阿蓝', systemPrompt: '只有阿蓝知道的设定' };
const user = { name: '小雨' } as UserProfile;
const api = { baseUrl: 'https://example.invalid/v1', model: 'test', apiKey: '' } as APIConfig;

beforeEach(async () => {
    vi.restoreAllMocks();
    vi.mocked(safeFetchJson).mockReset();
    await DB.deleteDB();
    localStorage.clear();
    await DB.saveCharacter(a); await DB.saveCharacter(b); await DB.saveCharacter(c);
    await DB.saveUserProfile(user);
    await ensurePublicFriendFeed();
    await saveFriendFeedSettings({
        ...defaultFriendFeedSettings(), npcEnabled: false,
        characterWeights: { [a.id]: 10, [b.id]: 0, [c.id]: 10 },
        contentWeights: { self: 100, related: 0, stranger: 0 },
    });
});
afterEach(() => vi.restoreAllMocks());

async function postAs(author: CharacterProfile, id: string) {
    await mutateFriendFeed(feed => {
        feed.posts.push({
            id, circleId: 'public', authorId: author.id, authorName: author.name, accountId: 'main',
            text: `${author.name}的公开动态`, createdAt: Date.now(), comments: [],
            audienceIds: [a.id, b.id, c.id],
        });
    });
    return id;
}

async function exchange() {
    const postId = await postAs(b, 'relation-memory-post');
    const aTask = (await prepareFriendFeedEmotionTask(a.id, () => 0))!;
    expect(await landFriendFeedEmotionAction(a.id, {
        requestId: aTask.id, kind: 'comment', postId, comment: '这家店我也去过。',
    }, 'emotion')).toBe(true);
    const feed = await readFriendFeed();
    const comment = feed.posts.find(p => p.id === postId)!.comments.find(item => item.authorId === a.id)!;
    const bTask = (await prepareFriendFeedEmotionTask(b.id, () => 0))!;
    expect(await landFriendFeedEmotionAction(b.id, {
        requestId: bTask.id, kind: 'comment', postId, comment: '下次一起去。', replyToCommentId: comment.id,
    }, 'emotion')).toBe(true);
    return { postId, commentId: comment.id };
}

it('measures player-defined relationships directionally and never rescues a zero weight', () => {
    expect(friendRelationshipTone('恋人')).toBe('close');
    expect(friendRelationshipTone('好朋友')).toBe('friendly');
    expect(friendRelationshipTone('竞争对手')).toBe('hostile');
    expect(friendRelationshipTone('陌生人')).toBe('distant');
    expect(friendRelationshipTone('前男友')).toBe('distant');
    expect(friendRelationshipTone('')).toBe('neutral');
    const viewer = { id: 'viewer', definedRelationships: { characters: { close: '恋人', distant: '疏远', hostile: '竞争对手' } } } as any;
    expect(friendPostInteractionWeight(viewer, { authorId: 'close' }, undefined, 10)).toBe(20);
    expect(friendPostInteractionWeight(viewer, { authorId: 'distant' }, undefined, 10)).toBe(6);
    expect(friendPostInteractionWeight(viewer, { authorId: 'hostile' }, undefined, 10)).toBe(4);
    expect(friendPostInteractionWeight(viewer, { authorId: 'unknown' }, undefined, 10)).toBe(10);
    expect(friendPostInteractionWeight(viewer, { authorId: 'close' }, undefined, 0)).toBe(0);
    // The reverse direction lives on the other character and must not be read for this viewer.
    expect(friendPostRelationshipKnown(viewer, { authorId: 'distant' }, undefined)).toBe(false);
    expect(friendPostRelationshipKnown(viewer, { authorId: 'hostile' }, undefined)).toBe(false);
    expect(friendPostRelationshipKnown(viewer, { authorId: 'close' }, undefined)).toBe(true);
});

it('changes real comment participation frequency while keeping user weights and isolation intact', async () => {
    await postAs(b, 'neutral-post');
    await commentOnFriendPost('neutral-post', user.name, '你好', 'neutral-comment', () => .58);
    const neutralJob = (await readFriendFeed()).replyJobs!.find(job => job.triggerId === 'neutral-comment')!;
    // Equal weights: .58 lands on the second eligible character (阿蓝).
    expect(neutralJob.charId).toBe(c.id);

    await DB.saveCharacter({ ...a, definedRelationships: { characters: { [b.id]: '恋人' } } });
    await DB.saveCharacter({ ...c, definedRelationships: { characters: { [b.id]: '同事' } } });
    await postAs(b, 'related-post');
    await commentOnFriendPost('related-post', user.name, '你好', 'related-comment', () => .58);
    const relatedJob = (await readFriendFeed()).replyJobs!.find(job => job.triggerId === 'related-comment')!;
    // 阿白 ×2 versus 阿蓝 ×1.4: the same .58 now lands on 阿白.
    expect(relatedJob.charId).toBe(a.id);
});

it('applies the same relationship frequency to manual comment refresh, not only immediate jobs', async () => {
    vi.mocked(safeFetchJson).mockImplementation(async (_url, init) => {
        const text = JSON.stringify(JSON.parse(String(init?.body)).messages);
        const requestId = /\\"requestId\\":\\"([^"\\]+)\\"/.exec(text)![1];
        return { choices: [{ message: { content: JSON.stringify({ friendFeedAction: { requestId, kind: 'none' } }) } }] };
    });
    await postAs(b, 'refresh-neutral-post');
    await refreshFriendFeed(user, api, undefined, undefined, () => .6, 'refresh-neutral-post');
    expect((vi.mocked(safeFetchJson).mock.calls[0][4] as { charId?: string } | undefined)?.charId).toBe(c.id);
    vi.mocked(safeFetchJson).mockClear();

    await DB.saveCharacter({ ...a, definedRelationships: { characters: { [b.id]: '恋人' } } });
    await DB.saveCharacter({ ...c, definedRelationships: { characters: { [b.id]: '竞争对手' } } });
    await postAs(b, 'refresh-related-post');
    await refreshFriendFeed(user, api, undefined, undefined, () => .6, 'refresh-related-post');
    expect((vi.mocked(safeFetchJson).mock.calls[0][4] as { charId?: string } | undefined)?.charId).toBe(a.id);
});

it('puts only each character’s own directional relationship into the friend-feed strategy prompt', async () => {
    await DB.saveCharacter({ ...a, definedRelationships: { characters: { [b.id]: '恋人' } } });
    await DB.saveCharacter({ ...b, definedRelationships: { characters: { [a.id]: '竞争对手' } } });
    await postAs(b, 'prompt-post');
    await commentOnFriendPost('prompt-post', user.name, '你好', 'prompt-comment', () => .1);
    const job = (await readFriendFeed()).replyJobs!.find(item => item.triggerId === 'prompt-comment')!;
    expect(job.charId).toBe(a.id);
    const taskA = (await prepareFriendFeedEmotionTask(a.id, Math.random, job.id))!;
    expect(taskA.prompt).toContain('玩家确认的人物关系（只属于你的视角');
    expect(taskA.prompt).toContain('你对「阿绿」的关系："恋人"');
    expect(taskA.prompt).toContain('更愿意主动留意');
    expect(taskA.prompt).toContain('不得仅凭关系名称编造共同经历');
    expect(taskA.prompt).not.toContain('"竞争对手"');

    await postAs(a, 'prompt-post-b-view');
    const taskB = (await prepareFriendFeedEmotionTask(b.id, () => 0))!;
    expect(taskB.prompt).toContain('你对「阿白」的关系："竞争对手"');
    expect(taskB.prompt).toContain('不得凭空捏造对方做过的事');
    expect(taskB.prompt).not.toContain('"恋人"');
});

it('writes real comments and replies to both participants’ own memory scopes, never to an uninvolved character', async () => {
    const { postId } = await exchange();
    const cards = async (id: string) => (await DB.getMessagesByCharId(id, true))
        .filter(message => message.type === 'friend_feed_card').map(message => message.content).join('\n');
    const aText = await cards(a.id); const bText = await cards(b.id);
    expect(aText).toContain('这家店我也去过。');
    expect(aText).toContain('下次一起去。');
    expect(aText).toContain('自己的评论收到回复');
    expect(bText).toContain('自己的动态收到评论');
    expect(bText).toContain('阿白：这家店我也去过。');
    expect(bText).toContain('下次一起去。');
    expect(await cards(c.id)).toBe('');
    expect((await readFriendFeed()).posts.find(post => post.id === postId)!.comments).toHaveLength(2);
});

it('carries the actual interaction into private chat history and recall input, without cross-character leakage', async () => {
    await exchange();
    await DB.saveCharacter({ ...a, memoryPalaceEnabled: true } as CharacterProfile);
    const recall = vi.spyOn(palace, 'injectMemoryPalace').mockImplementation(async char => {
        char.memoryPalaceInjection = '召回位置';
        return { stages: [] } as any;
    });
    const current = (await DB.getCharacter(a.id))!;
    const range = await loadCharacterContextRange(current);
    const chat = await buildChatRequestPayload({
        scene: 'chat.private', char: current, userProfile: user, groups: [], emojis: [], categories: [],
        historyMsgs: range.messages, contextLimit: Math.max(1, range.messages.length), contextHighWaterMark: range.hwm,
        recallEntryPoint: 'chat_app',
    });
    expect(JSON.stringify(chat.fullMessages)).toContain('这家店我也去过。');
    expect(JSON.stringify(chat.fullMessages)).toContain('下次一起去。');
    expect(recall.mock.calls.some(call => JSON.stringify(call[1]).includes('这家店我也去过。'))).toBe(true);

    const other = (await DB.getCharacter(c.id))!;
    const otherRange = await loadCharacterContextRange(other);
    expect(otherRange.messages).toEqual([]);
    expect(await loadCharacterContextMessages(other)).toEqual([]);
});

it('shows each side its own actual friend-feed card in the relationship private chat, not the other side’s receipt', async () => {
    await exchange();
    const context = vi.spyOn(ContextBuilder, 'buildCharacterRequest').mockImplementation(async (_, messages) => messages);
    const responses = ['收到。', '嗯。'];
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        Response.json({ choices: [{ message: { content: responses.shift() } }] }));
    try {
        await runRealConversation({
            a: (await DB.getCharacter(a.id))!, b: (await DB.getCharacter(b.id))!,
            user, api: { baseUrl: 'https://example.invalid', apiKey: 'mock', model: 'mock' },
            affinityA: 0, affinityB: 0,
        });
        const promptA = String(context.mock.calls[0][1][0].content);
        const promptB = String(context.mock.calls[1][1][0].content);
        expect(promptA).toContain('这家店我也去过。');
        expect(promptA).toContain('下次一起去。');
        expect(promptA).toContain('自己的评论收到回复');
        expect(promptA).not.toContain('自己的动态收到评论');
        expect(promptB).toContain('自己的动态收到评论');
        expect(promptB).toContain('阿白：这家店我也去过。');
        expect(promptB).not.toContain('自己的评论收到回复');
    } finally { context.mockRestore(); fetch.mockRestore(); }
});

it('hands only the real participants memory cards for a generic forum-style comment event', () => {
    const event = {
        eventId: 'forum-comment-1', platform: 'forum' as const, kind: 'reply' as const,
        actorId: a.id, actorName: a.name,
        postId: 'forum-post-1', postAuthorId: b.id, postAuthor: b.name,
        postExcerpt: '论坛帖子摘要', text: '我同意这一点。',
        replyTo: { authorId: c.id, authorName: c.name, text: '原评论' },
    };
    const targets = friendSocialInteractionMemories(event, [a, b, c]);
    expect(targets.map(target => [target.charId, target.note.kind ?? 'comment'])).toEqual([
        [a.id, 'comment'], [b.id, 'received'], [c.id, 'replied'],
    ]);
    expect(targets.find(target => target.charId === a.id)!.note.replyTo).toBe('阿蓝：原评论');
    expect(friendFeedCommentContext(targets[0].note)).toContain('[论坛记录');
    expect(friendSocialInteractionMemories({ ...event, actorId: 'user', actorName: user.name }, [a, b, c])
        .map(target => target.charId)).toEqual([b.id, c.id]);
    expect(friendSocialInteractionMemories({ ...event, actorId: 'npc:public:路人' }, [a, b, c]))
        .toHaveLength(2);
    expect(friendSocialInteractionMemories(event, [b])).toEqual([{ charId: b.id, note: expect.objectContaining({ kind: 'received' }) }]);
});
