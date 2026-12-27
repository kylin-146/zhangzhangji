import {beforeEach,expect,it} from 'vitest';
import {DB} from './db';
import {ensurePublicFriendFeed,publishFriendPost,readFriendFeed,FRIEND_FEED_KEY,emptyFriendFeed,parseFriendFeed} from './friendFeed';
import {stripBackupImages} from './backupExport';
import {collectFriendFeedMedia,applyFriendFeedMedia} from './activityBackup';

beforeEach(async()=>{await DB.saveAsset(FRIEND_FEED_KEY,JSON.stringify(emptyFriendFeed()));});
it('投稿与好友圈同库、按作者归属并在文字/媒体备份中还原',async()=>{
    await ensurePublicFriendFeed();
    const photo={url:'blobref:b_submission',thumbnail:'blobref:b_submission'};
    const id=await publishFriendPost('public','玩家','画面介绍',undefined,[photo],'main',undefined,{title:'一天的故事',segments:['开场','转场']});
    const feed=await readFriendFeed();const post=feed.posts.find(p=>p.id===id)!;
    expect(post).toMatchObject({authorId:'user',circleId:'public',submission:{title:'一天的故事',segments:['开场','转场']},images:[photo]});
    const text=parseFriendFeed(JSON.stringify(stripBackupImages(feed)));
    expect(text.posts[0].submission).toEqual(post.submission);
    expect(text.posts[0].images?.[0].url).toBe('');
    const restored=applyFriendFeedMedia(text,collectFriendFeedMedia(feed));
    expect(restored.posts[0].images).toEqual([photo]);
    await expect(publishFriendPost('public','玩家','无图',undefined,[],'main',undefined,{title:'稿件',segments:['一段']})).rejects.toThrow('单张图片');
    expect((await readFriendFeed()).posts).toHaveLength(1);
});
it('旧动态仍可读取，错误稿件元数据拒绝并保留原数据',async()=>{
    await ensurePublicFriendFeed();
    await publishFriendPost('public','玩家','旧动态');
    const original=await readFriendFeed();
    expect(original.posts[0].submission).toBeUndefined();
    expect(()=>parseFriendFeed(JSON.stringify({...original,posts:[{...original.posts[0],submission:{title:'',segments:[]}}]}))).toThrow();
    expect((await readFriendFeed()).posts).toEqual(original.posts);
});
