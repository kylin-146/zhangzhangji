import type { OSTheme } from '../types';

/** 用户提供的「毛绒绒图标」全部 105 张，按压缩包内原编号保存；全部可逐 App 选用。 */
export const PLUSH_ICON_IDS = [
  2, 8, 19, 22, 25, 27, 35, 47, 53, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75,
  76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101,
  102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122,
  123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143,
  144, 145, 146, 147, 148, 149, 150, 151, 152,
] as const;

/** 内置毛绒主题下，每款 App 的默认图标。App 仍可在外观里单独换成任意一张毛绒图。 */
export const DEFAULT_PLUSH_ICON_BY_APP: Readonly<Record<string, number>> = {
  character: 74, memory_palace: 76, wechat: 146, chat: 130, call: 77, companion: 35, group_chat: 73,
  room: 19, cooking: 140, check_phone: 128, desktop_pet: 98, friend_feed: 58, browser: 75, date: 103,
  user: 101, life_record: 131, bank: 79, journal: 67, social: 132, study: 100, game: 78,
  character_card_pool: 107, novel: 104, songwriting: 119, vrworld: 97, schedule: 133, worldbook: 59,
  hot_news: 111, faq: 129, gallery: 63, xhs_free_roam: 150, xhs_stock: 8, appearance: 91, settings: 93,
  guidebook: 99, lifesim: 85, special_moments: 25, music: 47, app_manager: 125, char_creator_dev: 83,
  space_manager: 134, role_chat: 61, wallet: 149, secondhand: 96, city_housing: 92, fanworks: 69,
  xiaoshouji_live: 27, xiaoshouji_dining: 83, forum: 88, meituan: 141, taobao: 64, stickers: 53,
  pixel_farm: 86, hospital: 115, game_hall: 113, wardrobe: 134,
};

const PLUSH_ICON_SET = new Set<number>(PLUSH_ICON_IDS);
export const FALLBACK_PLUSH_ICON_ID = 76;

export const plushIconUrl = (iconId: number | string): string => `plush-icons/${iconId}.webp`;

/** 每款 App 当前用的毛绒图：优先用户为它单独选的，否则用策展好的默认搭配。 */
export const plushIconForApp = (
  theme: Pick<OSTheme, 'launcherPlushIcons'> | undefined,
  appId: string,
): number => {
  const override = Number(theme?.launcherPlushIcons?.[appId]);
  if (PLUSH_ICON_SET.has(override)) return override;
  return DEFAULT_PLUSH_ICON_BY_APP[appId] ?? FALLBACK_PLUSH_ICON_ID;
};

export const setPlushIconForApp = (
  icons: Record<string, number> | undefined,
  appId: string,
  iconId: number,
): Record<string, number> | undefined => {
  if (!PLUSH_ICON_SET.has(iconId)) return icons && Object.keys(icons).length ? { ...icons } : undefined;
  const next = { ...(icons || {}) };
  if (iconId === DEFAULT_PLUSH_ICON_BY_APP[appId]) delete next[appId];
  else next[appId] = iconId;
  return Object.keys(next).length ? next : undefined;
};
