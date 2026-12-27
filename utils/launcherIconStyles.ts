import type { OSTheme } from '../types';

export type LauncherIconStyle = 'ios' | 'plush' | 'original';

/** 没单独设置时：iOS 皮肤用彩色圆角图标，其他皮肤保留原来的线框图标。 */
export const defaultLauncherIconStyle = (theme: Pick<OSTheme, 'skin'>): LauncherIconStyle =>
  theme.skin === 'plush' ? 'plush' : theme.skin === 'ios' ? 'ios' : 'original';

export const launcherIconStyleFor = (
  theme: Pick<OSTheme, 'skin' | 'launcherIconStyles'>,
  appId: string,
): LauncherIconStyle => theme.launcherIconStyles?.[appId] ?? defaultLauncherIconStyle(theme);

/** 只保存与当前皮肤默认不同的选择，方便换主题后仍保留混搭结果。 */
export const setLauncherIconStyle = (
  theme: Pick<OSTheme, 'skin' | 'launcherIconStyles'>,
  appId: string,
  style: LauncherIconStyle,
): Record<string, LauncherIconStyle> | undefined => {
  const next = { ...(theme.launcherIconStyles || {}) };
  if (style === defaultLauncherIconStyle(theme)) delete next[appId];
  else next[appId] = style;
  return Object.keys(next).length ? next : undefined;
};
