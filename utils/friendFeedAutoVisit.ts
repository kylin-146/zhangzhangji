import {DB} from './db';
import {friendPostsForCharacter, mutateFriendFeed} from './friendFeed';
import {friendCommentPool} from './friendFeedCommunity';
import {friendPostRelation} from './friendFeedSocial';
import {resolveFriendFeedSettings} from './friendFeedSettings';

const VISIT_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Reserve at most one opt-in visit in this user space before calling a potentially costly API. */
export async function reserveFriendAutoVisit(now = Date.now()): Promise<{postId: string; characterId: string} | null> {
    if (!Number.isFinite(now) || now <= 0) return null;
    const characters = await DB.getAllCharacters();
    let chosen: {postId: string; characterId: string} | null = null;
    await mutateFriendFeed(feed => {
        const settings = resolveFriendFeedSettings(feed.settings);
        if (!settings.autoVisitsEnabled || feed.lastSocialVisitAt && now - feed.lastSocialVisitAt < VISIT_INTERVAL_MS) return;
        const posts = [...feed.posts].filter(post => !post.synced && !post.source && post.authorKind !== 'external')
            .sort((a,b) => b.createdAt - a.createdAt);
        for (const post of posts) {
            for (const character of characters) {
                if (post.authorId === character.id || (settings.characterWeights[character.id] ?? 10) <= 0) continue;
                if (!friendPostsForCharacter(feed, character.id).some(item => item.id === post.id)) continue;
                const tone = friendPostRelation(character, post, feed).tone;
                if (tone !== 'close' && tone !== 'friendly') continue;
                if (post.comments.at(-1)?.authorId === character.id) continue;
                if (!friendCommentPool([character], post, settings, feed).some(item => item.id === character.id)) continue;
                chosen = {postId: post.id, characterId: character.id};
                feed.lastSocialVisitAt = now;
                return;
            }
        }
    });
    return chosen;
}

export async function runFriendAutoVisit(
    user: Parameters<typeof import('./friendFeedRefresh').refreshFriendFeed>[0],
    api: Parameters<typeof import('./friendFeedRefresh').refreshFriendFeed>[1],
    realtime?: Parameters<typeof import('./friendFeedRefresh').refreshFriendFeed>[2],
): Promise<string | null> {
    const visit = await reserveFriendAutoVisit();
    if (!visit) return null;
    const {refreshFriendFeed} = await import('./friendFeedRefresh');
    const result = await refreshFriendFeed(user, api, realtime, undefined, Math.random, visit.postId, {characterId: visit.characterId});
    return result.message;
}
