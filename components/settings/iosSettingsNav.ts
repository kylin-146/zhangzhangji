import { createContext } from 'react';

/** iOS 风格设置页的二级页面导航：根列表点一行进入详情，左上角返回到根列表。 */
export type IosSettingsNavController = {
  activeTitle: string | null;
  open: (title: string) => void;
  close: () => void;
};

export const IosSettingsNavContext = createContext<IosSettingsNavController | null>(null);

/** 设置分组左侧 29px 彩色图标的色板，按 iOS 系统设置常见类别配色。 */
export const IOS_SETTINGS_TONES: Readonly<Record<string, string>> = {
  '悬浮球设置': 'gray',
  '外观急救': 'orange',
  '备份与恢复': 'blue',
  'API 配置': 'green',
  '对话 API': 'green',
  '识图 API': 'sky',
  '视频理解 API': 'cyan',
  '决策模型': 'amber',
  'API 调用记录': 'gray',
  '视频生成': 'pink',
  '角色卡池模型': 'purple',
  '语音与写歌': 'pink',
  '角色消息': 'teal',
  '扩展连接': 'cyan',
  '应用锁': 'indigo',
  '使用提醒': 'orange',
  '使用统计': 'teal',
};

export const settingsIosTone = (title: string): string => IOS_SETTINGS_TONES[title] || 'gray';
