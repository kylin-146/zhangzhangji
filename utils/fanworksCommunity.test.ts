import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';

let database: IDBDatabase;
vi.mock('./db', () => ({ openDB: async () => database }));
import {
    BUILT_IN_FANWORK_REALMS, buildRealmPostSeeds, buildSquarePostSeeds, commentFanworkSocialPost,
    createFanworkRealm, deleteFanworkSocialPost, ensureFanworkCommunitySeeded, fanworkTargetKey, listFanworkRealms,
    listFanworkSocialPosts, loadFanworkReaderState, matchesFanworkSearch, pickRandomFanworkRealm, saveFanworkSocialPost,
    toggleFanworkRealmFollow, toggleFanworkSaved, toggleFanworkSocialLike, recordFanworkHistory,
} from './fanworksCommunity';

const character = { key: 'character:sully', name: 'Sully', avatar: '🦋' };
const random = () => 0.37;

beforeAll(async () => {
    const factory = new IDBFactory();
    database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory.open('fanworks-community-test', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('assets', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
});
afterAll(() => database.close());
beforeEach(() => new Promise<void>(resolve => {
    const tx = database.transaction('assets', 'readwrite'); tx.objectStore('assets').clear();
    tx.oncomplete = () => resolve();
}));

describe('同人领域与推荐内容', () => {
    it('内置推荐领域覆盖多个种类，可自建或随机生成且不重名', async () => {
        expect(BUILT_IN_FANWORK_REALMS.map(realm => realm.name)).toEqual(expect.arrayContaining(['同人文', '插画', '听书', '视频', '太太摆摊', 'Cosplay']));
        const custom = await createFanworkRealm({ name: '我的新领域', description: '一起玩', emoji: '🌈', tone: 'mint' });
        expect(custom.source).toBe('custom');
        await expect(createFanworkRealm({ name: '我的新领域', description: '', emoji: '✨', tone: 'rose' })).rejects.toThrow('同名');
        const draft = pickRandomFanworkRealm(await listFanworkRealms(), () => 0);
        expect(draft.name).toBe('手书动画');
        const randomRealm = await createFanworkRealm({ ...draft, source: 'random' });
        expect((await listFanworkRealms()).map(realm => realm.name)).toEqual([...BUILT_IN_FANWORK_REALMS.map(realm => realm.name), '我的新领域', '手书动画']);
        expect(randomRealm.source).toBe('random');
    });

    it('广场说说支持角色、路人作者以及持久化点赞评论', async () => {
        const seeds = buildSquarePostSeeds({ characters: [character], count: 5, now: 1000, random });
        expect(seeds).toHaveLength(5);
        expect(seeds.some(post => post.authorKey === character.key)).toBe(true);
        expect(seeds.some(post => post.authorKey.startsWith('guest:'))).toBe(true);
        expect(seeds.every(post => post.surface === 'square' && post.generated && post.tags!.length > 0 && post.text.length > 10)).toBe(true);
        const post = await saveFanworkSocialPost({ ...seeds[0], generated: false });
        expect((await toggleFanworkSocialLike(post.id, 'player')).likedBy).toContain('player');
        expect((await commentFanworkSocialPost(post.id, { actorKey: 'player', authorName: '我', text: '太真实了' })).comments[0].text).toBe('太真实了');
        expect((await listFanworkSocialPosts()).find(item => item.id === post.id)?.comments).toHaveLength(1);
        await expect(deleteFanworkSocialPost(post.id, 'character:another')).rejects.toThrow('只能删除自己');
        await deleteFanworkSocialPost(post.id, seeds[0].authorKey);
        expect((await listFanworkSocialPosts()).some(item => item.id === post.id)).toBe(false);
    });

    it('领域内容可随机生成，首次铺底使用角色和路人且只铺一次', async () => {
        const realmPosts = buildRealmPostSeeds({ realms: [...BUILT_IN_FANWORK_REALMS], characters: [character], now: 10_000, random });
        expect(realmPosts).toHaveLength(BUILT_IN_FANWORK_REALMS.length);
        expect(new Set(realmPosts.map(post => post.realmId))).toEqual(new Set(BUILT_IN_FANWORK_REALMS.map(realm => realm.id)));
        expect(realmPosts.some(post => post.authorKey === character.key)).toBe(true);
        expect(realmPosts.some(post => post.authorKey.startsWith('guest:'))).toBe(true);
        expect(realmPosts.every(post => post.surface === 'realm' && !!post.title && !!post.realmId)).toBe(true);
        const concurrent = await Promise.all([
            ensureFanworkCommunitySeeded({ characters: [character], now: 20_000, random }),
            ensureFanworkCommunitySeeded({ characters: [character], now: 20_000, random }),
        ]);
        expect(concurrent).toEqual([true, true]);
        const count = (await listFanworkSocialPosts()).length;
        expect(count).toBe(17);
        expect(await ensureFanworkCommunitySeeded({ characters: [character], now: 30_000, random })).toBe(false);
        expect((await listFanworkSocialPosts()).length).toBe(count);
    });

    it('稍后再看、足迹、关注领域按当前身份保存', async () => {
        const target = fanworkTargetKey('post', 'p1');
        let state = await toggleFanworkSaved('player', target);
        expect(state.saved).toEqual([target]);
        state = await toggleFanworkSaved('player', target);
        expect(state.saved).toEqual([]);
        state = await toggleFanworkRealmFollow('player', 'builtin-illustration');
        expect(state.followedRealms).toEqual(['builtin-illustration']);
        state = await recordFanworkHistory('player', 'post:new');
        state = await recordFanworkHistory('player', target);
        state = await recordFanworkHistory('player', target);
        expect(state.history).toEqual([target, 'post:new']);
        expect((await loadFanworkReaderState('player')).followedRealms).toEqual(['builtin-illustration']);
        expect((await loadFanworkReaderState('character:sully')).history).toEqual([]);
    });

    it('发现搜索支持名字、正文、标签和多词匹配', () => {
        expect(matchesFanworkSearch('插画 摸鱼', ['摸鱼图楼', '今天的插画练习'])).toBe(true);
        expect(matchesFanworkSearch('广播剧', ['同人文', '今天的更新'])).toBe(false);
        expect(matchesFanworkSearch('  ', ['任何内容'])).toBe(false);
    });
});
