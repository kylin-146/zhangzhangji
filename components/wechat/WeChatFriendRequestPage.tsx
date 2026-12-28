import React, { useState } from 'react';
import { CaretLeft } from '@phosphor-icons/react';
import type { APIConfig, CharacterProfile, UserProfile } from '../../types';
import TokenImg from '../os/TokenImg';
import {
    appendWeChatFriendRequestMessage, passWeChatFriendRequest, type WeChatFriendRequestMessage, type WeChatRelation,
} from '../../utils/wechatRelations';
import { generateWeChatFriendReply } from '../../utils/wechatFriendRequestAI';

interface Props {
    character: CharacterProfile;
    relation: WeChatRelation;
    userProfile: UserProfile | null | undefined;
    apiConfig: APIConfig;
    onBack: () => void;
    onOpenChat: () => void;
    onRelationChange: (relation: WeChatRelation) => void;
}

/** 微信添加好友：发验证消息，角色会回复并决定是否通过；也可直接成为好友。 */
export default function WeChatFriendRequestPage({ character, relation, userProfile, apiConfig, onBack, onOpenChat, onRelationChange }: Props) {
    const [thread, setThread] = useState<WeChatFriendRequestMessage[]>(relation.requestThread || []);
    const [status, setStatus] = useState(relation.status);
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const apply = (next: WeChatRelation) => {
        setThread(next.requestThread || []);
        setStatus(next.status);
        onRelationChange(next);
    };
    const blocked = status === 'blocked';
    const friend = status === 'friend';
    const send = async () => {
        const text = message.trim();
        if (!text || busy || friend || blocked) return;
        setBusy(true); setNotice(''); setMessage('');
        try {
            let next = await appendWeChatFriendRequestMessage(character.id, { role: 'user', text, at: Date.now() });
            apply(next);
            const reply = await generateWeChatFriendReply({ character, userProfile, apiConfig, thread: next.requestThread });
            next = await appendWeChatFriendRequestMessage(character.id, { role: 'character', text: reply.reply, at: Date.now() });
            if (reply.accepted && next.status !== 'blocked') next = await passWeChatFriendRequest(character.id);
            apply(next);
            setNotice(next.status === 'friend' ? '对方已通过你的好友验证，可以开始聊天了。' : '对方还没有通过验证，可以继续聊几句，或直接成为好友。');
        } catch (error) {
            setNotice(error instanceof Error ? `发送失败：${error.message}` : '发送失败，请稍后重试');
        } finally { setBusy(false); }
    };
    const becomeFriend = async () => {
        if (busy || friend || blocked) return;
        setBusy(true); setNotice('');
        try {
            const next = await passWeChatFriendRequest(character.id);
            apply(next);
            setNotice('已直接成为好友，可以开始聊天了。');
        } catch { setNotice('添加好友失败，请稍后重试'); }
        finally { setBusy(false); }
    };

    return <div className="flex h-full w-full flex-col overflow-hidden bg-[#ededed] text-slate-900" aria-label="添加朋友">
        <header className="shrink-0 bg-[#f7f7f7] px-3 pb-2" style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="relative flex h-10 items-center justify-center">
                <button type="button" aria-label="返回新消息" onClick={onBack} className="absolute left-0 flex h-9 items-center gap-0.5 rounded-full px-1 text-[15px] text-slate-700 active:bg-black/5">
                    <CaretLeft size={23} /><span>返回</span>
                </button>
                <h1 className="text-[19px] font-semibold tracking-wide">添加朋友</h1>
            </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 no-scrollbar">
            <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
                <TokenImg value={character.avatar} className="h-14 w-14 shrink-0 rounded-xl object-cover" alt="" />
                <div className="min-w-0 flex-1">
                    <div className="truncate text-[18px] font-semibold">{character.name || '未命名角色'}</div>
                    <p className="mt-0.5 truncate text-xs text-slate-400">{character.description || '角色'}</p>
                    <p className={`mt-1 text-xs font-medium ${friend ? 'text-emerald-600' : blocked ? 'text-rose-500' : 'text-amber-600'}`}>
                        {friend ? '已成为好友' : blocked ? '对方已将你拉黑' : status === 'pending' ? '等待对方通过验证' : '发送验证消息'}
                    </p>
                </div>
            </div>

            <div className="mt-4 space-y-2" aria-label="好友验证对话">
                {thread.length === 0 && <p className="pt-4 text-center text-xs leading-relaxed text-slate-400">{blocked ? '对方已将你拉黑，无法发送好友申请。' : friend ? '你们已经是好友了。' : '发一条验证消息，对方会回复你，也可能不会马上通过。'}</p>}
                {thread.map((entry, index) => <div key={`${entry.at}-${index}`} className={`flex ${entry.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[14px] leading-relaxed shadow-sm ${entry.role === 'user' ? 'rounded-br-md bg-[#95ec69] text-slate-900' : 'rounded-bl-md bg-white text-slate-800'}`}>
                        {entry.role === 'character' && <span className="mr-1 text-[11px] text-slate-400">{character.name}：</span>}{entry.text}
                    </div>
                </div>)}
                {busy && <div className="flex justify-start"><span className="rounded-2xl rounded-bl-md bg-white px-3 py-2 text-xs text-slate-400 shadow-sm">对方正在输入…</span></div>}
            </div>
            {notice && <p role="status" className="mt-3 text-center text-xs text-slate-500">{notice}</p>}
        </div>

        {friend ? <div className="shrink-0 border-t border-black/5 bg-[#f7f7f7] p-3" style={{ paddingBottom: 'calc(12px + var(--safe-bottom, 0px))' }}>
            <button type="button" onClick={onOpenChat} className="h-11 w-full rounded-xl bg-[#07c160] text-[16px] font-semibold text-white active:bg-[#06ad56]">发消息</button>
        </div> : !blocked ? <div className="shrink-0 border-t border-black/5 bg-[#f7f7f7] p-3" style={{ paddingBottom: 'calc(12px + var(--safe-bottom, 0px))' }}>
            <form onSubmit={event => { event.preventDefault(); void send(); }} className="flex items-center gap-2">
                <input value={message} onChange={event => setMessage(event.target.value)} aria-label="好友验证消息"
                    placeholder="发一条验证消息…" disabled={busy} autoFocus
                    className="h-11 min-w-0 flex-1 rounded-xl border-0 bg-white px-3 text-[15px] outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#07c160]/25" />
                <button type="submit" disabled={busy || !message.trim()} aria-label="发送验证消息" className="h-11 shrink-0 rounded-xl bg-[#07c160] px-4 text-[15px] font-semibold text-white disabled:opacity-40">发送</button>
            </form>
            <button type="button" disabled={busy} onClick={() => void becomeFriend()} className="mt-2 h-9 w-full text-[13px] font-medium text-[#576b95] active:opacity-60">直接成为好友</button>
        </div> : null}
    </div>;
}
