// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getAsset: vi.fn(), saveAsset: vi.fn(),
}));
vi.mock('./db', () => ({ DB: { getAsset: mocks.getAsset, saveAsset: mocks.saveAsset } }));

import {
    createDefaultDesktopHomeConfig,
    loadDesktopHomeConfig,
    normalizeDesktopHomeConfig,
    readDesktopHomeMode,
    removeDesktopHomePage,
    saveDesktopHomeConfig,
    saveDesktopHomeMode,
} from './desktopHomeConfig';

afterEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
});

describe('自由首屏配置', () => {
    it('按当前 App 生成默认多页布局，并把首屏角色立绘写进配置', () => {
        const appIds = ['wechat', 'friend_feed', 'forum', 'music', 'gallery', 'settings', 'check_phone', 'xhs_free_roam', 'a1', 'a2'];
        const config = createDefaultDesktopHomeConfig(appIds, 'char-1');
        expect(config.version).toBe(1);
        expect(config.pages.length).toBeGreaterThanOrEqual(2);
        expect(config.pages[0].buttons).toHaveLength(8);
        expect(config.pages[0].buttons.map(button => button.appId)).toEqual([
            'wechat', 'friend_feed', 'forum', 'xhs_free_roam', 'check_phone', 'music', 'gallery', 'settings',
        ]);
        expect(config.pages[0].sprites).toEqual([expect.objectContaining({ kind: 'character', characterId: 'char-1' })]);
        expect(config.pages.slice(1).flatMap(page => page.buttons).map(button => button.appId)).toEqual(['a1', 'a2']);
        const allButtons = config.pages.flatMap(page => page.buttons);
        expect(new Set(allButtons.map(button => button.appId)).size).toBe(appIds.length);
        expect(allButtons.every(button => button.x >= 0 && button.x <= 100 && button.y >= 0 && button.y <= 100)).toBe(true);
    });

    it('没有角色时默认首屏只有按键；没有 App 时仍保留一个页面', () => {
        const noCharacter = createDefaultDesktopHomeConfig(['wechat']);
        expect(noCharacter.pages[0].sprites).toEqual([]);
        const empty = createDefaultDesktopHomeConfig([]);
        expect(empty.pages).toHaveLength(1);
        expect(empty.pages[0].buttons).toEqual([]);
        expect(empty.pages[0].folders).toEqual([]);
    });

    it('读取和保留桌面文件夹，清掉空文件夹和非法条目', () => {
        const config = normalizeDesktopHomeConfig({
            version: 1,
            pages: [{
                id: 'p1',
                buttons: [{ id: 'b1', appId: 'wechat', x: 20, y: 30 }],
                sprites: [],
                folders: [
                    { id: 'f1', name: '常用', appIds: ['wechat', 'music', '', 'settings'], x: 80, y: -5 },
                    { id: 'f2', appIds: [] },
                    { id: 'f3', appIds: ['forum'] },
                ],
            }],
        });
        expect(config!.pages[0].folders).toEqual([
            { id: 'f1', name: '常用', appIds: ['wechat', 'music', 'settings'], x: 80, y: 0 },
            { id: 'f3', name: '文件夹', appIds: ['forum'], x: 50, y: 50 },
        ]);
        expect(config!.pages[0].buttons).toEqual([expect.objectContaining({ id: 'b1', appId: 'wechat' })]);
    });

    it('读取脏配置时按字段清洗，坐标会被夹到页面范围', () => {
        const config = normalizeDesktopHomeConfig({
            version: 1,
            updatedAt: 123,
            pages: [{
                id: 'p1', background: 'blobref:bg',
                buttons: [
                    { id: 'b1', appId: 'wechat', x: -20, y: 140 },
                    { id: 'b2', appId: '', x: 10, y: 10 },
                ],
                sprites: [{ id: 's1', kind: 'character', characterId: 'c1', x: 20, y: 30, scale: 9 }],
            }],
        });
        expect(config).toMatchObject({ version: 1, updatedAt: 123 });
        expect(config!.pages[0].buttons).toEqual([expect.objectContaining({ id: 'b1', x: 0, y: 100 })]);
        expect(config!.pages[0].sprites[0]).toMatchObject({ scale: 3, x: 20, y: 30 });
        expect(normalizeDesktopHomeConfig({ version: 1, pages: [] })).toBeNull();
        expect(normalizeDesktopHomeConfig(null)).toBeNull();
    });

    it('布局和图片引用从 assets 仓库读写成 JSON', async () => {
        const config = createDefaultDesktopHomeConfig(['wechat'], 'c1');
        mocks.getAsset.mockResolvedValue(JSON.stringify(config));
        await expect(loadDesktopHomeConfig()).resolves.toMatchObject({ version: 1 });
        await saveDesktopHomeConfig(config);
        expect(mocks.saveAsset).toHaveBeenCalledWith('desktop_home_config_v1', expect.stringContaining('"version":1'));
        mocks.getAsset.mockResolvedValue('{bad');
        await expect(loadDesktopHomeConfig()).resolves.toBeNull();
    });

    it('只能删除空白页面，有内容的页面和唯一页面都删不掉', () => {
        const config = createDefaultDesktopHomeConfig(['wechat'], 'char-1');
        config.pages.push({ id: 'empty-1', buttons: [], sprites: [], folders: [] });
        config.pages.push({ id: 'empty-2', buttons: [], sprites: [], folders: [] });
        config.pages.push({ id: 'folder-only', buttons: [], sprites: [], folders: [{ id: 'folder-1', name: '文件夹 1', appIds: ['wechat', 'forum'], x: 30, y: 30 }] });
        config.pages.push({ id: 'bg-only', background: 'blobref:bg', buttons: [], sprites: [], folders: [] });
        const next = removeDesktopHomePage(config, 'empty-1');
        expect(next?.pages.map(page => page.id)).not.toContain('empty-1');
        expect(next?.pages.map(page => page.id)).toContain('empty-2');
        expect(next?.pages.map(page => page.id)).toContain('bg-only');
        expect(next?.pages.map(page => page.id)).toContain('folder-only');
        expect(removeDesktopHomePage(config, config.pages[0].id)).toBeNull();
        expect(removeDesktopHomePage(config, 'folder-only')).toBeNull();
        expect(removeDesktopHomePage(config, 'bg-only')).toBeNull();
        const onePage = { ...config, pages: [{ id: 'only', buttons: [], sprites: [], folders: [] }] };
        expect(removeDesktopHomePage(onePage, 'only')).toBeNull();
    });

    it('默认进入自由首屏，经典模式偏好保存在本机', () => {
        expect(readDesktopHomeMode()).toBe('freeform');
        saveDesktopHomeMode('classic');
        expect(readDesktopHomeMode()).toBe('classic');
        saveDesktopHomeMode('freeform');
        expect(readDesktopHomeMode()).toBe('freeform');
    });
});
