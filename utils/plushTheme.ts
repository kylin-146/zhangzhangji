import type { OSTheme } from '../types';
import { IOS_APPEARANCE, IOS_WALLPAPER } from './iosTheme';

/** 用户提供的花海图，作为独立内置壁纸预设；相对路径随网页子目录和安装包一起工作。 */
export const PLUSH_GARDEN_WALLPAPER = 'wallpapers/plush-garden.webp';

/** 新的初始风格：沿用 iOS 圆角网格主屏与简洁交互，换上调色柔和的花海和毛绒图标。 */
export const PLUSH_APPEARANCE = {
  skin: 'plush',
  desktopVariant: 'plush',
  hue: 145,
  saturation: 42,
  lightness: 43,
  contentColor: '#314c43',
  wallpaper: PLUSH_GARDEN_WALLPAPER,
  darkMode: false,
  desktopClockStyle: 'system',
  nowPlayingWidgetLight: true,
  chatDefaultBubbleStyle: 'default',
  chatBubbleStyle: 'ios',
  chatInputStyle: 'ios',
  chatHeaderStyle: 'minimal',
  chatAvatarShape: 'circle',
  chatMessageSpacing: 'default',
  chatShowTimestamp: 'always',
  chatTimestampPosition: 'top_center',
  chatChromeStyle: 'soft',
  chatBackgroundStyle: 'mesh',
  chatSendButtonStyle: 'circle',
} as const satisfies Partial<OSTheme>;

/** 只把上一版未改过外观的 iOS 晴空出厂主题迁到毛绒花园；自定义过配色、壁纸或图标混搭的保留。 */
export function isUntouchedIosSkyTheme(theme: Partial<OSTheme>): boolean {
  return theme.skin === IOS_APPEARANCE.skin
    && theme.wallpaper === IOS_WALLPAPER
    && theme.hue === IOS_APPEARANCE.hue && theme.saturation === IOS_APPEARANCE.saturation && theme.lightness === IOS_APPEARANCE.lightness
    && theme.contentColor === IOS_APPEARANCE.contentColor
    && theme.launcherIconStyles === undefined;
}
