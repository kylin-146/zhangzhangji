import type { CharacterProfile } from '../types';
import type { FriendComment, FriendPost } from './friendFeed';

const OWNER = 'user';

const isFriendAuthor = (authorId: string | undefined, friendIds: Set<string>) => {
    if (!authorId) return false;
    if (authorId === OWNER) return true;
    if (/^(npc:|external:|weibo:)/.test(authorId)) return false;
    return friendIds.has(authorId);
};

/**
 * 微信朋友圈只显示「我 + 微信通讯录里的角色」的内容。
 * 桌面微博仍用完整 FriendFeed；这个过滤只作用于微信朋友圈的展示层。
 */
export function filterWeChatFriendMoments(posts: FriendPost[], characters: Pick<CharacterProfile, 'id'>[]): FriendPost[] {
    const friendIds = new Set(characters.map(character => character.id));
    return posts
        .filter(post => {
            if (post.authorKind === 'npc' || post.authorKind === 'external') return false;
            return isFriendAuthor(post.authorId, friendIds);
        })
        .map(post => {
            const comments = (post.comments || []).filter((comment: FriendComment) => {
                if (comment.authorKind === 'npc' || comment.authorKind === 'external') return false;
                return isFriendAuthor(comment.authorId, friendIds);
            });
            return comments.length === (post.comments || []).length ? post : { ...post, comments };
        });
}
