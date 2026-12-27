import { describe, expect, it } from 'vitest';
import { filterWeChatFriendMoments } from './wechatMomentsVisibility';
import type { FriendPost } from './friendFeed';

const post = (authorId: string, authorKind?: 'npc' | 'external', comments: FriendPost['comments'] = []): FriendPost => ({
    id: `post-${authorId}`, circleId: 'public', authorId, authorName: authorId, text: '正文',
    createdAt: 1, audienceIds: [], comments, authorKind,
} as FriendPost);

describe('微信朋友圈好友可见性', () => {
    it('只保留自己与微信通讯录角色，过滤外部网友、路人和陌生人评论', () => {
        const result = filterWeChatFriendMoments([
            post('user'),
            post('char-b'),
            post('npc:1', 'npc'),
            post('external:weibo:1', 'external'),
            post('weibo:1'),
            post('char-a', undefined, [
                { id: 'c1', authorId: 'char-b', authorName: 'B', text: '好友评论', createdAt: 2 },
                { id: 'c2', authorId: 'npc:2', authorName: '路人', text: '陌生人评论', createdAt: 3, authorKind: 'npc' },
                { id: 'c3', authorId: 'external:weibo:2', authorName: '网友', text: '外部评论', createdAt: 4, authorKind: 'external' },
                { id: 'c4', authorId: 'user', authorName: '我', text: '我的评论', createdAt: 5 },
            ]),
        ], [{ id: 'char-a' }, { id: 'char-b' }]);

        expect(result.map(item => item.authorId)).toEqual(['user', 'char-b', 'char-a']);
        expect(result.find(item => item.id === 'post-char-a')?.comments.map(comment => comment.id)).toEqual(['c1', 'c4']);
    });
});
