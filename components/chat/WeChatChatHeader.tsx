import React, { useEffect, useRef, useState } from 'react';
import { ArrowsOutSimple, CaretLeft, DotsThree, GearSix, Lightning } from '@phosphor-icons/react';

interface WeChatChatHeaderProps {
    name: string;
    isTyping?: boolean;
    unreadCount?: number;
    onBack: () => void;
    onTitleClick?: () => void;
    onFloat?: () => void;
    onOpenCharacterSettings?: () => void;
    onShowCharsPanel?: () => void;
    onTriggerAI?: () => void;
    triggerIcon?: 'lightning' | 'stop';
    hideTrigger?: boolean;
}

/** 从微信进入私聊时的原生微信顶栏：返回、居中名字、悬浮窗，其余功能收进右侧「···」。 */
export default function WeChatChatHeader({
    name, unreadCount = 0, onBack, onTitleClick, onFloat, onOpenCharacterSettings,
    onShowCharsPanel, onTriggerAI, triggerIcon = 'lightning', hideTrigger = false,
}: WeChatChatHeaderProps) {
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!menuOpen) return;
        const close = (event: MouseEvent) => {
            if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [menuOpen]);

    const itemClass = 'flex w-full items-center gap-2 border-t border-white/10 px-4 py-3 text-left text-[14px] text-white first:border-t-0 active:bg-white/10';
    return (
        <header
            className="sully-chat-header wechat-chat-header shrink-0 z-30 sticky top-0 bg-[#ededed] text-[#111]"
            data-statusbar-tone="dark"
            data-wechat-chat-header
            style={{ paddingTop: 'var(--chrome-top)' }}
        >
            <div className="relative flex h-11 items-center justify-center px-2">
                <button type="button" onClick={onBack} aria-label="返回微信" className="sully-chat-back absolute left-1 flex h-10 items-center gap-1 rounded-lg px-1.5 text-[#111] active:bg-black/5">
                    <CaretLeft size={25} weight="bold" />
                    {unreadCount > 0 && <span className="rounded-full bg-black/10 px-2 py-0.5 text-[12px] font-semibold leading-4">{unreadCount > 999 ? '999+' : unreadCount}</span>}
                </button>
                <button type="button" onClick={onTitleClick} className="max-w-[52%] truncate rounded-lg px-2 py-1 text-center text-[17px] font-semibold tracking-wide text-[#111] active:bg-black/5">
                    {name}
                </button>
                <div className="absolute right-1 flex items-center gap-0.5">
                    {onFloat && (
                        <button type="button" onClick={onFloat} aria-label="微信悬浮窗" title="缩成悬浮窗" className="sully-chat-float grid h-10 w-10 place-items-center rounded-full text-[#111] active:bg-black/10">
                            <ArrowsOutSimple size={22} weight="bold" />
                        </button>
                    )}
                    <div className="relative" ref={menuRef}>
                        <button type="button" onClick={() => setMenuOpen(v => !v)} aria-label="聊天信息" aria-haspopup="menu" aria-expanded={menuOpen} className="grid h-10 w-10 place-items-center rounded-full text-[#111] active:bg-black/10">
                            <DotsThree size={28} weight="bold" />
                        </button>
                        {menuOpen && <div role="menu" aria-label="微信聊天菜单" className="absolute right-0 top-full z-50 mt-1 w-40 overflow-hidden rounded-xl bg-[#4c4c4c] text-white shadow-2xl">
                            {onOpenCharacterSettings && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onOpenCharacterSettings(); }} className={itemClass}><GearSix size={17} weight="bold" />角色设置</button>}
                            {onShowCharsPanel && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onShowCharsPanel(); }} className={itemClass}>角色与状态</button>}
                            {!hideTrigger && onTriggerAI && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onTriggerAI(); }} className={itemClass}><Lightning size={17} weight="fill" />{triggerIcon === 'stop' ? '停止生成' : '让对方回复'}</button>}
                        </div>}
                    </div>
                </div>
            </div>
        </header>
    );
}
