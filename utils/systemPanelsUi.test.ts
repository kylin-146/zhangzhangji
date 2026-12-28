import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { classifyEdgeGesture, edgeCornerWidth, edgeGestureZone, isLauncherSearchSwipeStart } from './edgeGesture';

const read = (path: string) => readFileSync(path, 'utf8');

describe('全局控制中心与消息通知', () => {
    const phoneShell = read('components/PhoneShell.tsx');
    const edges = read('components/os/SystemEdgePanels.tsx');
    const control = read('components/os/ControlCenterPanel.tsx');
    const notifications = read('components/os/NotificationCenterPanel.tsx');
    const css = read('components/os/systemPanels.css');
    const os = read('context/OSContext.tsx');
    const launcher = read('apps/Launcher.tsx');

    it('挂载在 PhoneShell 顶层，从左右顶栏分区下拉并支持回弹', () => {
        expect(phoneShell).toContain("import SystemEdgePanels from './os/SystemEdgePanels'");
        expect(phoneShell).toContain('<SystemEdgePanels />');
        expect(edges).toContain('Capacitor.isNativePlatform()');
        expect(edges).toContain('classifyEdgeGesture({');
        expect(edges).toContain("target?.closest('button,a[href],input,textarea,select");
        expect(edges).toContain('if (!nextKind) return;');
        expect(edges).toContain("window.addEventListener('pointermove', onPointerMove");
        expect(edges).toContain('const shouldOpen = !cancelled && (distance >= threshold');
        expect(edges).toContain("setOpen(false);");
        expect(css).toContain('backdrop-filter: blur(38px)');
    });

    it('浏览器里整条顶栏左右分区都能下拉', () => {
        expect(edgeGestureZone(32, false)).toEqual({ minY: 0, maxY: 38 });
        expect(classifyEdgeGesture({ clientX: 60, clientY: 12, viewportWidth: 390, statusBottom: 32, native: false })).toBe('notifications');
        expect(classifyEdgeGesture({ clientX: 340, clientY: 12, viewportWidth: 390, statusBottom: 32, native: false })).toBe('control');
    });

    it('原生安装包避开系统占用的物理顶边，只认自家状态栏下方的左右角', () => {
        // Android 的顶边下拉被 SystemUI 先消费。原生包从状态栏下方 10px 起，留 88px 高的角落命中区。
        expect(edgeGestureZone(32, true)).toEqual({ minY: 46, maxY: 134 });
        expect(edgeGestureZone(0, true)).toEqual({ minY: 46, maxY: 134 });
        expect(classifyEdgeGesture({ clientX: 40, clientY: 12, viewportWidth: 390, statusBottom: 32, native: true })).toBeNull();
        expect(classifyEdgeGesture({ clientX: 60, clientY: 60, viewportWidth: 390, statusBottom: 32, native: true })).toBe('notifications');
        expect(classifyEdgeGesture({ clientX: 190, clientY: 60, viewportWidth: 390, statusBottom: 32, native: true })).toBeNull();
        expect(classifyEdgeGesture({ clientX: 340, clientY: 60, viewportWidth: 390, statusBottom: 32, native: true })).toBe('control');
        expect(classifyEdgeGesture({ clientX: 340, clientY: 150, viewportWidth: 390, statusBottom: 32, native: true })).toBeNull();
        expect(edgeCornerWidth(390)).toBeCloseTo(105.3);
    });

    it('桌面上半屏留给控制中心/通知中心，下半屏才触发全局应用搜索', () => {
        const base = { viewportWidth: 390, viewportHeight: 752, statusBottom: 0, native: false, launcher: true };
        expect(classifyEdgeGesture({ ...base, clientX: 60, clientY: 200 })).toBe('notifications');
        expect(classifyEdgeGesture({ ...base, clientX: 200, clientY: 200 })).toBe('control');
        expect(classifyEdgeGesture({ ...base, clientX: 340, clientY: 375 })).toBe('control');
        expect(classifyEdgeGesture({ ...base, clientX: 60, clientY: 376 })).toBeNull();
        expect(classifyEdgeGesture({ ...base, clientX: 60, clientY: 560 })).toBeNull();
        expect(isLauncherSearchSwipeStart(375, 0, 752)).toBe(false);
        expect(isLauncherSearchSwipeStart(376, 0, 752)).toBe(true);
        expect(isLauncherSearchSwipeStart(600, 0, 752)).toBe(true);
        // 原生桌面仍不接物理顶边，但上半屏内不用再局限到角落；下半屏仍留给搜索。
        const nativeBase = { ...base, native: true, statusBottom: 32 };
        expect(classifyEdgeGesture({ ...nativeBase, clientX: 200, clientY: 12 })).toBeNull();
        expect(classifyEdgeGesture({ ...nativeBase, clientX: 200, clientY: 200 })).toBe('control');
        expect(classifyEdgeGesture({ ...nativeBase, clientX: 60, clientY: 500 })).toBeNull();
        expect(launcher).toContain('isLauncherSearchSwipeStart(touch.clientY, bounds.top, bounds.height)');
        expect(edges).toContain('activeAppRef.current === AppID.Launcher');
    });

    it('控制中心有连接组、音乐/亮度音量、功能开关与自定义编辑', () => {
        expect(control).toContain("data-system-control-center");
        expect(control).toContain('cc-connect-card');
        expect(control).toContain('cc-music-card');
        expect(control).toContain('CCVerticalSlider');
        expect(control).toContain('自定义控制中心');
        expect(control).toContain('添加应用 ${app.name}');
        expect(control).toContain('cc-app-search');
        expect(control).toContain('saveControlCenterSettings(next)');
        expect(control).toContain('const { current, playing, togglePlay, nextSong, prevSong } = useMusic();');
        expect(control).toContain('launchApp(item.id)');
    });

    it('通知中心读取全局时间线并支持点击、清空和收起', () => {
        expect(notifications).toContain('data-system-notification-center');
        expect(notifications).toContain('useSyncExternalStore(subscribeSystemNotifications, getSystemNotifications');
        expect(notifications).toContain('markSystemNotificationsRead()');
        expect(notifications).toContain('clearSystemNotifications()');
        expect(notifications).toContain('openApp(AppID.Chat)');
        expect(notifications).toContain('formatSystemNotificationTime');
    });

    it('三条角色消息入口都会写入通知中心，addToast 也保留可回看的提醒', () => {
        expect((os.match(/recordIncomingPhoneMessage\(/g) || []).length).toBe(4); // 1 个定义 + 3 个入口
        expect(os).toContain("dedupeKey: `char:${charId}`");
        expect(os).toContain('pushSystemNotification({');
        expect(os).toContain("kind: 'system', appId: toastAppId, appName: toastAppName, title: toastAppName");
        expect(os).toContain('const lockDevice = () => setIsLocked(true);');
    });
});
