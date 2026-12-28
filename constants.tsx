import React from 'react';
import SpaceManagerIcon from './components/os/SpaceManagerIcon';
import { AppConfig, AppID } from './types';
import { packageHas } from './utils/iosPackage';
import {
  At,
  PawPrint,
  UserCircle,
  IdentificationCard,
  ChatTeardrop,
  ChatsCircle,
  UsersThree,
  GearSix,
  Images,
  PaintBrush,
  Palette,
  Heart,
  BookOpenText,
  SealCheck,
  House,
  DeviceMobileCamera,
  Fire,
  Books,
  Question,
  GameController,
  DiceFive,
  Globe,
  PenNib,
  PiggyBank,
  Wallet,
  Compass,
  Camera,
  Sparkle,
  GlobeSimple,
  MusicNotes,
  PhoneCall,
  Crosshair,
  Smiley,
  Brain,
  Notebook,
  Plugs,
  Newspaper,
  Planet,
  Wrench,
  HouseLine,
  SquaresFour,
  Leaf,
  Storefront,
  CookingPot,
  ForkKnife,
  ShoppingBag,
  Plant,
  TShirt,
} from '@phosphor-icons/react';

// SVG 图标库 - Phosphor Icons
export const Icons: Record<string, React.FC<{ className?: string }>> = {
  Character: ({ className }) => <UserCircle className={className} weight="regular" />,
  User: ({ className }) => <IdentificationCard className={className} weight="regular" />,
  Chat: ({ className }) => <ChatTeardrop className={className} weight="regular" />,
  GroupChat: ({ className }) => <UsersThree className={className} weight="regular" />,
  Settings: ({ className }) => <GearSix className={className} weight="regular" />,
  Gallery: ({ className }) => <Images className={className} weight="regular" />,
  SpaceManager: SpaceManagerIcon,
  ThemeMaker: ({ className }) => <PaintBrush className={className} weight="regular" />,
  Appearance: ({ className }) => <Palette className={className} weight="regular" />,
  Date: ({ className }) => <Heart className={className} weight="regular" />,
  Journal: ({ className }) => <BookOpenText className={className} weight="regular" />,
  Schedule: ({ className }) => <SealCheck className={className} weight="regular" />,
  Room: ({ className }) => <House className={className} weight="regular" />,
  Cooking: ({ className }) => <CookingPot className={className} weight="regular" />,
  CheckPhone: ({ className }) => <DeviceMobileCamera className={className} weight="regular" />,
  DesktopPet: ({ className }) => <PawPrint className={className} weight="regular" />,
  FriendFeed: ({ className }) => <At className={className} weight="regular" />,
  Forum: ({ className }) => <ChatsCircle className={className} weight="regular" />,
  Social: ({ className }) => <Fire className={className} weight="regular" />,
  Study: ({ className }) => <Books className={className} weight="regular" />,
  FAQ: ({ className }) => <Question className={className} weight="regular" />,
  Game: ({ className }) => <GameController className={className} weight="regular" />,
  GameHall: ({ className }) => <DiceFive className={className} weight="regular" />,
  CharacterCardPool: ({ className }) => <IdentificationCard className={className} weight="regular" />,
  Worldbook: ({ className }) => <Globe className={className} weight="regular" />,
  Novel: ({ className }) => <PenNib className={className} weight="regular" />,
  Bank: ({ className }) => <PiggyBank className={className} weight="regular" />,
  XhsFreeRoam: ({ className }) => <Compass className={className} weight="regular" />,
  XhsStock: ({ className }) => <Camera className={className} weight="regular" />,
  SpecialMoments: ({ className }) => <Sparkle className={className} weight="regular" />,
  Browser: ({ className }) => <GlobeSimple className={className} weight="regular" />,
  Songwriting: ({ className }) => <MusicNotes className={className} weight="regular" />,
  Music: ({ className }) => <MusicNotes className={className} weight="regular" />,
  Call: ({ className }) => <PhoneCall className={className} weight="regular" />,
  Companion: ({ className }) => <Compass className={className} weight="regular" />,
  Guidebook: ({ className }) => <Crosshair className={className} weight="regular" />,
  LifeSim: ({ className }) => <Smiley className={className} weight="regular" />,
  MemoryPalace: ({ className }) => <Brain className={className} weight="regular" />,
  Handbook: ({ className }) => <Notebook className={className} weight="regular" />,
  QQBridge: ({ className }) => <Plugs className={className} weight="regular" />,
  HotNews: ({ className }) => <Newspaper className={className} weight="regular" />,
  VRWorld: ({ className }) => <Planet className={className} weight="regular" />,
  CharCreatorDev: ({ className }) => <Wrench className={className} weight="regular" />,
  WorldHome: ({ className }) => <HouseLine className={className} weight="regular" />,
  AppManager: ({ className }) => <SquaresFour className={className} weight="regular" />,
  LifeRecord: ({ className }) => <Leaf className={className} weight="regular" />,
  Wallet: ({ className }) => <Wallet className={className} weight="regular" />,
  Relationships: ({ className }) => <UsersThree className={className} weight="regular" />,
  Secondhand: ({ className }) => <Storefront className={className} weight="regular" />,
  CityHousing: ({ className }) => <HouseLine className={className} weight="regular" />,
  Fanworks: ({ className }) => <PenNib className={className} weight="regular" />,
  Meituan: ({ className }) => <ForkKnife className={className} weight="regular" />,
  Taobao: ({ className }) => <ShoppingBag className={className} weight="regular" />,
  Stickers: ({ className }) => <Smiley className={className} weight="regular" />,
  Farm: ({ className }) => <Plant className={className} weight="regular" />,
  Wardrobe: ({ className }) => <TShirt className={className} weight="regular" />,
  Hospital: ({ className }) => <svg viewBox="0 0 24 24" className={className} aria-hidden="true"><rect width="24" height="24" rx="6" fill="#0EA5E9" /><rect x="5" y="7" width="14" height="13" rx="2" fill="#fff" /><rect x="10.4" y="9.2" width="3.2" height="8.2" rx="1" fill="#0EA5E9" /><rect x="7.9" y="11.7" width="8.2" height="3.2" rx="1" fill="#0EA5E9" /><rect x="8.5" y="4.3" width="7" height="3.2" rx="1.2" fill="#fff" /></svg>,
  Alipay: ({ className }) => <svg viewBox="0 0 24 24" className={className} aria-hidden="true"><rect width="24" height="24" rx="6" fill="#1677FF" /><text x="12" y="17.2" textAnchor="middle" fontSize="15" fontWeight="800" fontFamily="'Microsoft YaHei','PingFang SC',sans-serif" fill="#fff">支</text></svg>,
  Bilibili: ({ className }) => <svg viewBox="0 0 24 24" className={className} aria-hidden="true"><rect width="24" height="24" rx="6" fill="#FB7299" /><rect x="4" y="7.2" width="16" height="12" rx="3.8" fill="#fff" /><path d="M8.2 4.3l2.8 2.9M15.8 4.3L13 7.2" stroke="#fff" strokeWidth="2" strokeLinecap="round" /><circle cx="9.2" cy="13" r="1.15" fill="#FB7299" /><circle cx="14.8" cy="13" r="1.15" fill="#FB7299" /><path d="M9 16.7c1.7 1.2 4.3 1.2 6 0" stroke="#FB7299" strokeWidth="1.5" strokeLinecap="round" fill="none" /></svg>,
};

export const INSTALLED_APPS: AppConfig[] = [
  { id: AppID.Character, name: '塑灵', icon: 'Character', color: 'indigo' },
  { id: AppID.MemoryPalace, name: '思链', icon: 'MemoryPalace', color: 'violet' },
  { id: AppID.WeChat, name: '微信', icon: 'Chat', color: 'green' },
  { id: AppID.Chat, name: 'Message', icon: 'Chat', color: 'green' },
  { id: AppID.Call, name: '电话', icon: 'Call', color: 'emerald' },
  { id: AppID.Companion, name: '同行', icon: 'Companion', color: 'emerald' },
  { id: AppID.GroupChat, name: '群聊', icon: 'GroupChat', color: 'violet' },
  { id: AppID.Room, name: '小小窝', icon: 'Room', color: 'rose' },
  { id: AppID.Cooking, name: '-伴餐链路', icon: 'Cooking', color: 'orange' },
  // 家园不再做独立桌面图标，改从「小小窝 · 像素家园」里进入（openApp(AppID.WorldHome) 仍可渲染）
  // { id: AppID.WorldHome, name: '家园', icon: 'WorldHome', color: 'emerald' },
  { id: AppID.CheckPhone, name: '信号寻回', icon: 'CheckPhone', color: 'slate' },
  { id: AppID.DesktopPet, name: '随行桌宠', icon: 'DesktopPet', color: 'amber' },
  { id: AppID.FriendFeed, name: '微博', icon: 'FriendFeed', color: 'orange' },
  { id: AppID.Browser, name: '浏览器', icon: 'Browser', color: 'blue' },
  { id: AppID.Date, name: '见面', icon: 'Date', color: 'pink' },
  { id: AppID.User, name: '档案', icon: 'User', color: 'blue' },
  { id: AppID.LifeRecord, name: '生活记录', icon: 'LifeRecord', color: 'emerald' },
  { id: AppID.Bank, name: '存钱罐', icon: 'Bank', color: 'lime' }, // Hidden
  { id: AppID.Journal, name: '交换日记', icon: 'Journal', color: 'amber' },
  // { id: AppID.Handbook, name: '手账', icon: 'Handbook', color: 'fuchsia' }, // Hidden temporarily, pending update
  { id: AppID.Social, name: 'Spark', icon: 'Social', color: 'red' },
  { id: AppID.Study, name: '自习室', icon: 'Study', color: 'emerald' },
  { id: AppID.Game, name: 'TRPG', icon: 'Game', color: 'orange' },
  { id: AppID.CharacterCardPool, name: '角色卡池', icon: 'CharacterCardPool', color: 'violet' },
  { id: AppID.Novel, name: '晋江文学城', icon: 'Novel', color: 'amber' },
  { id: AppID.Songwriting, name: '写歌', icon: 'Songwriting', color: 'fuchsia' },
  { id: AppID.VRWorld, name: '彼方', icon: 'VRWorld', color: 'indigo' },
  { id: AppID.Schedule, name: '时光契约', icon: 'Schedule', color: 'cyan' },
  { id: AppID.Worldbook, name: '世界书', icon: 'Worldbook', color: 'indigo' },
  { id: AppID.HotNews, name: '热点', icon: 'HotNews', color: 'red' },
  { id: AppID.FAQ, name: '使用帮助', icon: 'FAQ', color: 'indigo' },
  { id: AppID.Gallery, name: '相册', icon: 'Gallery', color: 'orange' },
  // iOS 包不带小红书，两个 App 不进桌面（docs/ios-package.md）；openApp 里另有一道闸。
  ...(packageHas('xiaohongshu') ? [
    { id: AppID.XhsFreeRoam, name: '自由活动', icon: 'XhsFreeRoam', color: 'rose' },
    { id: AppID.XhsStock, name: '小红书图库', icon: 'XhsStock', color: 'red' },
  ] : []),
  { id: AppID.Appearance, name: '外观', icon: 'Appearance', color: 'slate' },
  { id: AppID.Settings, name: '设置', icon: 'Settings', color: 'slate' },
  { id: AppID.Guidebook, name: '攻略本', icon: 'Guidebook', color: 'slate' },
  { id: AppID.LifeSim, name: '都市人生', icon: 'LifeSim', color: 'purple' },
  { id: AppID.SpecialMoments, name: '特别时光', icon: 'SpecialMoments', color: 'pink' },
  { id: AppID.Music, name: '音乐', icon: 'Music', color: 'rose' },
  // 新 App 接在末尾：没整理过、也没存过图标顺序的桌面按这份顺序排，插在中间会让后面的图标全挪一格
  { id: AppID.AppManager, name: '应用管理', icon: 'AppManager', color: 'slate' },
  { id: AppID.CharCreatorDev, name: '捏脸·开发', icon: 'CharCreatorDev', color: 'amber' }, // 仅开发模式显示（Launcher 过滤）
  { id: AppID.SpaceManager, name: '空间管家', icon: 'SpaceManager', color: 'violet' },
  { id: AppID.RoleChat, name: '角色私聊', icon: 'GroupChat', color: 'indigo' },
  { id: AppID.Wallet, name: '支付宝', icon: 'Alipay', color: 'blue' },
  // 人物关系不再单独占桌面图标，改从「神经链接」列表页右上角进入（openApp(AppID.Relationships) 仍可渲染）。
  { id: AppID.Secondhand, name: '二手商店', icon: 'Secondhand', color: 'amber' },
  { id: AppID.CityHousing, name: '58同城', icon: 'CityHousing', color: 'orange' },
  { id: AppID.Fanworks, name: '同人创作', icon: 'Fanworks', color: 'rose' },
  { id: AppID.XiaoshoujiLive, name: '哔哩哔哩', icon: 'Bilibili', color: 'pink' },
  { id: AppID.XiaoshoujiDining, name: '一起吃饭', icon: 'Room', color: 'amber' },
  { id: AppID.Forum, name: '论坛', icon: 'Forum', color: 'indigo' },
  { id: AppID.Meituan, name: '美团外卖', icon: 'Meituan', color: 'yellow' },
  { id: AppID.Taobao, name: '淘宝', icon: 'Taobao', color: 'orange' },
  { id: AppID.Stickers, name: '表情包', icon: 'Stickers', color: 'pink' },
  { id: AppID.Farm, name: '像素农场', icon: 'Farm', color: 'green' },
  { id: AppID.Hospital, name: '医院', icon: 'Hospital', color: 'sky' },
  { id: AppID.GameHall, name: '游戏大厅', icon: 'GameHall', color: 'violet' },
  { id: AppID.Wardrobe, name: '衣柜', icon: 'Wardrobe', color: 'rose' },
  // { id: AppID.QQBridge, name: 'QQ 桥', icon: 'QQBridge', color: 'sky' }, // Hidden temporarily
];

/**
 * 这份构建能不能进这个 App。iOS 包不带的 App 不只是桌面上没图标：快捷导航、旧数据或别处直接打开也不进去
 * （docs/ios-package.md）。OSContext 的 openApp 用它拦。
 */
export const isAppInPackage = (appId: AppID): boolean => {
  if (appId === AppID.XhsFreeRoam || appId === AppID.XhsStock) return packageHas('xiaohongshu');
  return true;
};

/** 只在开发模式显示的 App：桌面（apps/Launcher.tsx）在开发模式外隐藏它们。 */
export const DEV_ONLY_APP_IDS: ReadonlySet<string> = new Set([AppID.CharCreatorDev]);

/**
 * 桌面模板组件的 open 能填的 App：已安装、且不是开发用的。组件库导入、协同安装、制作提示词和渲染时的点击都用这一份。
 * 开发用的 App 不放进来，因为模板会随外观预设分享给别人，那边多半没开开发模式，桌面上也看不到这个 App。
 */
export const LAUNCHER_WIDGET_ALLOWED_APPS: readonly string[] = INSTALLED_APPS
  .filter(app => !DEV_ONLY_APP_IDS.has(app.id))
  .map(app => app.id);

// 桌面上没有图标、但仍能从别处进去的 App。使用统计要靠这份补上中文名——
// 只查 INSTALLED_APPS 的话这些 App 会被静默漏掉（比如「家园」是从小小窝进的）。
export const HIDDEN_APP_NAMES: Partial<Record<AppID, string>> = {
  [AppID.WorldHome]: '家园',
  [AppID.CustomApp]: '自定义 App',
  [AppID.Relationships]: '人物关系',
};

/** 未自定义过底栏时的出厂三款应用；之后底栏成员由主题的 launcherDockOrder 决定（0–5 款）。 */
export const DOCK_APPS = [AppID.WeChat, AppID.Social, AppID.Settings];

/** 已并入微信：仍可由微信或通知打开，但桌面不再重复显示旧入口。 */
export const LAUNCHER_HIDDEN_APP_IDS: ReadonlySet<string> = new Set([AppID.Chat, AppID.GroupChat, AppID.RoleChat]);
