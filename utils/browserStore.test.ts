import { describe, expect, it } from 'vitest';
import {
    browserOwnerData, defaultBrowserState, domainOf, normalizeGeneratedPage, normalizeSearchHits, parseBrowserState,
    truncateOwnerData, updateBrowserOwner,
} from './browserStore';

describe('browser store normalization', () => {
    it('keeps player and character browser histories separate', () => {
        const state = parseBrowserState(JSON.stringify({
            v: 1,
            owners: {
                player: { searches: [{ query: '玩家搜索', results: [{ title: '结果', url: 'https://example.com/a', description: '摘要' }] }] },
                'char-1': { searches: [{ query: '角色搜索' }], bookmarks: [{ title: '收藏', url: 'https://example.com/b' }] },
            },
        }));
        expect(browserOwnerData(state, 'player').searches[0].query).toBe('玩家搜索');
        expect(browserOwnerData(state, 'char-1').searches[0].query).toBe('角色搜索');
        expect(browserOwnerData(state, 'char-1').searches[0].results).toEqual([]);
        expect(browserOwnerData(state, 'unknown').searches).toEqual([]);
        expect(browserOwnerData(state, 'char-1').bookmarks[0].summary).toBe('');
    });

    it('normalizes generated search hits and falls back for incomplete pages', () => {
        const hits = normalizeSearchHits([
            { title: '标题', url: 'https://example.com/x', snippet: '第一条摘要' },
            { title: '缺网址' },
        ]);
        expect(hits).toEqual([{ title: '标题', url: 'https://example.com/x', domain: 'example.com', description: '第一条摘要' }]);
        const page = normalizeGeneratedPage({ title: '缺少正文', sections: [] }, { title: '回退标题', url: 'https://example.org/p', summary: '回退摘要' });
        expect(page.url).toBe('https://example.org/p');
        expect(page.title).toBe('缺少正文');
        expect(page.sections).toEqual([]);
        expect(domainOf('https://www.example.com/a/b?x=1')).toBe('example.com');
    });

    it('updates one owner without mutating the other owner', () => {
        const state = defaultBrowserState();
        const next = updateBrowserOwner(state, 'char-1', owner => truncateOwnerData({ ...owner, searches: [...owner.searches, { id: 's1', ownerId: 'char-1', query: '天气', createdAt: 1, results: [] }] }));
        expect(browserOwnerData(state, 'char-1').searches).toHaveLength(0);
        expect(browserOwnerData(next, 'char-1').searches[0].query).toBe('天气');
        expect(browserOwnerData(next, 'player').searches).toEqual([]);
    });
});
