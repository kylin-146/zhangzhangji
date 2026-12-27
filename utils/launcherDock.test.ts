import { describe, expect, it } from 'vitest';
import { DOCK_APPS, INSTALLED_APPS, LAUNCHER_HIDDEN_APP_IDS } from '../constants';
import {
  MAX_DOCK_APPS, appendDockApp, normalizeDockOrder, removeDockApp, reorderDockApps,
} from './launcherDock';

const visibleApps = INSTALLED_APPS
  .filter(app => !LAUNCHER_HIDDEN_APP_IDS.has(app.id))
  .map(app => app.id as string);

describe('可编辑底栏的数据模型', () => {
  it('从未设置时沿用原来的三款出厂底栏，并且最多五款', () => {
    expect(MAX_DOCK_APPS).toBe(5);
    expect(normalizeDockOrder(undefined, visibleApps)).toEqual(DOCK_APPS);
    expect(normalizeDockOrder(undefined, [])).toEqual([]);
  });

  it('保存过就以用户的选择为准：空底栏、少放几款都不会自动补回默认应用', () => {
    expect(normalizeDockOrder([], visibleApps)).toEqual([]);
    expect(normalizeDockOrder(['music', 'wechat'], visibleApps)).toEqual(['music', 'wechat']);
    expect(normalizeDockOrder(['music'], visibleApps)).not.toContain('settings');
  });

  it('过滤重复、不可用应用、开发隐藏项和超过五款的尾巴', () => {
    const explicit = ['music', 'music', 'not-an-app', 'chat', ...visibleApps.slice(0, 8)];
    const result = normalizeDockOrder(explicit, visibleApps);
    expect(result[0]).toBe('music');
    expect(result).not.toContain('music'.repeat(2));
    expect(result).not.toContain('not-an-app');
    expect(result).not.toContain('chat');
    expect(result).toHaveLength(5);
    expect(new Set(result).size).toBe(5);
  });

  it('可以自由添加任意可用应用，最多五个，重复和满员都拒绝', () => {
    let order: string[] = [];
    for (const appId of ['music', 'browser', 'cooking', 'gallery', 'schedule']) {
      const next = appendDockApp(order, appId, visibleApps);
      expect(next).not.toBeNull();
      order = next!;
    }
    expect(order).toHaveLength(5);
    expect(appendDockApp(order, 'browser', visibleApps)).toBeNull();
    expect(appendDockApp(order, 'settings', visibleApps)).toBeNull();
    expect(appendDockApp(['music'], 'browser', ['music'])).toBeNull();
    expect(order).toHaveLength(5);
  });

  it('移除后空出的位置可再加入其他应用，底栏允许清空和只剩一款', () => {
    const removed = removeDockApp(DOCK_APPS, 'social');
    expect(removed).toEqual(['wechat', 'settings']);
    expect(removeDockApp(['music'], 'music')).toEqual([]);
    expect(removeDockApp([], 'settings')).toEqual([]);
    expect(appendDockApp(removed, 'music', visibleApps)).toEqual(['wechat', 'settings', 'music']);
  });

  it('已有底栏图标可任意拖拽重排，顺序持久化给 Theme.launcherDockOrder', () => {
    expect(reorderDockApps(['wechat', 'social', 'settings'], 'settings', 'wechat')).toEqual(['settings', 'wechat', 'social']);
    expect(reorderDockApps(['wechat', 'social', 'settings'], 'wechat', 'settings')).toEqual(['social', 'settings', 'wechat']);
    expect(reorderDockApps(['wechat', 'social'], 'wechat', 'wechat')).toBeNull();
    expect(reorderDockApps(['wechat', 'social'], 'missing', 'wechat')).toBeNull();
    expect(reorderDockApps(['wechat'], 'wechat', 'missing')).toBeNull();
  });
});

