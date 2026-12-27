import { describe, expect, it, beforeEach } from 'vitest';
import { DB } from './db';
import { applyCheckPhoneAction, pickupEventToAction, resetCheckPhoneEffectDedupe } from './checkPhoneEffects';

const actor: any = { id: 'c-phone-actor', name: '陆砚辞', avatar: '', phoneState: { records: [] } };

beforeEach(() => {
    resetCheckPhoneEffectDedupe();
});

describe('查手机动作执行层', () => {
    it('捡手机的发帖动作会写入小红书、活动记录和手机投影', async () => {
        await DB.saveCharacter(actor);
        const action = pickupEventToAction({
            kind: 'social', app: '小红书', title: '晚风', content: '今天傍晚的风很轻。', thought: '想记住这一刻。', write: true,
        }, actor.id, `pickup-${Date.now()}`, 0);
        expect(action).toMatchObject({ app: 'xhs', action: 'create_post', source: 'pickup' });

        const result = await applyCheckPhoneAction(action!, { actorChar: actor });
        expect(result.ok).toBe(true);
        const posts = await DB.getXhsOwnedPosts(actor.id);
        expect(posts.some(post => post.title === '晚风' && post.body.includes('风很轻'))).toBe(true);
        const activities = await DB.getXhsActivities(actor.id);
        expect(activities.some(item => item.actionType === 'post' && item.content.title === '晚风')).toBe(true);
        const saved = await DB.getCharacter(actor.id);
        expect(saved?.phoneState?.records.some(record => record.source === 'pickup' && record.sourceApp === 'xhs')).toBe(true);
    });

    it('捡手机只读事件不落库，关闭写入后不产生内容', () => {
        expect(pickupEventToAction({ kind: 'social', app: '小红书', content: '只是看看', write: false }, actor.id, 's-readonly', 0)).toBeNull();
    });

    it('让 TA 查我会把评论真正写进 Spark 动态', async () => {
        const postId = `cp-test-post-${Date.now()}`;
        await DB.saveSocialPost({
            id: postId, authorName: '我', authorAvatar: '', title: '我的动态', content: '今天去了公园。',
            images: [], likes: 0, isCollected: false, isLiked: false,
            comments: [], timestamp: Date.now(), tags: [],
        });
        const result = await applyCheckPhoneAction({
            id: `letcheck-${Date.now()}`, sessionId: 's-letcheck', source: 'letCheck', app: 'spark',
            action: 'comment', actorCharId: actor.id, targetId: postId, content: '公园的桂花开了吗？',
        }, { actorChar: actor });
        expect(result.ok).toBe(true);
        const saved = (await DB.getSocialPosts()).find(post => post.id === postId);
        expect(saved?.comments.some(comment => comment.authorCharId === actor.id && comment.content.includes('桂花'))).toBe(true);
    });

    it('让 TA 查我会真正往玩家的微聊写入一条角色消息，且同一动作不会重复发送', async () => {
        await DB.saveCharacter(actor);
        const actionId = `letcheck-msg-${Date.now()}`;
        const input = {
            id: actionId, sessionId: 's-msg', source: 'letCheck' as const, app: 'chat' as const,
            action: 'send_message' as const, actorCharId: actor.id, content: '怎么一直没回我？',
        };
        expect((await applyCheckPhoneAction(input, { actorChar: actor })).ok).toBe(true);
        expect((await applyCheckPhoneAction(input, { actorChar: actor })).deduped).toBe(true);
        const messages = await DB.getRecentMessagesByCharId(actor.id, 20);
        expect(messages.filter(message => message.content === '怎么一直没回我？')).toHaveLength(1);
        expect(messages.find(message => message.content === '怎么一直没回我？')?.metadata?.source).toBe('letCheck');
    });
});
