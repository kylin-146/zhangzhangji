/** 鼠标拖动超过这个距离才视为滑动，避免把普通点按和轻微抖动当成手势。 */
export const TEST_MOUSE_DRAG_START_PX = 12;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1', '0.0.0.0']);

function isLoopbackHostname(hostname: string): boolean {
    const host = hostname.toLowerCase();
    return LOOPBACK_HOSTS.has(host) || host.endsWith('.localhost') || /^127(?:\.\d{1,3}){3}$/.test(host);
}

/**
 * 只在本地测试链接启用鼠标触控手势：Vite 开发服务，或回环地址上的本地构建（如 vite preview）。
 * 正式域名、原生 App 的 capacitor://localhost 不启用；手机等粗指针设备也不启用。
 */
export function isMouseGestureTestLink(
    locationLike: Pick<Location, 'hostname' | 'protocol'>,
    dev: boolean,
): boolean {
    if (locationLike.protocol === 'capacitor:' || locationLike.protocol === 'file:') return false;
    return dev || isLoopbackHostname(locationLike.hostname);
}

/** 横向为主、超过起步距离才接管，纵向滚动和普通点击仍走原逻辑。 */
export function isHorizontalTestSwipe(dx: number, dy: number): boolean {
    return Math.abs(dx) >= TEST_MOUSE_DRAG_START_PX && Math.abs(dx) > Math.abs(dy) * 1.2;
}
