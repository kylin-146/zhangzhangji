import React, { useState } from 'react';
import Launcher from './Launcher';
import DesktopHome from './DesktopHome';
import { useOS } from '../context/OSContext';
import { readDesktopHomeMode, saveDesktopHomeMode, type DesktopHomeMode } from '../utils/desktopHomeConfig';

/**
 * 首屏入口：默认使用新的自由首屏（IndexedDB 配置），仍保留经典网格桌面。
 * 两种模式可以通过自由首屏编辑器的「经典桌面」和经典桌面整理栏的「自由首屏」互相切换。
 */
const HomeScreen: React.FC = () => {
    const { theme } = useOS();
    const [mode, setMode] = useState<DesktopHomeMode>(() => readDesktopHomeMode());

    const switchMode = (next: DesktopHomeMode) => {
        saveDesktopHomeMode(next);
        setMode(next);
    };

    const specialSkin = !!theme.skin && theme.skin !== 'default';
    const classic = mode === 'classic' || specialSkin;

    if (classic) {
        return <Launcher onSwitchToFreeform={specialSkin ? undefined : () => switchMode('freeform')} />;
    }
    return <DesktopHome onSwitchClassic={() => switchMode('classic')} />;
};

export default HomeScreen;
