import type { OSTheme } from '../types';

/**
 * 初始 iOS 风格：晴空蓝紫壁纸、白色图标文字和系统蓝强调色。
 * 浅色纸感仍作为独立风格保留，旧存档只有在没有任何皮肤选择时才迁移。
 */
export const IOS_WALLPAPER = [
  'radial-gradient(82% 62% at 12% 5%, rgba(126,201,255,.94) 0%, rgba(126,201,255,0) 60%)',
  'radial-gradient(78% 66% at 96% 23%, rgba(255,142,180,.86) 0%, rgba(255,142,180,0) 58%)',
  'radial-gradient(95% 72% at 58% 101%, rgba(128,104,255,.92) 0%, rgba(128,104,255,0) 62%)',
  'linear-gradient(155deg, #214eaf 0%, #4f72d8 33%, #8a67d8 63%, #c873b2 100%)',
].join(', ');

export const IOS_APPEARANCE = {
  skin: 'ios',
  desktopVariant: 'ios',
  hue: 211,
  saturation: 100,
  lightness: 50,
  contentColor: '#ffffff',
  wallpaper: IOS_WALLPAPER,
  darkMode: false,
  desktopClockStyle: 'system',
  nowPlayingWidgetLight: false,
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

