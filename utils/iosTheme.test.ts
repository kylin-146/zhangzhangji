import { describe, expect, it } from 'vitest';
import { IOS_APPEARANCE, IOS_WALLPAPER } from './iosTheme';
import { defaultLauncherIconStyle, launcherIconStyleFor, setLauncherIconStyle } from './launcherIconStyles';

describe('iOS 初始主题', () => {
    it('默认使用 iOS 皮肤、系统蓝和圆角气泡输入栏', () => {
        expect(IOS_APPEARANCE.skin).toBe('ios');
        expect(IOS_APPEARANCE.wallpaper).toBe(IOS_WALLPAPER);
        expect(IOS_APPEARANCE.hue).toBe(211);
        expect(IOS_APPEARANCE.chatBubbleStyle).toBe('ios');
        expect(IOS_APPEARANCE.chatInputStyle).toBe('ios');
        expect(IOS_APPEARANCE.chatAvatarShape).toBe('circle');
        expect(IOS_APPEARANCE.desktopClockStyle).toBe('system');
    });
});

describe('应用图标自由混搭', () => {
    it('毛绒皮肤默认毛绒图标，iOS 皮肤默认彩色圆角图标，其他皮肤默认原版线框', () => {
        expect(defaultLauncherIconStyle({ skin: 'plush' })).toBe('plush');
        expect(defaultLauncherIconStyle({ skin: 'ios' })).toBe('ios');
        expect(defaultLauncherIconStyle({ skin: 'default' })).toBe('original');
        expect(defaultLauncherIconStyle({})).toBe('original');
    });

    it('每款 App 可以单独覆盖；未覆盖的仍跟随皮肤默认', () => {
        const theme = { skin: 'ios' as const, launcherIconStyles: { settings: 'original' as const, music: 'original' as const } };
        expect(launcherIconStyleFor(theme, 'settings')).toBe('original');
        expect(launcherIconStyleFor(theme, 'music')).toBe('original');
        expect(launcherIconStyleFor(theme, 'chat')).toBe('ios');
        expect(launcherIconStyleFor({ skin: 'default', launcherIconStyles: { chat: 'ios' } }, 'chat')).toBe('ios');
    });

    it('与当前默认相同的选择不落存储；显式混搭在切换皮肤后仍保留', () => {
        expect(setLauncherIconStyle({ skin: 'ios' }, 'settings', 'ios')).toBeUndefined();
        expect(setLauncherIconStyle({ skin: 'ios' }, 'settings', 'original')).toEqual({ settings: 'original' });
        const mixed = { settings: 'original' as const };
        expect(setLauncherIconStyle({ skin: 'ios', launcherIconStyles: mixed }, 'settings', 'ios')).toBeUndefined();
        expect(setLauncherIconStyle({ skin: 'default' }, 'chat', 'ios')).toEqual({ chat: 'ios' });
        const kept = setLauncherIconStyle({ skin: 'ios', launcherIconStyles: mixed }, 'music', 'original');
        expect(kept).toEqual({ settings: 'original', music: 'original' });
    });
});
