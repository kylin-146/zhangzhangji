import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowsInSimple, ArrowsOutSimple, ChatCircleDots, Minus, X } from '@phosphor-icons/react';
import { useOS } from '../../context/OSContext';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { AppID } from '../../types';
import {
    closeFloatingWeChat,
    collapseFloatingWeChat,
    expandFloatingWeChat,
    getFloatingWeChatServerSnapshot,
    getFloatingWeChatSnapshot,
    minimizeFloatingWeChat,
    restoreFloatingWeChat,
    subscribeFloatingWeChat,
} from '../../utils/floatingWeChatWindow';
import './FloatingWeChatWindow.css';

const WeChatApp = lazy(() => import('../../apps/WeChatApp'));

type Frame = { x: number; y: number; w: number; h: number };
type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const WINDOW_MARGIN = 8;
const MIN_WIDTH = 236;
const MIN_HEIGHT = 260;
/** 比旧的单聊悬浮窗（320×460）更紧凑，整个微信仍能看全底部四个页签。 */
const DEFAULT_WIDTH = 280;
const DEFAULT_HEIGHT = 380;
/** 悬浮窗内容按手机设计宽度渲染，再整体等比例缩放到窗口尺寸。 */
const DESIGN_WIDTH = 390;

function clamp(value: number, min: number, max: number) {
    return Math.min(Math.max(value, min), max);
}

function defaultFrame(): Frame {
    if (typeof window === 'undefined') return { x: 12, y: 80, w: DEFAULT_WIDTH, h: DEFAULT_HEIGHT };
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const w = Math.min(DEFAULT_WIDTH, Math.max(200, viewportWidth - WINDOW_MARGIN * 2));
    const h = Math.min(DEFAULT_HEIGHT, Math.max(220, viewportHeight - 120));
    return {
        w,
        h,
        x: Math.max(WINDOW_MARGIN, viewportWidth - w - 12),
        y: Math.max(48, Math.round((viewportHeight - h) * 0.42)),
    };
}

function clampFrame(frame: Frame): Frame {
    if (typeof window === 'undefined') return frame;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const maxWidth = Math.max(200, viewportWidth - WINDOW_MARGIN * 2);
    const maxHeight = Math.max(220, viewportHeight - WINDOW_MARGIN * 2);
    // 视口变化时也保持窗口等比，不能只压宽或只压高。
    const minScale = Math.max(
        Math.min(MIN_WIDTH, maxWidth) / frame.w,
        Math.min(MIN_HEIGHT, maxHeight) / frame.h,
    );
    const maxScale = Math.min(maxWidth / frame.w, maxHeight / frame.h);
    const scale = clamp(1, Math.min(minScale, maxScale), maxScale);
    const w = frame.w * scale;
    const h = frame.h * scale;
    return {
        w,
        h,
        x: clamp(frame.x, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, viewportWidth - w - WINDOW_MARGIN)),
        y: clamp(frame.y, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, viewportHeight - h - WINDOW_MARGIN)),
    };
}

function clampBubblePosition(x: number, y: number, width: number, height: number) {
    if (typeof window === 'undefined') return { x, y };
    return {
        x: clamp(x, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, window.innerWidth - width - WINDOW_MARGIN)),
        y: clamp(y, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, window.innerHeight - height - WINDOW_MARGIN)),
    };
}

/**
 * 整机微信悬浮窗宿主。它挂在 OSProvider 里、PhoneShell 之外，所以窗口能盖在桌面或别的 App 上。
 * 窗口内渲染的是完整的 WeChatApp（全部页签、通讯录、发现、我），不是单独的私聊界面。
 * 收起、放大和恢复只改外层窗口形态，WeChatApp 保持同一个挂载。
 */
export default function FloatingWeChatHost() {
    const session = useSyncExternalStore(
        subscribeFloatingWeChat,
        getFloatingWeChatSnapshot,
        getFloatingWeChatServerSnapshot,
    );
    const { isLocked, activeApp } = useOS();
    const [frame, setFrame] = useState<Frame>(defaultFrame);
    const [bubblePosition, setBubblePosition] = useState<{ x: number; y: number } | null>(null);
    const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
    const resizeRef = useRef<{ pointerId: number; edge: ResizeEdge; startX: number; startY: number; start: Frame } | null>(null);
    const bubbleRef = useRef<HTMLButtonElement>(null);
    const bubbleDragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean } | null>(null);
    const blockBubbleClickRef = useRef(false);
    const bodyRef = useRef<HTMLDivElement>(null);
    const [bodySize, setBodySize] = useState({ width: DESIGN_WIDTH, height: DEFAULT_HEIGHT });

    // 悬浮窗内容按 DESIGN_WIDTH 布局，再整体缩放到 body 的实际尺寸；窗口缩放/切换形态时重算。
    useLayoutEffect(() => {
        const element = bodyRef.current;
        if (!element) return;
        const update = () => {
            const { clientWidth, clientHeight } = element;
            if (clientWidth > 0 && clientHeight > 0) {
                setBodySize({ width: clientWidth, height: clientHeight });
            }
        };
        update();
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(update);
            observer.observe(element);
            return () => observer.disconnect();
        }
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, [session?.mode]);

    useEffect(() => {
        const onResize = () => {
            setFrame(previous => clampFrame(previous));
            setBubblePosition(previous => {
                if (!previous) return previous;
                const rect = bubbleRef.current?.getBoundingClientRect();
                return clampBubblePosition(previous.x, previous.y, rect?.width || 84, rect?.height || 42);
            });
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    // 悬浮在桌面上时，系统返回键同样能退出悬浮微信；内部页签/菜单的返回优先级更高。
    useLocalBackHandler(() => {
        if (!session) return false;
        if (session.mode === 'fullscreen') { closeFloatingWeChat(); return true; }
        if (session.mode === 'windowed') { minimizeFloatingWeChat(); return true; }
        return false;
    }, 5, !!session && activeApp === AppID.Launcher);

    if (!session) return null;

    const mode = session.mode;
    const visible = !isLocked && activeApp !== AppID.WeChat;
    const windowHidden = !visible || mode === 'minimized';
    const bubbleHidden = !visible || mode !== 'minimized';
    const isFullscreen = mode === 'fullscreen';
    // 窗口形态下的内容按手机设计宽度整体缩放；全屏时按原生尺寸铺满，不再缩放。
    const windowedScale = isFullscreen || bodySize.width <= 0 ? 1 : bodySize.width / DESIGN_WIDTH;
    const canvasStyle: React.CSSProperties = isFullscreen
        ? {}
        : {
            width: DESIGN_WIDTH,
            height: bodySize.height / windowedScale,
            transform: `scale(${windowedScale})`,
            transformOrigin: 'top left',
        };

    const startMove = (event: React.PointerEvent<HTMLDivElement>) => {
        if (mode !== 'windowed') return;
        if ((event.target as HTMLElement).closest('button')) return;
        dragRef.current = {
            pointerId: event.pointerId,
            offsetX: event.clientX - frame.x,
            offsetY: event.clientY - frame.y,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    };

    const moveWindow = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        setFrame(previous => clampFrame({ ...previous, x: event.clientX - drag.offsetX, y: event.clientY - drag.offsetY }));
        event.preventDefault();
    };

    const endMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* capture may already be gone */ }
        dragRef.current = null;
    };

    const startResize = (edge: ResizeEdge, event: React.PointerEvent<HTMLDivElement>) => {
        if (mode !== 'windowed') return;
        event.stopPropagation();
        event.preventDefault();
        resizeRef.current = {
            pointerId: event.pointerId,
            edge,
            startX: event.clientX,
            startY: event.clientY,
            start: frame,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };

    const resizeWindow = (event: React.PointerEvent<HTMLDivElement>) => {
        const resize = resizeRef.current;
        if (!resize || resize.pointerId !== event.pointerId) return;
        const dx = event.clientX - resize.startX;
        const dy = event.clientY - resize.startY;
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const start = resize.start;
        const edge = resize.edge;
        const hasEast = edge.includes('e');
        const hasWest = edge.includes('w');
        const hasNorth = edge.includes('n');
        const hasSouth = edge.includes('s');
        const horizontal = hasEast || hasWest;
        const vertical = hasNorth || hasSouth;
        const maxWidth = Math.max(200, viewportWidth - WINDOW_MARGIN * 2);
        const maxHeight = Math.max(220, viewportHeight - WINDOW_MARGIN * 2);
        const minWidth = Math.min(MIN_WIDTH, maxWidth);
        const minHeight = Math.min(MIN_HEIGHT, maxHeight);

        // 所有拖动都锁定起始宽高比；限制缩放系数，而不是分别夹宽高。
        let maxScale = Math.min(maxWidth / start.w, maxHeight / start.h);
        if (hasWest) maxScale = Math.min(maxScale, (start.x + start.w - WINDOW_MARGIN) / start.w);
        if (hasEast) maxScale = Math.min(maxScale, (viewportWidth - WINDOW_MARGIN - start.x) / start.w);
        if (hasNorth) maxScale = Math.min(maxScale, (start.y + start.h - WINDOW_MARGIN) / start.h);
        if (hasSouth) maxScale = Math.min(maxScale, (viewportHeight - WINDOW_MARGIN - start.y) / start.h);
        const minScale = Math.min(maxScale, Math.max(minWidth / start.w, minHeight / start.h));

        let desiredScale = 1;
        if (horizontal && vertical) {
            const widthDeltaScale = (start.w + (hasEast ? dx : -dx)) / start.w;
            const heightDeltaScale = (start.h + (hasSouth ? dy : -dy)) / start.h;
            desiredScale = Math.abs(widthDeltaScale - 1) >= Math.abs(heightDeltaScale - 1)
                ? widthDeltaScale
                : heightDeltaScale;
        } else if (horizontal) {
            desiredScale = (start.w + (hasEast ? dx : -dx)) / start.w;
        } else if (vertical) {
            desiredScale = (start.h + (hasSouth ? dy : -dy)) / start.h;
        }
        const scale = clamp(desiredScale, minScale, maxScale);
        const width = start.w * scale;
        const height = start.h * scale;

        let x = start.x;
        let y = start.y;
        if (hasWest) x = start.x + start.w - width;
        else if (!hasEast) x = start.x + (start.w - width) / 2;
        if (hasNorth) y = start.y + start.h - height;
        else if (!hasSouth) y = start.y + (start.h - height) / 2;
        x = clamp(x, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, viewportWidth - width - WINDOW_MARGIN));
        y = clamp(y, WINDOW_MARGIN, Math.max(WINDOW_MARGIN, viewportHeight - height - WINDOW_MARGIN));
        setFrame({ x, y, w: width, h: height });
        event.preventDefault();
    };

    const endResize = (event: React.PointerEvent<HTMLDivElement>) => {
        const resize = resizeRef.current;
        if (!resize || resize.pointerId !== event.pointerId) return;
        try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* capture may already be gone */ }
        resizeRef.current = null;
    };

    const startBubbleDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        bubbleDragRef.current = {
            pointerId: event.pointerId,
            offsetX: event.clientX - rect.left,
            offsetY: event.clientY - rect.top,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };

    const moveBubbleDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
        const drag = bubbleDragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
        drag.moved = true;
        const rect = event.currentTarget.getBoundingClientRect();
        setBubblePosition(clampBubblePosition(
            event.clientX - drag.offsetX,
            event.clientY - drag.offsetY,
            rect.width,
            rect.height,
        ));
        event.preventDefault();
    };

    const endBubbleDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
        const drag = bubbleDragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (drag.moved) {
            blockBubbleClickRef.current = true;
            window.setTimeout(() => { blockBubbleClickRef.current = false; }, 250);
        }
        try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* capture may already be gone */ }
        bubbleDragRef.current = null;
    };

    const resizeHandles: ResizeEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

    return (
        <>
            <div className="floating-wechat-layer" hidden={windowHidden} data-floating-wechat-layer="true">
                <section
                    className={`floating-wechat-window${mode === 'fullscreen' ? ' is-fullscreen' : ''}`}
                    style={mode === 'windowed' ? { left: frame.x, top: frame.y, width: frame.w, height: frame.h } : undefined}
                    role="dialog"
                    aria-label="微信悬浮窗"
                    aria-modal={mode === 'fullscreen' || undefined}
                    data-floating-wechat-mode={mode}
                >
                    <div
                        className="floating-wechat-chrome"
                        onPointerDown={startMove}
                        onPointerMove={moveWindow}
                        onPointerUp={endMove}
                        onPointerCancel={endMove}
                        onLostPointerCapture={() => { dragRef.current = null; }}
                    >
                        <span className="floating-wechat-grip" aria-hidden="true" />
                        <span className="floating-wechat-title">微信</span>
                        <div className="floating-wechat-actions">
                            <button type="button" aria-label="收起微信悬浮窗" title="收起为气泡" onClick={minimizeFloatingWeChat}>
                                <Minus size={15} weight="bold" />
                            </button>
                            {mode === 'fullscreen' ? (
                                <button type="button" aria-label="退出全屏" title="退出全屏" onClick={collapseFloatingWeChat}>
                                    <ArrowsInSimple size={15} weight="bold" />
                                </button>
                            ) : (
                                <button type="button" aria-label="全屏微信悬浮窗" title="全屏" onClick={expandFloatingWeChat}>
                                    <ArrowsOutSimple size={15} weight="bold" />
                                </button>
                            )}
                            <button type="button" aria-label="关闭微信悬浮窗" title="关闭" onClick={closeFloatingWeChat}>
                                <X size={15} weight="bold" />
                            </button>
                        </div>
                    </div>
                    <div ref={bodyRef} className="floating-wechat-body">
                        <div className="floating-wechat-canvas" style={canvasStyle}>
                            <Suspense fallback={<div className="floating-wechat-loading">正在打开微信…</div>}>
                                <WeChatApp floating floatingFullscreen={isFullscreen} />
                            </Suspense>
                        </div>
                    </div>
                    {mode === 'windowed' && resizeHandles.map(edge => (
                        <div
                            key={edge}
                            className={`floating-wechat-resize is-${edge}`}
                            data-floating-wechat-resize={edge}
                            role="separator"
                            aria-label={`调整微信悬浮窗大小：${edge}`}
                            onPointerDown={event => startResize(edge, event)}
                            onPointerMove={resizeWindow}
                            onPointerUp={endResize}
                            onPointerCancel={endResize}
                            onLostPointerCapture={() => { resizeRef.current = null; }}
                        />
                    ))}
                </section>
            </div>
            {mode === 'minimized' && !bubbleHidden && (
                <button
                    ref={bubbleRef}
                    type="button"
                    className="floating-wechat-bubble"
                    style={bubblePosition ? { left: bubblePosition.x, top: bubblePosition.y, right: 'auto', bottom: 'auto' } : undefined}
                    aria-label="重新打开微信悬浮窗"
                    title="打开微信悬浮窗，按住可拖动"
                    onClick={event => {
                        if (blockBubbleClickRef.current) {
                            event.preventDefault();
                            return;
                        }
                        restoreFloatingWeChat();
                    }}
                    onPointerDown={startBubbleDrag}
                    onPointerMove={moveBubbleDrag}
                    onPointerUp={endBubbleDrag}
                    onPointerCancel={() => { bubbleDragRef.current = null; }}
                    onLostPointerCapture={() => { bubbleDragRef.current = null; }}
                >
                    <span className="floating-wechat-bubble-icon" aria-hidden="true"><ChatCircleDots size={18} weight="fill" /></span>
                    <span className="floating-wechat-bubble-label">微信</span>
                </button>
            )}
        </>
    );
}
