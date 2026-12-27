import React, { useSyncExternalStore } from 'react';
import { useOS } from '../../context/OSContext';
import { AppID } from '../../types';
import {
    dismissMessageNotice,
    getMessageNotice,
    subscribeMessageNotice,
} from '../../utils/messageNotice';

/**
 * 全局角色消息通知，只占一个槽位。
 * 同一角色连续消息合并；另一个角色发来会替换上一条，不叠成一排。
 */
export default function MessageNoticeBanner() {
    const { openApp, setActiveCharacterId } = useOS();
    const notice = useSyncExternalStore(subscribeMessageNotice, getMessageNotice, getMessageNotice);
    if (!notice) return null;

    return (
        <button
            type="button"
            data-message-notice="single-slot"
            onClick={() => {
                dismissMessageNotice();
                setActiveCharacterId(notice.charId);
                openApp(AppID.Chat);
            }}
            className="pointer-events-auto flex w-[calc(100%-2rem)] max-w-[22rem] items-start gap-3 rounded-2xl border border-black/5 bg-white/95 px-4 py-3 text-left shadow-xl ring-1 ring-white/20 backdrop-blur active:scale-[0.98]"
        >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#07c160] text-sm font-bold text-white">
                {notice.charName.slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-800">{notice.charName}</span>
                    <span className="shrink-0 text-[9px] text-slate-400">刚刚</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{notice.preview}</span>
                {notice.count > 1 && <span className="mt-0.5 block text-[10px] font-medium text-[#07c160]">共 {notice.count} 条新消息</span>}
            </span>
        </button>
    );
}
