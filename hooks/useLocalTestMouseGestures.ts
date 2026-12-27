import { useEffect, useRef } from 'react';
import { isHorizontalTestSwipe, isMouseGestureTestLink } from '../utils/testMouseGestures';

type PendingDrag = {
    target: Element;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    touchId: number;
    active: boolean;
    nativeMouseDrag: boolean;
    scroller: HTMLElement | null;
    startScrollLeft: number;
    originalSnapType: string;
    originalScrollBehavior: string;
};

const EDITABLE_SELECTOR = 'input, textarea, select, option, [contenteditable="true"], [contenteditable=""], [data-test-mouse-gestures="off"]';

/** 找到拖动起点所在、真正能横向滚动的最近容器（自由桌面分页、页签条、筛选条等）。 */
function findHorizontalScroller(target: Element): HTMLElement | null {
    for (let node = target instanceof HTMLElement ? target : target.parentElement; node; node = node.parentElement) {
        if (node === document.body || node === document.documentElement) return null;
        const style = window.getComputedStyle(node);
        if (node.scrollWidth > node.clientWidth + 1 && /(auto|scroll)/.test(style.overflowX)) return node;
    }
    return null;
}

/**
 * 本地测试链接的鼠标手势层（正式站点不会启用）：
 * - 鼠标右键 = 返回上一级，和系统返回共用 OSContext.handleBack
 * - 鼠标左键 = 正常点按/确认，保持浏览器原生 click
 * - 按住左键横向拖动 = 合成单指 touchstart / touchmove / touchend，驱动已有的触摸手势；
 *   已有鼠标拖动处理的界面（例如桌面翻页、滑块）会自动让路，不重复触发
 */
export function useLocalTestMouseGestures(handleBack: () => void): void {
    const backRef = useRef(handleBack);
    useEffect(() => { backRef.current = handleBack; });

    useEffect(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        if (!isMouseGestureTestLink(window.location, import.meta.env.DEV)) return;
        // 手机上打开局域网开发地址时仍用真实触摸，不劫持长按菜单。
        if (typeof window.matchMedia === 'function' && !window.matchMedia('(pointer: fine)').matches) return;

        let drag: PendingDrag | null = null;
        let nextTouchId = 1;
        let suppressClickUntil = 0;
        let suppressTimer: number | undefined;

        const makeTouch = (target: Element, x: number, y: number, identifier: number) => new Touch({
            identifier,
            target,
            clientX: x,
            clientY: y,
            pageX: x + window.scrollX,
            pageY: y + window.scrollY,
            screenX: x,
            screenY: y,
            radiusX: 1,
            radiusY: 1,
            rotationAngle: 0,
            force: 1,
        });

        const emitTouch = (target: Element, type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', x: number, y: number, identifier: number) => {
            const touch = makeTouch(target, x, y, identifier);
            const active = type === 'touchend' || type === 'touchcancel' ? [] : [touch];
            const event = new TouchEvent(type, {
                bubbles: true,
                cancelable: true,
                composed: true,
                touches: active,
                targetTouches: active,
                changedTouches: [touch],
            });
            target.dispatchEvent(event);
            return event;
        };

        const clearSuppressTimer = () => {
            if (suppressTimer !== undefined) window.clearTimeout(suppressTimer);
            suppressTimer = undefined;
        };

        const finishDrag = (canceled: boolean) => {
            const current = drag;
            drag = null;
            if (!current || !current.active) return;
            emitTouch(current.target, canceled ? 'touchcancel' : 'touchend', current.lastX, current.lastY, current.touchId);
            if (current.scroller) {
                current.scroller.style.scrollSnapType = current.originalSnapType;
                current.scroller.style.scrollBehavior = current.originalScrollBehavior;
            }
            if (!canceled) {
                suppressClickUntil = performance.now() + 160;
                clearSuppressTimer();
                suppressTimer = window.setTimeout(() => { suppressClickUntil = 0; suppressTimer = undefined; }, 180);
            }
        };

        const onMouseDown = (event: MouseEvent) => {
            if (event.button === 2) {
                // 右键只保留返回，不把按下事件交给底下的拖动/长按处理者。
                event.stopImmediatePropagation();
                return;
            }
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            if (drag?.active) finishDrag(true);
            clearSuppressTimer();
            suppressClickUntil = 0;
            const target = event.target instanceof Element ? event.target : null;
            if (!target || target.closest(EDITABLE_SELECTOR)) return;
            drag = {
                target,
                startX: event.clientX,
                startY: event.clientY,
                lastX: event.clientX,
                lastY: event.clientY,
                touchId: nextTouchId++,
                active: false,
                nativeMouseDrag: false,
                scroller: null,
                startScrollLeft: 0,
                originalSnapType: '',
                originalScrollBehavior: '',
            };
        };

        const onMouseMove = (event: MouseEvent) => {
            if (!drag) return;
            if ((event.buttons & 1) === 0) { finishDrag(true); return; }
            drag.lastX = event.clientX;
            drag.lastY = event.clientY;
            if (drag.nativeMouseDrag) return;
            if (!drag.active) {
                // React 的 onMouseMove 已经在当前这次冒泡里处理过并 preventDefault（桌面翻页/自带拖动），交给它。
                if (event.defaultPrevented) { drag.nativeMouseDrag = true; return; }
                if (typeof Touch === 'undefined' || typeof TouchEvent === 'undefined') return;
                if (!isHorizontalTestSwipe(event.clientX - drag.startX, event.clientY - drag.startY)) return;
                const scroller = findHorizontalScroller(drag.target);
                if (scroller) {
                    drag.scroller = scroller;
                    drag.startScrollLeft = scroller.scrollLeft;
                    drag.originalSnapType = scroller.style.scrollSnapType;
                    drag.originalScrollBehavior = scroller.style.scrollBehavior;
                    scroller.style.scrollSnapType = 'none';
                    scroller.style.scrollBehavior = 'auto';
                }
                drag.active = true;
                emitTouch(drag.target, 'touchstart', drag.startX, drag.startY, drag.touchId);
                emitTouch(drag.target, 'touchmove', event.clientX, event.clientY, drag.touchId);
                if (drag.scroller) drag.scroller.scrollLeft = drag.startScrollLeft - (event.clientX - drag.startX);
                event.preventDefault();
                return;
            }
            emitTouch(drag.target, 'touchmove', event.clientX, event.clientY, drag.touchId);
            if (drag.scroller) drag.scroller.scrollLeft = drag.startScrollLeft - (event.clientX - drag.startX);
            event.preventDefault();
        };

        const onMouseUp = (event: MouseEvent) => {
            if (event.button !== 0) return;
            if (!drag) return;
            drag.lastX = event.clientX;
            drag.lastY = event.clientY;
            finishDrag(false);
        };

        const onPointerDown = (event: PointerEvent) => {
            if (event.pointerType === 'mouse' && event.button === 2) event.stopImmediatePropagation();
        };

        const onMouseUpRight = (event: MouseEvent) => {
            if (event.button === 2) event.stopImmediatePropagation();
        };

        const onContextMenu = (event: MouseEvent) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            finishDrag(true);
            backRef.current();
        };

        const onClickCapture = (event: MouseEvent) => {
            if (performance.now() >= suppressClickUntil) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            suppressClickUntil = 0;
            clearSuppressTimer();
        };

        const onDragStart = (event: DragEvent) => {
            if (drag && !drag.nativeMouseDrag) event.preventDefault();
        };

        const onBlur = () => finishDrag(true);

        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('mousedown', onMouseDown, true);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('mouseup', onMouseUpRight, true);
        window.addEventListener('contextmenu', onContextMenu, true);
        window.addEventListener('click', onClickCapture, true);
        window.addEventListener('dragstart', onDragStart, true);
        window.addEventListener('blur', onBlur);
        return () => {
            finishDrag(true);
            clearSuppressTimer();
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('mousedown', onMouseDown, true);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('mouseup', onMouseUpRight, true);
            window.removeEventListener('contextmenu', onContextMenu, true);
            window.removeEventListener('click', onClickCapture, true);
            window.removeEventListener('dragstart', onDragStart, true);
            window.removeEventListener('blur', onBlur);
        };
    }, []);
}
