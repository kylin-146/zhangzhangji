import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useOS } from '../../context/OSContext';
import { useModalOpenMarker } from '../../utils/modalOpenMarker';
import { classifyEdgeGesture, type SystemPanelKind } from '../../utils/edgeGesture';
import { AppID } from '../../types';
import ControlCenterPanel from './ControlCenterPanel';
import NotificationCenterPanel from './NotificationCenterPanel';
import './systemPanels.css';
import { trackEvent } from '../../utils/analytics';

type PanelKind = SystemPanelKind;

interface EdgeGesture {
    kind: PanelKind;
    pointerId: number;
    startY: number;
    lastY: number;
    startedAt: number;
}

function readStatusBarBottom(): number {
    try {
        const statusBar = document.querySelector('.sully-statusbar');
        return statusBar?.getBoundingClientRect().bottom ?? 0;
    } catch {
        return 0;
    }
}

/**
 * 全局系统边缘手势：
 *   屏幕顶部右侧向下滑 → 控制中心
 *   屏幕顶部左侧向下滑 → 消息通知
 * 不管当前在哪个 App，这两个入口都在 PhoneShell 的顶层。拖到一半松手不够远会弹回。
 */
export default function SystemEdgePanels() {
    const { isLocked, isDataLoaded, addToast, activeApp } = useOS();
    const [kind, setKind] = useState<PanelKind | null>(null);
    const [open, setOpen] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [reveal, setReveal] = useState(0);
    const kindRef = useRef<PanelKind | null>(null);
    const openRef = useRef(false);
    const isLockedRef = useRef(isLocked);
    const dragRef = useRef<EdgeGesture | null>(null);
    const activeAppRef = useRef(activeApp);
    const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    kindRef.current = kind;
    openRef.current = open;
    isLockedRef.current = isLocked;
    activeAppRef.current = activeApp;
    useModalOpenMarker(kind !== null);

    // 原生安装包第一次解锁后只提示一次：不要和手机物理顶边抢手势，往下移到大屏自己的时钟下方。
    useEffect(() => {
        if (!Capacitor.isNativePlatform() || !isDataLoaded || isLocked) return;
        const hintKey = 'sully.native-edge-gesture-hint.v2';
        try { if (localStorage.getItem(hintKey)) return; } catch { return; }
        const timer = window.setTimeout(() => {
            try { localStorage.setItem(hintKey, '1'); } catch { /* ignore */ }
            addToast('桌面上半屏向下滑是通知 / 控制中心（从时钟下方起）；下半屏才是应用搜索。', 'info');
        }, 900);
        return () => window.clearTimeout(timer);
    }, [isDataLoaded, isLocked]);

    useEffect(() => {
        if (typeof document === 'undefined') return;
        const root = document.documentElement;
        if (kind) root.setAttribute('data-system-panel-open', 'true');
        else root.removeAttribute('data-system-panel-open');
        return () => { root.removeAttribute('data-system-panel-open'); };
    }, [kind]);

    const clearCloseTimer = useCallback(() => {
        if (closeTimer.current) clearTimeout(closeTimer.current);
        closeTimer.current = undefined;
    }, []);

    const hideAfterSlide = useCallback(() => {
        clearCloseTimer();
        closeTimer.current = setTimeout(() => {
            closeTimer.current = undefined;
            setKind(null);
        }, 340);
    }, [clearCloseTimer]);

    const requestClose = useCallback(() => {
        dragRef.current = null;
        setDragging(false);
        setReveal(0);
        setOpen(false);
        if (kindRef.current) hideAfterSlide();
        else setKind(null);
    }, [hideAfterSlide]);

    useEffect(() => {
        if (isLocked) {
            dragRef.current = null;
            clearCloseTimer();
            setKind(null);
            setOpen(false);
            setDragging(false);
            setReveal(0);
            return;
        }

        const onPointerDown = (event: PointerEvent) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (openRef.current || kindRef.current || dragRef.current) return;
            const target = event.target as Element | null;
            // Android / iOS 的系统下拉区在物理顶边。原生包不抢那一条，改在自家状态栏下方的左右角。
            const native = Capacitor.isNativePlatform();
            const nextKind = classifyEdgeGesture({
                clientX: event.clientX, clientY: event.clientY, viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight, statusBottom: readStatusBarBottom(), native,
                launcher: activeAppRef.current === AppID.Launcher,
            });
            if (!nextKind) return;
            // 原生包里命中区更宽，触摸到按钮 / 输入框时必须让点击照常发生，不能吞掉它们。
            if (target?.closest('button,a[href],input,textarea,select,[role="button"],[role="link"],[contenteditable="true"]')) return;

            dragRef.current = {
                kind: nextKind, pointerId: event.pointerId, startY: event.clientY,
                lastY: event.clientY, startedAt: performance.now(),
            };
            clearCloseTimer();
            setKind(nextKind);
            setOpen(false);
            setDragging(true);
            setReveal(0);
            event.preventDefault();
            event.stopPropagation();
        };

        const onPointerMove = (event: PointerEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            drag.lastY = event.clientY;
            const distance = Math.max(0, event.clientY - drag.startY);
            setReveal(distance);
            if (distance > 4) {
                event.preventDefault();
                event.stopPropagation();
            }
        };

        const finish = (event: PointerEvent, cancelled: boolean) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            dragRef.current = null;
            const distance = Math.max(0, event.clientY - drag.startY);
            const elapsed = Math.max(1, performance.now() - drag.startedAt);
            const velocity = (drag.lastY - drag.startY) / elapsed;
            const threshold = Math.min(110, Math.max(68, window.innerHeight * 0.1));
            const shouldOpen = !cancelled && (distance >= threshold || (distance >= 28 && velocity >= 0.45));
            setDragging(false);
            setReveal(0);
            if (shouldOpen) {
                setKind(drag.kind);
                setOpen(true);
                trackEvent(drag.kind === 'control' ? '打开控制中心' : '打开消息通知');
            } else {
                setOpen(false);
                hideAfterSlide();
            }
            if (distance > 4) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        const onPointerUp = (event: PointerEvent) => finish(event, false);
        const onPointerCancel = (event: PointerEvent) => finish(event, true);

        window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: false });
        window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false });
        window.addEventListener('pointerup', onPointerUp, { capture: true, passive: false });
        window.addEventListener('pointercancel', onPointerCancel, { capture: true, passive: false });
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, { capture: true } as EventListenerOptions);
            window.removeEventListener('pointermove', onPointerMove, { capture: true } as EventListenerOptions);
            window.removeEventListener('pointerup', onPointerUp, { capture: true } as EventListenerOptions);
            window.removeEventListener('pointercancel', onPointerCancel, { capture: true } as EventListenerOptions);
        };
    }, [clearCloseTimer, hideAfterSlide, isLocked]);

    useEffect(() => {
        if (!kind) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') requestClose();
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [kind, requestClose]);

    useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

    if (!kind) return null;
    const offset = open ? 0 : reveal;
    return (
        <div
            className={`system-panel-layer ${open ? 'is-open' : ''} ${dragging ? 'is-dragging' : ''}`}
            data-system-panel-layer={kind}
            data-system-panel-open={open ? 'true' : 'false'}
            style={{
                transform: open ? 'translate3d(0, 0, 0)' : `translate3d(0, calc(-100% + ${offset}px), 0)`,
                transition: dragging ? 'none' : 'transform 340ms cubic-bezier(0.22, 0.78, 0.25, 1)',
            }}
            onTransitionEnd={event => {
                if (event.target !== event.currentTarget || open) return;
                setKind(null);
            }}
        >
            {kind === 'control'
                ? <ControlCenterPanel onClose={requestClose} />
                : <NotificationCenterPanel onClose={requestClose} />}
        </div>
    );
}
