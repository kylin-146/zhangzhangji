import { useEffect, useRef, useState, type RefObject } from 'react';

interface PullToRefreshOptions {
    /** 这些元素上的触摸不参与下拉刷新；默认只排除输入控件和弹窗。 */
    ignoreSelector?: string;
    /** 下拉到该距离（松手前）触发刷新。屏幕上的指示距离是手指位移的一半。 */
    threshold?: number;
    maxDistance?: number;
}

/**
 * 列表顶部的下拉刷新。触摸从列表卡片或空白处开始都可触发；横向滑动和向上滚动不拦截。
 * 只负责测量位移并触发回调，视觉指示交给调用方渲染。
 */
export function usePullToRefresh(
    scroller: RefObject<HTMLElement | null>,
    enabled: boolean,
    refresh: () => void | Promise<void>,
    options: PullToRefreshOptions = {},
): number {
    const [distance, setDistance] = useState(0);
    const callback = useRef(refresh);
    callback.current = refresh;
    const ignoreSelector = options.ignoreSelector ?? 'input,textarea,select,[role="dialog"]';
    const threshold = options.threshold ?? 42;
    const maxDistance = options.maxDistance ?? 64;

    useEffect(() => {
        const node = scroller.current;
        if (!node || !enabled) { setDistance(0); return; }
        let start: { x: number; y: number } | undefined;
        let delta = 0;
        const cancel = () => { start = undefined; delta = 0; setDistance(0); };
        const begin = (event: TouchEvent) => {
            cancel();
            if (event.touches.length !== 1 || node.scrollTop > 0) return;
            if ((event.target as Element).closest(ignoreSelector)) return;
            start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
        };
        const move = (event: TouchEvent) => {
            if (!start) return;
            if (event.touches.length !== 1 || node.scrollTop > 0) { cancel(); return; }
            const dx = event.touches[0].clientX - start.x;
            const dy = event.touches[0].clientY - start.y;
            if (Math.abs(dx) > Math.max(10, Math.abs(dy)) || dy < -8) { cancel(); return; }
            delta = Math.max(0, dy);
            if (delta === 0) return;
            setDistance(Math.min(maxDistance, delta / 2));
            if (dy > 8) event.preventDefault();
        };
        const end = () => {
            const ready = delta >= threshold * 2;
            cancel();
            if (ready) void callback.current();
        };
        node.addEventListener('touchstart', begin, { passive: true });
        node.addEventListener('touchmove', move, { passive: false });
        node.addEventListener('touchend', end);
        node.addEventListener('touchcancel', cancel);
        return () => {
            node.removeEventListener('touchstart', begin);
            node.removeEventListener('touchmove', move);
            node.removeEventListener('touchend', end);
            node.removeEventListener('touchcancel', cancel);
        };
    }, [scroller, enabled, ignoreSelector, threshold, maxDistance]);

    return distance;
}
