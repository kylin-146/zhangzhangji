import { describe, expect, it } from 'vitest';
import {
    addWeiboComment, appendSimulatedWeiboPosts, appendWeiboCharacterPost, claimWeiboTask, createDefaultWeiboState,
    pickWeiboCharacter, recordWeiboPostView, removeWeiboDraftState, saveWeiboDraftState, signWeiboDay,
    signWeiboSuperTopic, syncWeiboCharacterAccounts, toggleWeiboPostLike, toggleWeiboPostSaved, weiboFeedPosts,
} from './weiboAppStore';

describe('weibo app independent feed', () => {
    it('keeps following strictly to Weibo follows and recommendation to strangers/news', () => {
        const state = createDefaultWeiboState(1_700_000_000_000);
        const followed = new Set(state.follows);
        const following = weiboFeedPosts(state, 'following');
        const recommend = weiboFeedPosts(state, 'recommend');
        expect(following.length).toBeGreaterThan(0);
        expect(following.every(post => followed.has(post.accountId))).toBe(true);
        expect(recommend.length).toBeGreaterThan(0);
        expect(recommend.every(post => !followed.has(post.accountId))).toBe(true);
        expect(recommend.some(post => state.accounts.find(account => account.id === post.accountId)?.kind === 'news')).toBe(true);
        expect(recommend.some(post => state.accounts.find(account => account.id === post.accountId)?.kind === 'stranger')).toBe(true);
        expect(new Set(following.map(post => post.id)).size).toBe(following.length);
        expect(following.filter(post => recommend.some(other => other.id === post.id))).toHaveLength(0);
    });

    it('adds new simulated content to its own store without changing follows', () => {
        const state = createDefaultWeiboState(1_700_000_000_000);
        const next = appendSimulatedWeiboPosts(state, 3);
        expect(next.posts.length).toBe(state.posts.length + 3);
        expect(next.follows).toEqual(state.follows);
        expect(next.posts.slice(0, 3).every(post => post.source === 'simulated')).toBe(true);
    });

    it('keeps self posts out of both home feeds', () => {
        const state = createDefaultWeiboState(1_700_000_000_000);
        const withSelf = { ...state, posts: [{ id: 'self-post', accountId: 'self', text: '我发的微博', createdAt: 1_800_000_000_000, source: 'simulated' as const }, ...state.posts] };
        expect(weiboFeedPosts(withSelf, 'following').some(post => post.id === 'self-post')).toBe(false);
        expect(weiboFeedPosts(withSelf, 'recommend').some(post => post.id === 'self-post')).toBe(false);
    });

    it('概率刷新角色帖子并保持推荐关注分流和角色资料同步', () => {
        const char = { id: 'char-1', name: '柯昱', avatar: 'avatar:one', description: '爱看书' };
        const start = createDefaultWeiboState(1_700_000_000_000);
        const withAccount = syncWeiboCharacterAccounts(start, [char]);
        expect(withAccount.accounts.find(account => account.id === 'character:char-1')).toMatchObject({ name: '柯昱', kind: 'character', avatar: 'avatar:one' });
        expect(pickWeiboCharacter(withAccount, [char], () => 0.4)).toBeNull();
        expect(pickWeiboCharacter(withAccount, [char], () => 0.1)).toEqual(char);
        const posted = appendWeiboCharacterPost(withAccount, char, '图书馆靠窗第三排，光刚好落在桌上。', 1_700_000_000_100);
        expect(weiboFeedPosts(posted, 'recommend')[0].accountId).toBe('character:char-1');
        expect(weiboFeedPosts(posted, 'following').some(post => post.accountId === 'character:char-1')).toBe(false);
        expect(pickWeiboCharacter(posted, [char], () => 0)).toBeNull();
        expect(appendWeiboCharacterPost(posted, char, posted.posts[0].text).posts).toHaveLength(posted.posts.length);
        const followed = { ...posted, follows: [...posted.follows, 'character:char-1'] };
        expect(weiboFeedPosts(followed, 'following')[0].id).toBe(posted.posts[0].id);
        expect(weiboFeedPosts(followed, 'recommend').some(post => post.id === posted.posts[0].id)).toBe(false);
        const renamed = syncWeiboCharacterAccounts(followed, [{ ...char, name: '新名字', avatar: 'avatar:two' }]);
        expect(renamed.accounts.find(account => account.id === 'character:char-1')).toMatchObject({ name: '新名字', avatar: 'avatar:two' });
        expect(renamed.posts[0].id).toBe(posted.posts[0].id);
    });

    it('评论与回复仅写入所属帖子并正确累加显示数量', () => {
        const start = createDefaultWeiboState(1_700_000_000_000);
        const post = start.posts[0];
        const first = addWeiboComment(start, { id: 'c1', postId: post.id, accountId: 'self', text: ' 我来啦 ', createdAt: 1 });
        expect(first.comments[0].text).toBe('我来啦');
        expect(first.posts.find(item => item.id === post.id)?.comments).toBe((post.comments || 0) + 1);
        const reply = addWeiboComment(first, { id: 'c2', postId: post.id, accountId: 'self', text: '回复', createdAt: 2, replyToId: 'c1' });
        expect(reply.comments[1].replyToId).toBe('c1');
        expect(addWeiboComment(reply, { id: 'c2', postId: post.id, accountId: 'self', text: '重复', createdAt: 3 })).toBe(reply);
        expect(addWeiboComment(reply, { id: 'bad', postId: post.id, accountId: 'self', text: '无效回复', replyToId: 'missing', createdAt: 3 })).toBe(reply);
    });

    it('persists likes, saves, views, drafts, daily checks and task rewards', () => {
        const state = createDefaultWeiboState(1_700_000_000_000);
        const post = state.posts[0];
        const liked = toggleWeiboPostLike(state, post.id);
        expect(liked.likedPostIds).toContain(post.id);
        expect(liked.posts.find(item => item.id === post.id)?.likes).toBe((post.likes || 0) + 1);
        expect(toggleWeiboPostLike(liked, post.id).likedPostIds).not.toContain(post.id);

        const saved = toggleWeiboPostSaved(state, post.id);
        expect(saved.savedPostIds).toEqual([post.id]);
        expect(toggleWeiboPostSaved(saved, post.id).savedPostIds).toEqual([]);

        const viewed = recordWeiboPostView(recordWeiboPostView(state, post.id), post.id);
        expect(viewed.historyPostIds).toEqual([post.id]);
        expect(recordWeiboPostView(viewed, 'missing').historyPostIds).toEqual([post.id]);

        const draftId = 'draft-1';
        const withDraft = saveWeiboDraftState(state, { id: draftId, text: '还没写完', createdAt: 1, images: ['img-1'] });
        expect(withDraft.drafts[0]).toMatchObject({ id: draftId, text: '还没写完', images: ['img-1'] });
        expect(removeWeiboDraftState(withDraft, draftId).drafts).toEqual([]);

        const signed = signWeiboDay(state, '2026-12-26');
        expect(signed.signedDays).toEqual(['2026-12-26']);
        expect(signWeiboDay(signed, '2026-12-26').rewardCents).toBe(signed.rewardCents);
        const claimed = claimWeiboTask(signed, 'publish:2026-12-26', 5);
        expect(claimed.rewardCents).toBe(15);
        expect(claimWeiboTask(claimed, 'publish:2026-12-26', 5).rewardCents).toBe(15);

        const topic = signWeiboSuperTopic(claimed, 'topic-ai-work', '2026-12-26');
        expect(topic.superTopicSignIns['topic-ai-work']).toEqual(['2026-12-26']);
        expect(signWeiboSuperTopic(topic, 'topic-ai-work', '2026-12-26')).toBe(topic);
    });
});
