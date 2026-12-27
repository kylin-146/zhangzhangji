import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowsInSimple, ArrowsOutSimple, Minus, X } from '@phosphor-icons/react';
import { useOS } from '../../context/OSContext';
import AppLockScreen from '../os/AppLockScreen';
import { findAppLock, useAppLocks } from '../../utils/appLock';
import { registerEmbeddedChatView } from '../../utils/chatGenEvents';
import {
    collapseFloatingChat,
    closeFloatingChat,
    expandFloatingChat,
    getFloatingChatServerSnapshot,
    getFloatingChatSnapshot,
    minimizeFloatingChat,
    restoreFloatingChat,
    subscribeFloatingChat,
} from '../../utils/floatingChatWindow';

import './FloatingChatWindow.css';

const Chat = lazy(() => import('../../apps/Chat'));

const floatingChatContext = () =>
    '【悬浮聊天】你们正在用手机私聊；这个窗口可以缩小、重新打开或进入全屏，对话仍是同一段。';

/**
 * 悬浮聊天窗口宿主。挂载在 OSProvider 里、PhoneShell 之外，因此窗口可以盖在任意 App 上。
 * 会话存在期间 Chat 始终同一个实例：收起成气泡、重新打开、全屏只改外层样式，
 * 不卸载 Chat、不重新从数据库装载消息，也不会因重新进入会话而复写一条。
 *
 * 悬浮窗传 floatingChat 而不是 homePhone：只借用同一角色的上下文与收起回调，
 * 聊天内部仍是完整版（语音、表情、加号菜单、收藏等都不按家园蟑蟑机简化）。
 */
export default function FloatingChatHost() {
    const session = useSyncExternalStore(
        subscribeFloatingChat,
        getFloatingChatSnapshot,
        getFloatingChatServerSnapshot
    );
    const { characters, isLocked } = useOS();
    const locks = useAppLocks();
    const characterId = session?.characterId;
    const character = characterId ? characters.find((item) => item.id === characterId) : undefined;
    const chatLock = characterId ? findAppLock(locks, 'chat', characterId, Date.now()) : null;
    const chatVisible = !!session && session.mode !== 'minimized' && !isLocked;
    const viewingChat = chatVisible && !!characterId && !chatLock;
    const sectionRef = useRef<HTMLElement | null>(null);
    const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
    const [position, setPosition] = useState<{ x: number; y: number } | null>(null);

    useEffect(() => {
        if (!viewingChat || !characterId) return;
        return registerEmbeddedChatView(characterId);
    }, [viewingChat, characterId]);

    const floatingChat = useMemo(
        () =>
            characterId
                ? {
                      characterId,
                      getContext: floatingChatContext,
                      onBack: minimizeFloatingChat,
                  }
                : null,
        [characterId]
    );

    const clampPosition = (x: number, y: number) => {
        const element = sectionRef.current;
        const rect = element?.getBoundingClientRect();
        const width = rect?.width || 320;
        const height = rect?.height || 460;
        const margin = 8;
        const maxX = Math.max(margin, window.innerWidth - width - margin);
        const maxY = Math.max(margin, window.innerHeight - height - margin);
        return {
            x: Math.min(Math.max(margin, x), maxX),
            y: Math.min(Math.max(margin, y), maxY),
        };
    };

    useLayoutEffect(() => {
        if (session?.mode !== 'windowed') return;
        const element = sectionRef.current;
        if (!element) return;
        const layout = () => {
            const rect = element.getBoundingClientRect();
            setPosition(previous => previous
                ? clampPosition(previous.x, previous.y)
                : clampPosition(window.innerWidth - rect.width - 12, window.innerHeight - rect.height - 16));
        };
        layout();
        window.addEventListener('resize', layout);
        return () => window.removeEventListener('resize', layout);
        // clampPosition reads current DOM geometry; only re-layout when the window appears or changes character.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session?.mode, session?.characterId]);

    const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
        if (session?.mode !== 'windowed' || !sectionRef.current) return;
        const rect = sectionRef.current.getBoundingClientRect();
        dragRef.current = {
            pointerId: event.pointerId,
            offsetX: event.clientX - rect.left,
            offsetY: event.clientY - rect.top,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    };
    const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        setPosition(clampPosition(event.clientX - drag.offsetX, event.clientY - drag.offsetY));
        event.preventDefault();
    };
    const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* capture may already be gone */ }
        dragRef.current = null;
    };
    const windowStyle: React.CSSProperties | undefined =
        session?.mode === 'windowed' && position
            ? { left: position.x, top: position.y, right: 'auto', bottom: 'auto' }
            : undefined;

    if (!session) return null;

    return (
        <>
            <div
                className="floating-chat-layer"
                hidden={session.mode === 'minimized' || isLocked}
                data-floating-chat-session={characterId}
            >
                <section
                    ref={sectionRef}
                    style={windowStyle}
                    className={`floating-chat-window${session.mode === 'fullscreen' ? ' is-fullscreen' : ''}`}
                    role="dialog"
                    aria-modal={session.mode === 'fullscreen' || undefined}
                    aria-label={character ? `与${character.name}的悬浮聊天` : '悬浮聊天'}
                    data-floating-chat-mode={session.mode}
                >
                    {session.mode === 'windowed' && (
                        <div
                            className="floating-chat-drag-bar"
                            role="separator"
                            aria-label="拖动悬浮窗顶部"
                            title="按住拖动悬浮窗"
                            onPointerDown={startDrag}
                            onPointerMove={moveDrag}
                            onPointerUp={endDrag}
                            onPointerCancel={endDrag}
                            onLostPointerCapture={() => { dragRef.current = null; }}
                        ><span aria-hidden="true" /></div>
                    )}
                    <header className="floating-chat-bar">
                        <span className="floating-chat-title">{character?.name || '聊天'}</span>
                        <div className="floating-chat-actions">
                            {session.mode !== 'minimized' && (
                                <button type="button" aria-label="收起为气泡" title="收起为气泡" onClick={minimizeFloatingChat}>
                                    <Minus size={16} weight="bold" />
                                </button>
                            )}
                            {session.mode === 'fullscreen' ? (
                                <button type="button" aria-label="退出全屏" title="退出全屏" onClick={collapseFloatingChat}>
                                    <ArrowsInSimple size={16} weight="bold" />
                                </button>
                            ) : (
                                <button type="button" aria-label="全屏聊天" title="全屏聊天" onClick={expandFloatingChat}>
                                    <ArrowsOutSimple size={16} weight="bold" />
                                </button>
                            )}
                            <button type="button" aria-label="关闭悬浮聊天" title="关闭悬浮聊天" onClick={closeFloatingChat}>
                                <X size={16} weight="bold" />
                            </button>
                        </div>
                    </header>
                    <div className="floating-chat-body">
                        {chatLock && (
                            <AppLockScreen compact lock={chatLock} onBack={minimizeFloatingChat} />
                        )}
                        <div
                            className="floating-chat-chat"
                            hidden={!!chatLock}
                            aria-hidden={chatLock ? true : undefined}
                        >
                            {character && floatingChat ? (
                                <Suspense
                                    fallback={
                                        <p className="floating-chat-unavailable" role="status">
                                            正在打开聊天…
                                        </p>
                                    }
                                >
                                    <Chat floatingChat={floatingChat} chatWindowActive={viewingChat} />
                                </Suspense>
                            ) : (
                                <p className="floating-chat-unavailable" role="status">
                                    这个角色已不可用，可以关闭悬浮聊天。
                                </p>
                            )}
                        </div>
                    </div>
                    {session.mode === 'windowed' && (
                        <div
                            className="floating-chat-drag-bar is-bottom"
                            role="separator"
                            aria-label="拖动悬浮窗底部"
                            title="按住拖动悬浮窗"
                            onPointerDown={startDrag}
                            onPointerMove={moveDrag}
                            onPointerUp={endDrag}
                            onPointerCancel={endDrag}
                            onLostPointerCapture={() => { dragRef.current = null; }}
                        ><span aria-hidden="true" /></div>
                    )}
                </section>
            </div>
            {session.mode === 'minimized' && !isLocked && (
                <button
                    type="button"
                    className="floating-chat-bubble"
                    aria-label={`重新打开与${character?.name || '角色'}的聊天`}
                    onClick={restoreFloatingChat}
                >
                    <span className="floating-chat-bubble-avatar" aria-hidden="true">
                        {(character?.name || '聊').slice(0, 1)}
                    </span>
                    <span className="floating-chat-bubble-name">{character?.name || '聊天'}</span>
                </button>
            )}
        </>
    );
}
