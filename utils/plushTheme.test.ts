import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLUSH_ICON_BY_APP, FALLBACK_PLUSH_ICON_ID, PLUSH_ICON_IDS,
  plushIconForApp, plushIconUrl, setPlushIconForApp,
} from './plushIconPack';
import { IOS_APPEARANCE } from './iosTheme';
import { PLUSH_APPEARANCE, PLUSH_GARDEN_WALLPAPER, isUntouchedIosSkyTheme } from './plushTheme';
import { defaultLauncherIconStyle, setLauncherIconStyle } from './launcherIconStyles';

describe('毛绒花园内置主题', () => {
  it('默认壁纸是随包内置的花海图，图标风格是毛绒', () => {
    expect(PLUSH_APPEARANCE.skin).toBe('plush');
    expect(PLUSH_APPEARANCE.desktopVariant).toBe('plush');
    expect(PLUSH_APPEARANCE.wallpaper).toBe(PLUSH_GARDEN_WALLPAPER);
    expect(PLUSH_GARDEN_WALLPAPER).toBe('wallpapers/plush-garden.webp');
    expect(defaultLauncherIconStyle(PLUSH_APPEARANCE)).toBe('plush');
    expect(existsSync(path.resolve('public', PLUSH_GARDEN_WALLPAPER))).toBe(true);
  });

  it('保留 iOS 晴空预设，且只有未改动的上一版默认外观才自动迁到毛绒花园', () => {
    expect(IOS_APPEARANCE.skin).toBe('ios');
    expect(isUntouchedIosSkyTheme(IOS_APPEARANCE)).toBe(true);
    expect(isUntouchedIosSkyTheme({ ...IOS_APPEARANCE, wallpaper: 'my-photo.jpg' })).toBe(false);
    expect(isUntouchedIosSkyTheme({ ...IOS_APPEARANCE, hue: 100 })).toBe(false);
    // 图标混搭不算换掉出厂配色和壁纸：迁移后保留这些逐 App 覆盖。
    expect(isUntouchedIosSkyTheme({ ...IOS_APPEARANCE, launcherIconStyles: { settings: 'original' } })).toBe(true);
    // 使用过新版的设备之后亲手选回 iOS 晴空时，主题里有标记，刷新也不能被再次迁走。
    expect(isUntouchedIosSkyTheme({ ...IOS_APPEARANCE, plushGardenMigrated: true })).toBe(false);
  });
});

describe('毛绒绒图标内置包', () => {
  it('压缩包中 105 张全部进入内置库，编号唯一且每张都有资源文件', () => {
    expect(PLUSH_ICON_IDS).toHaveLength(105);
    expect(new Set(PLUSH_ICON_IDS).size).toBe(105);
    for (const iconId of PLUSH_ICON_IDS) {
      expect(existsSync(path.resolve('public', plushIconUrl(iconId)))).toBe(true);
    }
  });

  it('每款已登记 App 的默认搭配都来自内置库，没有映射时也有毛绒兜底', () => {
    const valid = new Set<number>(PLUSH_ICON_IDS);
    for (const [appId, iconId] of Object.entries(DEFAULT_PLUSH_ICON_BY_APP)) {
      expect(valid.has(iconId), `${appId} → ${iconId}`).toBe(true);
    }
    expect(plushIconForApp(undefined, 'settings')).toBe(DEFAULT_PLUSH_ICON_BY_APP.settings);
    expect(plushIconForApp(undefined, 'unknown_app')).toBe(FALLBACK_PLUSH_ICON_ID);
  });

  it('每款 App 可单独换任意一张毛绒图；与默认相同则不落存储', () => {
    const custom = setPlushIconForApp(undefined, 'settings', 149);
    expect(custom).toEqual({ settings: 149 });
    expect(plushIconForApp({ launcherPlushIcons: custom }, 'settings')).toBe(149);
    expect(plushIconForApp({ launcherPlushIcons: custom }, 'music')).toBe(DEFAULT_PLUSH_ICON_BY_APP.music);
    expect(setPlushIconForApp(custom, 'settings', DEFAULT_PLUSH_ICON_BY_APP.settings)).toBeUndefined();
    expect(setPlushIconForApp(custom, 'settings', 999999)).toEqual(custom);
    // 非法编号永不渲染成猜出来的路径，而回退到内置默认。
    expect(plushIconForApp({ launcherPlushIcons: { settings: 999999 } }, 'settings')).toBe(DEFAULT_PLUSH_ICON_BY_APP.settings);
  });

  it('毛绒图标是独立风格，可与 iOS、原版逐 App 混搭', () => {
    const theme = { skin: 'ios' as const };
    expect(setLauncherIconStyle(theme, 'music', 'plush')).toEqual({ music: 'plush' });
    expect(setLauncherIconStyle({ ...theme, launcherIconStyles: { music: 'plush' as const } }, 'music', 'ios')).toBeUndefined();
    expect(setLauncherIconStyle({ skin: 'plush' }, 'settings', 'original')).toEqual({ settings: 'original' });
  });
});
