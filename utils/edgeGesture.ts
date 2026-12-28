/**
 * 全局下拉面板的命中区。独立成纯函数，方便锁住 Android 上“不要和系统顶边抢手势”的规则。
 */
export type SystemPanelKind = 'control' | 'notifications';

export interface EdgeGestureZone {
    minY: number;
    maxY: number;
}

/**
 * 浏览器里可以贴着网页顶边走（手机浏览器自己的下拉刷新另说）；
 * 原生安装包的物理顶边属于 Android/iOS 系统，普通 App 抢不到，所以命中区下移到
 * 我们自己的顶栏下面一点，横向只留左右两个角，避免拦截页面正常滚动和顶栏按钮。
 */
export function edgeGestureZone(statusBottom: number, native: boolean): EdgeGestureZone {
    const safeBottom = Number.isFinite(statusBottom) ? Math.max(0, statusBottom) : 0;
    if (native) {
        const minY = Math.round(Math.max(46, safeBottom + 10));
        return { minY, maxY: Math.min(210, minY + 88) };
    }
    return { minY: 0, maxY: Math.max(38, Math.min(90, safeBottom > 0 ? safeBottom + 6 : 38)) };
}

export function edgeCornerWidth(viewportWidth: number): number {
    const width = Number.isFinite(viewportWidth) ? Math.max(0, viewportWidth) : 0;
    return Math.max(72, Math.min(122, width * 0.27));
}

/**
 * 返回 null 表示这次触摸不属于面板手势，必须原样留给当前 App（按钮、滚动、输入框等）。
 */
export function classifyEdgeGesture(input: {
    clientX: number;
    clientY: number;
    viewportWidth: number;
    statusBottom: number;
    native: boolean;
}): SystemPanelKind | null {
    const { clientX, clientY, viewportWidth, statusBottom, native } = input;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY) || !Number.isFinite(viewportWidth)) return null;
    const zone = edgeGestureZone(statusBottom, native);
    if (clientY < zone.minY || clientY > zone.maxY) return null;
    if (clientX < 0 || clientX > viewportWidth) return null;
    if (native) {
        const corner = edgeCornerWidth(viewportWidth);
        if (clientX <= corner) return 'notifications';
        if (clientX >= viewportWidth - corner) return 'control';
        return null;
    }
    return clientX < viewportWidth / 2 ? 'notifications' : 'control';
}
