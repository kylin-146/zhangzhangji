import { describe, expect, it } from 'vitest';
import { IOS_WALLPAPER } from '../iosTheme';
import { sampleWallpaperBackground } from '../../components/share/DesktopDecorationSample';

// 外观预设缩略图曾把渐变壁纸（包括默认的米白壁纸）一律画成淡紫色，和真实外观对不上
describe('sampleWallpaperBackground', () => {
    it('keeps gradient wallpapers as-is', () => {
        expect(sampleWallpaperBackground(IOS_WALLPAPER)).toBe(IOS_WALLPAPER);
        expect(sampleWallpaperBackground('linear-gradient(135deg, #fff, #000)')).toBe('linear-gradient(135deg, #fff, #000)');
    });

    it('wraps image addresses in url()', () => {
        expect(sampleWallpaperBackground('https://example.com/a.png')).toBe('url("https://example.com/a.png") center / cover no-repeat');
        expect(sampleWallpaperBackground('wallpapers/plush-garden.webp')).toBe('url("wallpapers/plush-garden.webp") center / cover no-repeat');
    });

    it('falls back to the default wallpaper when none is set', () => {
        expect(sampleWallpaperBackground(undefined)).toBe(IOS_WALLPAPER);
        expect(sampleWallpaperBackground('')).toBe(IOS_WALLPAPER);
    });
});
