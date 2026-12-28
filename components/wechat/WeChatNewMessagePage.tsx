import React, { useMemo, useRef, useState } from 'react';
import { CaretLeft, ChatCircleDots, Plus, UsersThree } from '@phosphor-icons/react';
import type { CharacterGroup, CharacterProfile } from '../../types';
import type { WeChatRelation, WeChatFriendStatus } from '../../utils/wechatRelations';
import Switch from '../os/Switch';
import TokenImg from '../os/TokenImg';

const statusLabel: Record<WeChatFriendStatus, string> = {
    friend: '好友', stranger: '加好友', pending: '已申请', blocked: '已拉黑',
};

interface Props {
    characters: CharacterProfile[];
    characterGroups: CharacterGroup[];
    relations: Record<string, WeChatRelation>;
    allowStrangerRequests: boolean;
    newChatsRequireFriend: boolean;
    onBack: () => void;
    onCreateGroup: () => void;
    onOpenRoleChat: () => void;
    onOpenCharacter: (character: CharacterProfile) => void;
    onToggleAllowStrangerRequests: (next: boolean) => void;
    onToggleNewChatsRequireFriend: (next: boolean) => void;
}

/** 微信右上角「＋」→ 新消息：搜索并添加好友、开关陌生人主动来加，以及按分组找角色。 */
export default function WeChatNewMessagePage(props: Props) {
    const {
        characters, characterGroups, relations, allowStrangerRequests, newChatsRequireFriend,
        onBack, onCreateGroup, onOpenRoleChat, onOpenCharacter,
        onToggleAllowStrangerRequests, onToggleNewChatsRequireFriend,
    } = props;
    const [query, setQuery] = useState('');
    const searchRef = useRef<HTMLInputElement>(null);
    const normalized = query.trim().toLowerCase();
    const visible = useMemo(() => characters.filter(character =>
        !normalized || `${character.name} ${character.description || ''}`.toLowerCase().includes(normalized),
    ), [characters, normalized]);
    const sections = useMemo(() => {
        const known = new Set(characterGroups.map(group => group.id));
        const grouped = characterGroups
            .map(group => ({ id: group.id, name: group.name, characters: visible.filter(character => character.groupId === group.id) }))
            .filter(group => group.characters.length > 0);
        const ungrouped = visible.filter(character => !character.groupId || !known.has(character.groupId));
        if (ungrouped.length) grouped.push({ id: '__ungrouped', name: characterGroups.length ? '未分组' : '角色', characters: ungrouped });
        return grouped;
    }, [characterGroups, visible]);

    return <div className="flex h-full w-full flex-col overflow-hidden bg-[#f5f5f7] text-slate-900" aria-label="新消息">
        <header className="shrink-0 bg-[#f7f7f7] px-3 pb-2" style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="relative flex h-10 items-center justify-center">
                <button type="button" aria-label="返回微信" onClick={onBack} className="absolute left-0 flex h-9 items-center gap-0.5 rounded-full px-1 text-[15px] text-slate-700 active:bg-black/5">
                    <CaretLeft size={23} /><span>返回</span>
                </button>
                <h1 className="text-[19px] font-semibold tracking-wide">新消息</h1>
            </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-10 no-scrollbar">
            <div className="pt-3">
                <input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)}
                    aria-label="寻找联系人" placeholder="致：寻找联系人…"
                    className="h-12 w-full rounded-2xl border-0 bg-white px-4 text-[15px] text-slate-800 outline-none shadow-sm placeholder:text-slate-400 focus:ring-2 focus:ring-[#07c160]/25" />
            </div>

            <div className="mt-3 rounded-2xl bg-white px-4 py-3 shadow-sm">
                <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                        <div className="text-[16px] font-semibold">陌生人与小号</div>
                        <p className="mt-0.5 text-xs text-slate-400">角色可以主动来加你</p>
                    </div>
                    <button type="button" aria-label="查找新的联系人" onClick={() => searchRef.current?.focus()}
                        className="grid h-9 w-9 place-items-center rounded-full bg-[#e8f5fb] text-[#2b9bc6] active:bg-[#d7edf8]"><Plus size={20} weight="bold" /></button>
                    <Switch size="sm" aria-label="角色可以主动来加你" checked={allowStrangerRequests} onChange={onToggleAllowStrangerRequests} />
                </div>
            </div>

            <div className="mt-3 rounded-2xl bg-white px-4 py-3 shadow-sm">
                <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                        <div className="text-[16px] font-semibold">新对话默认先加好友</div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">开启后，当前身份还没聊过的角色（例如换个身份找同一个角色），点进去会先到添加好友页，要对方通过才能聊；已经聊过的不受影响。</p>
                    </div>
                    <Switch size="sm" aria-label="新对话默认先加好友" checked={newChatsRequireFriend} onChange={onToggleNewChatsRequireFriend} />
                </div>
            </div>

            <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-sm">
                <button type="button" onClick={onCreateGroup} className="flex w-full items-center gap-4 px-4 py-3 text-left active:bg-slate-50">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#0a84ff] text-white"><UsersThree size={26} weight="fill" /></span>
                    <span className="text-[17px] font-semibold">创建群聊</span>
                </button>
                <button type="button" onClick={onOpenRoleChat} className="flex w-full items-center gap-4 px-4 py-3 text-left active:bg-slate-50">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#c06a94] text-white"><ChatCircleDots size={26} weight="fill" /></span>
                    <span className="min-w-0 flex-1"><span className="block text-[17px] font-semibold">角色私聊</span><span className="mt-0.5 block text-xs text-slate-400">让两个角色（或角色和 NPC）一对一私聊，常驻消息栏</span></span>
                </button>
            </div>

            <p className="mt-4 px-1 text-[11px] leading-relaxed text-slate-400">新建的角色不会自动出现在微信聊天里，需要在这里点「加好友」。已有的好友不受影响。</p>

            {normalized && !sections.length && <p className="py-12 text-center text-sm text-slate-400">没有找到相关联系人。</p>}
            {sections.map(section => <section key={section.id} className="mt-4">
                <h2 className="px-1 pb-2 text-[15px] font-semibold text-slate-500">{section.name}</h2>
                <div className="overflow-hidden rounded-2xl bg-white shadow-sm divide-y divide-slate-100">
                    {section.characters.map(character => {
                        const relation = relations[character.id];
                        const status = relation?.status || 'stranger';
                        const incomingRequest = status === 'pending' && relation?.requestThread?.[0]?.role === 'character';
                        return <button type="button" key={character.id} data-new-message-character={character.id}
                            onClick={() => onOpenCharacter(character)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-50">
                            <TokenImg value={character.avatar} className="h-11 w-11 shrink-0 rounded-lg object-cover" alt="" />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[16px] font-medium text-slate-900">{character.name || '未命名角色'}</span>
                                <span className="mt-0.5 block truncate text-xs text-slate-400">{character.description || (character.isNpc ? 'NPC' : '角色')}</span>
                            </span>
                            <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${status === 'friend' ? 'bg-emerald-50 text-emerald-600' : status === 'pending' ? 'bg-amber-50 text-amber-600' : status === 'blocked' ? 'bg-rose-50 text-rose-500' : 'bg-[#e8f5fb] text-[#2b9bc6]'}`}>{incomingRequest ? '请求加你' : statusLabel[status]}</span>
                        </button>;
                    })}
                </div>
            </section>)}
        </div>
    </div>;
}
