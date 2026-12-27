import {beforeEach, expect, it, vi} from 'vitest';
import {DB} from './db';
import {ensurePublicFriendFeed, mutateFriendFeed, readFriendFeed, saveFriendFeedSettings} from './friendFeed';
import {reserveFriendAutoVisit, runFriendAutoVisit} from './friendFeedAutoVisit';
import {safeFetchJson} from './safeApi';
import type {APIConfig, UserProfile} from '../types';

vi.mock('./safeApi', async original => ({
    ...await original<typeof import('./safeApi')>(), safeFetchJson: vi.fn(),
}));
import {defaultFriendFeedSettings} from './friendFeedSettings';
import type {CharacterProfile} from '../types';

const a = {id:'visitor-a',name:'小甲',definedRelationships:{characters:{'visitor-b':'好友'}}} as unknown as CharacterProfile;
const b = {id:'visitor-b',name:'小乙'} as unknown as CharacterProfile;
const c = {id:'visitor-c',name:'小丙',definedRelationships:{characters:{'visitor-b':'敌人'}}} as unknown as CharacterProfile;
beforeEach(async () => {
    vi.mocked(safeFetchJson).mockReset();
    await DB.deleteDB();
    localStorage.clear();
    await DB.saveCharacter(a); await DB.saveCharacter(b); await DB.saveCharacter(c);
    await ensurePublicFriendFeed();
    await mutateFriendFeed(feed => {feed.posts.push({id:'visit-post',authorId:b.id,authorName:b.name,accountId:'main',text:'午后去逛街',createdAt:100,
        circleId:'public',audienceIds:[a.id,b.id,c.id],comments:[]});});
});

it('stays disabled on old backups and never reserves a model call', async () => {
    expect(await reserveFriendAutoVisit(1_000_000)).toBeNull();
    expect((await readFriendFeed()).lastSocialVisitAt).toBeUndefined();
});

it('selects a viewer-defined friendly relationship, reserves once per 24 hours, and respects zero weight', async () => {
    await saveFriendFeedSettings({...defaultFriendFeedSettings(),autoVisitsEnabled:true});
    expect(await reserveFriendAutoVisit(1_000_000)).toEqual({postId:'visit-post',characterId:a.id});
    expect(await reserveFriendAutoVisit(1_000_001)).toBeNull();
    expect((await readFriendFeed()).lastSocialVisitAt).toBe(1_000_000);
    await saveFriendFeedSettings({...defaultFriendFeedSettings(),autoVisitsEnabled:true,characterWeights:{[a.id]:0}});
    expect(await reserveFriendAutoVisit(1_000_000 + 24 * 60 * 60 * 1000)).toBeNull();
});

it('automatically calls the selected character once and lands a real comment with its memory', async () => {
    const user = {name:'玩家'} as UserProfile;
    await DB.saveUserProfile(user);
    await saveFriendFeedSettings({...defaultFriendFeedSettings(), autoVisitsEnabled:true,
        npcEnabled:false, contentWeights:{self:100,related:0,stranger:0}});
    vi.mocked(safeFetchJson).mockImplementation(async (_url, init) => {
        const text = JSON.stringify(JSON.parse(String(init?.body)).messages);
        const requestId = /\\"requestId\\":\\"([^"\\]+)\\"/.exec(text)?.[1];
        if (!requestId) throw new Error('missing request id');
        return {choices:[{message:{content:JSON.stringify({friendFeedAction:{requestId,kind:'comment',postId:'visit-post',comment:'我也想一起去。'}})}}]};
    });
    const api = {baseUrl:'https://example.invalid/v1',model:'test',apiKey:''} as APIConfig;
    expect(await runFriendAutoVisit(user, api)).toContain('新评论');
    expect((await readFriendFeed()).posts[0].comments).toEqual([expect.objectContaining({authorId:a.id,text:'我也想一起去。'})]);
    expect((await DB.getMessagesByCharId(a.id, true)).some(message => message.type === 'friend_feed_card' && message.content.includes('我也想一起去'))).toBe(true);
    await runFriendAutoVisit(user, api);
    expect(safeFetchJson).toHaveBeenCalledTimes(1);
});

it('does not visit synchronized content or a post the same character just commented on', async () => {
    await saveFriendFeedSettings({...defaultFriendFeedSettings(),autoVisitsEnabled:true});
    await mutateFriendFeed(feed => {feed.posts[0].comments.push({id:'last',authorId:a.id,authorName:a.name,text:'刚看过',createdAt:500});});
    expect(await reserveFriendAutoVisit(1_000_000)).toBeNull();
    await mutateFriendFeed(feed => {feed.posts[0].comments=[];feed.posts[0].synced=true;});
    expect(await reserveFriendAutoVisit(1_000_000)).toBeNull();
});
