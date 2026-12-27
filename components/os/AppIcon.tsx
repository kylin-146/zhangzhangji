
import React from 'react';
import type { AppConfig, AppID, OSTheme } from '../../types';
import { Icons } from '../../constants';
import { isPaperWallpaper, useOS } from '../../context/OSContext';
import { useBlobRefUrl } from '../../utils/blobRef';
import { getAcnhIcon } from './acnhIcons';
import { preloadApp, waitForAppClick } from './appPreload';
import { isReducedBlurActive } from '../../utils/blurPolicy';
import { customAppIconSrc, customAppInitial } from '../customApps/CustomAppIcon';
import { APP_ICON_LABEL_GAP_REM, APP_ICON_SIZE_REM } from '../../utils/appIconMetrics';
import { defaultLauncherIconStyle } from '../../utils/launcherIconStyles';
import { plushIconForApp, plushIconUrl } from '../../utils/plushIconPack';

interface AppIconProps {
  app: AppConfig;
  onClick: (id: AppID) => void;
  size?: 'sm' | 'md' | 'lg';
  hideLabel?: boolean;
  variant?: 'default' | 'minimal' | 'dock';
  contentColorOverride?: string;
  /** 自定义 App 的包图标（可能是空串）。传了就不用内置图标，没有可用的图时显示名字首字。 */
  customAppIcon?: string;
  /** 给只有图标、没有可见文字的入口提供的无障碍名称。 */
  ariaLabel?: string;
}

// 动森（NookPhone）风格瓦片配色 —— 直接用 animal-island-ui 的应用色板（精确 hex）。
const NOOK_TILE_COLORS: Record<string, string> = {
  indigo: '#889DF0', violet: '#B77DEE', purple: '#B77DEE', fuchsia: '#F8A6B2',
  pink: '#F8A6B2', rose: '#FC736D', red: '#FC736D', orange: '#E59266',
  amber: '#F7CD67', lime: '#D1DA49', green: '#8AC68A', emerald: '#82D5BB',
  cyan: '#82D5BB', blue: '#889DF0', slate: '#9A835A',
};

// iOS 图标用饱满的彩色渐变底；按 App 配置里的颜色名取色，没登记的沿用系统灰。
const IOS_ICON_GRADIENTS: Record<string, readonly [string, string]> = {
  indigo: ['#6f7bff', '#3d46c9'], violet: ['#b17bff', '#7645d8'], purple: ['#d171f2', '#8a42c7'],
  fuchsia: ['#ff64b4', '#c83378'], pink: ['#ff7da1', '#db416e'], rose: ['#ff6c7d', '#cb3f59'],
  red: ['#ff6961', '#d63838'], orange: ['#ffb34d', '#e67615'], amber: ['#ffd54f', '#e59b00'],
  yellow: ['#ffe45c', '#d4aa00'], lime: ['#b8e85b', '#6ea51f'], green: ['#68df79', '#26a64b'],
  emerald: ['#51deb2', '#0ca17b'], cyan: ['#63dff2', '#079cbd'], sky: ['#6bc6ff', '#2589d9'],
  blue: ['#5ab1ff', '#1769e0'], slate: ['#a7afbd', '#697386'],
};

export function iconAppearance(theme: OSTheme, reducedBlur: boolean) {
  const isNook = theme.skin === 'animalcrossing';
  const isIOS = theme.skin === 'ios' || theme.skin === 'plush';
  return {
    isNook,
    isIOS,
    isPlush: theme.skin === 'plush',
    isPaperDesktop: !isNook && !isIOS && theme.skin !== 'mobilegame' && theme.skin !== 'tamagotchi' && isPaperWallpaper(theme.wallpaper),
    iconStyles: theme.launcherIconStyles,
    defaultIconStyle: defaultLauncherIconStyle(theme),
    plushIcons: theme.launcherPlushIcons,
    contentColor: isNook ? '#725d42' : (theme.contentColor || '#ffffff'),
    preserveCustomIconOutlines: theme.preserveCustomIconOutlines === true,
    reducedBlur,
  };
}

export type IconAppearance = ReturnType<typeof iconAppearance>;

/**
 * 图标下面那一行名字。桌面上自定义 App 组件下面的名字（components/launcher/widgets/CustomAppWidget.tsx）也用它，
 * 字体、字号、颜色、阴影、截断和图标的名字完全一样。
 */
export function AppIconLabel({ name, appearance, size = 'md', contentColor, className = '' }: {
  name: string;
  appearance: Pick<IconAppearance, 'isNook' | 'isPaperDesktop' | 'isIOS'>;
  size?: 'sm' | 'md' | 'lg';
  contentColor: string;
  className?: string;
}) {
  const text = appearance.isNook
    ? `${size === 'sm' ? 'text-[9px] tracking-wide' : 'text-[10.5px] tracking-wide'} font-bold`
    : appearance.isIOS
      ? `${size === 'sm' ? 'text-[9px]' : 'text-[11px]'} font-medium tracking-[0.01em]`
      : `${size === 'sm' ? 'text-[8.5px]' : 'text-[10px]'} ${appearance.isPaperDesktop ? 'tracking-[0.08em] font-semibold opacity-75' : 'tracking-widest font-bold uppercase opacity-80 text-shadow-md'} transition-opacity`;
  const lightLabel = contentColor.trim().toLowerCase() === '#ffffff';
  return <span className={`${text} max-w-full truncate ${className}`} style={{ color: contentColor, ...(appearance.isIOS && lightLabel ? { textShadow: '0 1px 3px rgba(8,18,50,.55)' } : {}) }}>{name}</span>;
}

/** 图标方块的边长，和桌面上 App 组件下面名字的位置同一个来源（utils/appIconMetrics.ts）。 */
const iconBoxStyle = (size: 'sm' | 'md' | 'lg'): React.CSSProperties => ({ width: `${APP_ICON_SIZE_REM[size]}rem`, height: `${APP_ICON_SIZE_REM[size]}rem` });
const ICON_BUTTON_STYLE: React.CSSProperties = { WebkitTapHighlightColor: 'transparent', gap: `${APP_ICON_LABEL_GAP_REM}rem` };

// 网格和底栏由桌面统一读外观。图标本身不订阅整个 OS，消息、时钟等变化就不会唤醒每个图标。
export const AppIconView = React.memo(({ app, onClick, size = 'md', hideLabel = false, variant = 'default', contentColorOverride, customAppIcon, customIcon, appearance, inactive, ariaLabel }: AppIconProps & {
  customIcon?: string;
  appearance: IconAppearance;
  inactive?: boolean;
}) => {
  const { isNook, isPaperDesktop, reducedBlur } = appearance;
  const IconComponent = Icons[app.icon] || Icons.Settings;
  const isCustomApp = customAppIcon !== undefined;
  const packageIconUrl = isCustomApp ? customAppIconSrc(customAppIcon) : undefined;
  const customIconUrl = useBlobRefUrl(isNook || packageIconUrl ? undefined : customIcon);
  const initial = isCustomApp && !packageIconUrl
    ? <span className="w-full h-full flex items-center justify-center text-[1.5rem] font-bold leading-none">{customAppInitial(app.name)}</span>
    : null;
  const preserveCustomOutline = !!customIconUrl && appearance.preserveCustomIconOutlines;
  const iconStyle = appearance.iconStyles?.[app.id] ?? appearance.defaultIconStyle ?? (appearance.isIOS ? 'ios' : 'original');
  const iosIcon = !preserveCustomOutline && iconStyle === 'ios';
  const plushIcon = !preserveCustomOutline && iconStyle === 'plush';
  const plushIconSrc = plushIcon ? plushIconUrl(plushIconForApp({ launcherPlushIcons: appearance.plushIcons }, app.id)) : undefined;
  const iosGradient = IOS_ICON_GRADIENTS[app.color] || IOS_ICON_GRADIENTS.slate;
  // 动森皮肤下标签用深棕色，其余优先采用宿主皮肤传入的 contentColorOverride，其次沿用主题 contentColor。
  const contentColor = contentColorOverride ?? appearance.contentColor;

  const handlePointerDown = () => {
    if (!inactive && !waitForAppClick()) preloadApp(app.id);
  };
  const handleClick = () => {
    if (inactive) return;
    if (waitForAppClick()) preloadApp(app.id);
    onClick(app.id);
  };

  // 动森彩蛋模式：整机统一 NookPhone 外观，连用户自定义图标也一并盖掉。
  if (isNook) {
    const tileColor = NOOK_TILE_COLORS[app.color] || NOOK_TILE_COLORS.slate;
    return (
      <button
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        className="flex flex-col items-center group relative active:scale-95 transition-transform duration-200"
        style={ICON_BUTTON_STYLE}
      >
        {/* NookPhone 圆角方块瓦片：纯平面，无边框/无阴影/无高光（对齐参考图） */}
        <div
          className="relative flex items-center justify-center overflow-hidden"
          style={{ ...iconBoxStyle(size), backgroundColor: tileColor, borderRadius: '34%' }}
        >
          {packageIconUrl
            ? <img src={packageIconUrl} alt="" className="w-full h-full object-cover pointer-events-none" />
            : (
              <div className="w-[78%] h-[78%] relative" style={initial ? { color: '#FFF8E7' } : undefined}>
                {initial ?? getAcnhIcon(app.id)}
              </div>
            )}
        </div>
        {!hideLabel && (
          <AppIconLabel name={app.name} appearance={appearance} size={size} contentColor={contentColor} className={variant === 'dock' ? 'hidden' : 'block'} />
        )}
      </button>
    );
  }

  return (
    <button
      aria-label={ariaLabel}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      className="flex flex-col items-center group relative active:scale-95 transition-transform duration-200"
      style={ICON_BUTTON_STYLE}
    >
      {/* #409 的“保留透明图标原轮廓”改为可选；默认继续使用原来的系统圆角底框。 */}
      <div
        className={`relative flex items-center justify-center ${preserveCustomOutline ? '' : plushIcon ? `
          overflow-hidden transition-transform duration-200 group-hover:-translate-y-0.5
        ` : iosIcon ? `
          overflow-hidden transition-transform duration-200 group-hover:-translate-y-0.5
        ` : isPaperDesktop ? `
          rounded-[1.1rem] border
          transition-[transform,background-color,box-shadow] duration-200
          group-hover:-translate-y-0.5
        ` : `
        bg-white/40 rounded-[1.125rem]
        border border-white/35
        shadow-[0_4px_12px_rgba(0,0,0,0.16)]
        group-hover:bg-white/50 group-hover:border-white/50
      `}`}
        style={!preserveCustomOutline && plushIcon ? {
          ...iconBoxStyle(size),
          borderRadius: '24%',
          background: '#f7f1eb',
          boxShadow: '0 7px 16px rgba(55,77,59,.20), inset 0 1px 0 rgba(255,255,255,.32)',
        } : !preserveCustomOutline && iosIcon ? {
          ...iconBoxStyle(size),
          background: `linear-gradient(145deg, ${iosGradient[0]} 0%, ${iosGradient[1]} 100%)`,
          borderRadius: '22.5%',
          boxShadow: '0 7px 16px rgba(10,20,60,.24), inset 0 1px 0 rgba(255,255,255,.22)',
        } : !preserveCustomOutline && isPaperDesktop ? {
          ...iconBoxStyle(size),
          background: 'rgba(224,221,215,0.42)',
          borderColor: 'rgba(91,72,51,0.075)',
          boxShadow: '0 4px 12px rgba(91,72,51,0.055)',
        } : iconBoxStyle(size)}
      >

        {/* 图标里的图都不接触摸：手指按到的是外面的按钮，长按才会进整理模式，而不是弹出系统的图片菜单。 */}
        {packageIconUrl ? (
            <img src={packageIconUrl} className="w-full h-full object-cover rounded-[1.2rem] pointer-events-none" alt={app.name} loading="lazy" />
        ) : customIconUrl ? (
            <img
              src={customIconUrl}
              className={`pointer-events-none w-full h-full ${preserveCustomOutline ? 'object-contain' : 'object-cover rounded-[1.2rem]'}`}
              alt={app.name}
              loading="lazy"
            />
        ) : plushIconSrc ? (
            <img
              src={plushIconSrc}
              className="w-full h-full object-cover pointer-events-none select-none"
              alt={app.name}
              draggable={false}
              loading="lazy"
            />
        ) : (
            <div 
                className={iosIcon
                  ? 'relative w-[53%] h-[53%] opacity-100 drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)]'
                  : isPaperDesktop
                  ? 'w-[47%] h-[47%] opacity-80'
                  : reducedBlur
                    ? 'w-[50%] h-[50%] opacity-90'
                    : 'w-[50%] h-[50%] drop-shadow-[0_2px_5px_rgba(0,0,0,0.3)] opacity-90'}
                style={{ color: iosIcon ? '#ffffff' : contentColor }}
            >
                 {initial ?? <IconComponent className="w-full h-full" />}
            </div>
        )}
      </div>
      
      {!hideLabel && (
        <AppIconLabel name={app.name} appearance={appearance} size={size} contentColor={contentColor} className={variant === 'dock' ? 'hidden' : 'block'} />
      )}
    </button>
  );
});

// 其它皮肤的抽屉仍可以单独使用 AppIcon。
const AppIcon = React.memo((props: AppIconProps) => {
  const { customIcons, theme } = useOS();
  return <AppIconView {...props} customIcon={customIcons[props.app.id]} appearance={iconAppearance(theme, isReducedBlurActive())} />;
});

export default AppIcon;
