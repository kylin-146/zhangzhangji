import React, { useMemo, useRef, useState } from 'react';
import {
    AddressBook, CaretLeft, CaretRight, ChatCircleDots, Compass, LinkSimple, MagnifyingGlass,
    Sparkle, UserCircle, X,
} from '@phosphor-icons/react';
import type { CharacterProfile, PhoneContact, PhoneEvidence } from '../types';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { parseTranscript } from '../utils/relationshipChat';

type Tab = 'chats' | 'contacts' | 'discover' | 'me';

type Props = {
    targetChar: CharacterProfile;
    records: PhoneEvidence[];
    contacts: PhoneContact[];
    socialRecords: PhoneEvidence[];
    userName?: string;
    refreshing?: boolean;
    sendToChat?: boolean;
    onBack: () => void;
    onRefresh: () => void;
    onOpenContact: (contact: PhoneContact) => void;
    onChatLongPress: (record: PhoneEvidence) => void;
    onBindRecord: (record: PhoneEvidence) => void;
    onClearChats: () => void;
    onOpenApiSettings: () => void;
    onToggleSendToChat: () => void;
    contactLabel?: (contact: PhoneContact) => string;
    contactAvatar?: (contact: PhoneContact) => string | undefined;
};

const tabTitle: Record<Tab, string> = { chats: '微聊', contacts: '通讯录', discover: '朋友圈', me: '我' };

const timeLabel = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
        return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}/${date.getDate()}`;
    return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
};

const CheckPhoneWeChat: React.FC<Props> = ({
    targetChar, records, contacts, socialRecords, userName, refreshing, sendToChat = true,
    onBack, onRefresh, onOpenContact, onChatLongPress, onBindRecord, onClearChats,
    onOpenApiSettings, onToggleSendToChat, contactLabel, contactAvatar,
}) => {
    const [tab, setTab] = useState<Tab>('chats');
    const [searchOpen, setSearchOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<PhoneEvidence | null>(null);
    const [selectedContact, setSelectedContact] = useState<PhoneContact | null>(null);
    const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const longPressFired = useRef(false);

    // 微聊内部层级：联系人资料 → 聊天详情 → 关闭搜索；收完才交给查手机外壳退回桌面。
    useLocalBackHandler(() => {
        if (selectedContact) { setSelectedContact(null); return true; }
        if (selected) { setSelected(null); return true; }
        if (searchOpen) { setSearchOpen(false); setQuery(''); return true; }
        return false;
    }, 60, !!(searchOpen || selected || selectedContact));

    const chatList = useMemo(() => records
        .filter(record => record.type === 'chat')
        .sort((a, b) => b.timestamp - a.timestamp), [records]);

    const displayName = (contact: PhoneContact) => contactLabel?.(contact) || contact.identity || contact.name;
    const avatarOf = (contact: PhoneContact) => contactAvatar?.(contact) || contact.avatar;
    const contactOf = (record: PhoneEvidence) => contacts.find(contact =>
        (record.contactId && contact.id === record.contactId)
        || contact.name.trim().toLowerCase() === record.title.trim().toLowerCase());

    const normalizedQuery = query.trim().toLowerCase();
    const previewOf = (record: PhoneEvidence) => {
        const segments = parseTranscript(record.detail);
        return segments.length ? segments[segments.length - 1].text : '...';
    };
    const visibleChats = chatList.filter(record => {
        if (!normalizedQuery) return true;
        return `${record.title} ${previewOf(record)}`.toLowerCase().includes(normalizedQuery);
    });
    const visibleContacts = useMemo(() => contacts
        .filter(contact => !userName || contact.name.trim().toLowerCase() !== userName.trim().toLowerCase())
        .filter(contact => !normalizedQuery || `${displayName(contact)} ${contact.identity || ''} ${contact.name}`.toLowerCase().includes(normalizedQuery))
        .sort((a, b) => (b.lastInteraction || b.createdAt) - (a.lastInteraction || a.createdAt)),
        [contacts, normalizedQuery, userName]);

    const changeTab = (next: Tab) => {
        setTab(next);
        setQuery('');
        setSearchOpen(false);
    };

    const clearPress = () => {
        if (pressTimer.current) clearTimeout(pressTimer.current);
        pressTimer.current = null;
    };
    const startPress = (record: PhoneEvidence) => {
        clearPress();
        longPressFired.current = false;
        pressTimer.current = setTimeout(() => {
            longPressFired.current = true;
            onChatLongPress(record);
        }, 520);
    };
    const back = () => {
        if (selectedContact) setSelectedContact(null);
        else if (selected) setSelected(null);
        else if (searchOpen) { setSearchOpen(false); setQuery(''); }
        else onBack();
    };

    const headerTitle = selectedContact ? displayName(selectedContact) : selected ? selected.title : tabTitle[tab];
    const showSearchButton = !selected && !selectedContact && (tab === 'chats' || tab === 'contacts');
    const openRecord = (record: PhoneEvidence) => {
        if (longPressFired.current) {
            longPressFired.current = false;
            return;
        }
        setSelectedContact(null);
        setSelected(record);
    };
    const openContactProfile = (contact: PhoneContact) => {
        setSelected(null);
        setSelectedContact(contact);
        setSearchOpen(false);
        setQuery('');
    };

    const renderHeader = () => (
        <header className="shrink-0 bg-white px-3" style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="relative flex h-12 items-center justify-center">
                <button type="button" aria-label={selectedContact ? '返回通讯录' : selected ? '返回聊天列表' : searchOpen ? '关闭搜索' : '放下手机'} onClick={back}
                    className="absolute left-0 flex h-9 w-9 items-center justify-center rounded-full text-slate-800 active:bg-black/5">
                    <CaretLeft size={24} weight="regular" />
                </button>
                <h1 className="max-w-[58%] truncate text-center text-[19px] font-semibold tracking-[0.02em] text-slate-900">{headerTitle}</h1>
                <div className="absolute right-0 flex items-center">
                    {showSearchButton && (
                        <button type="button" aria-label={tab === 'chats' ? '搜索聊天' : '搜索联系人'}
                            onClick={() => { setSearchOpen(open => !open); setQuery(''); }}
                            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-black/5">
                            <MagnifyingGlass size={22} weight="regular" />
                        </button>
                    )}
                    {!selected && !selectedContact && tab === 'chats' && (
                        <button type="button" aria-label="更新微聊" disabled={refreshing} onClick={onRefresh}
                            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-black/5 disabled:opacity-50">
                            {refreshing
                                ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
                                : <Sparkle size={23} weight="regular" />}
                        </button>
                    )}
                </div>
            </div>
            {!selected && !selectedContact && searchOpen && (tab === 'chats' || tab === 'contacts') && (
                <div className="mb-2 flex h-9 items-center gap-1.5 rounded-lg bg-[#f3f3f3] px-2.5 text-slate-400">
                    <MagnifyingGlass size={16} />
                    <input aria-label={tab === 'chats' ? '搜索聊天' : '搜索联系人'} value={query}
                        onChange={event => setQuery(event.target.value)} autoFocus placeholder="搜索"
                        className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400" />
                    {query && (
                        <button type="button" aria-label="清空搜索" onClick={() => setQuery('')} className="text-slate-400">
                            <X size={15} />
                        </button>
                    )}
                </div>
            )}
        </header>
    );

    const renderChats = () => (
        <div className="min-h-0 flex-1 overflow-y-auto bg-white no-scrollbar overscroll-contain" aria-label="微聊会话列表">
            {visibleChats.length === 0 && (
                <div className="py-24 text-center text-sm text-slate-400">
                    {chatList.length === 0 ? '还没有聊天记录' : '没有找到相关聊天'}
                </div>
            )}
            {visibleChats.map(record => {
                const contact = contactOf(record);
                const avatar = contact ? avatarOf(contact) : undefined;
                return (
                    <button key={record.id} type="button" aria-label={`打开与${record.title}的聊天`}
                        onClick={() => openRecord(record)}
                        onPointerDown={() => startPress(record)} onPointerUp={clearPress}
                        onPointerCancel={clearPress} onPointerLeave={clearPress}
                        onContextMenu={event => { event.preventDefault(); onChatLongPress(record); }}
                        className="flex w-full select-none items-center gap-3 border-b border-black/[0.045] bg-white px-4 py-3.5 text-left active:bg-black/[0.025]">
                        {avatar ? (
                            <TokenImg value={avatar} alt="" className="h-12 w-12 shrink-0 rounded-[10px] object-cover" />
                        ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] bg-[#dfe7f1] text-[18px] font-semibold text-[#8b9caf]">
                                {record.title.slice(0, 1) || '相'}
                            </div>
                        )}
                        <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-3">
                                <span className="truncate text-[15px] font-medium leading-5 text-slate-900">{record.title}</span>
                                <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{timeLabel(record.timestamp)}</span>
                            </div>
                            <div className="mt-1 truncate text-[13px] leading-5 text-slate-400">{previewOf(record)}</div>
                        </div>
                    </button>
                );
            })}
        </div>
    );

    const renderContacts = () => (
        <div className="min-h-0 flex-1 overflow-y-auto bg-white no-scrollbar overscroll-contain" aria-label="微聊通讯录">
            {visibleContacts.length === 0 && <div className="py-24 text-center text-sm text-slate-400">还没有联系人</div>}
            {visibleContacts.map(contact => {
                const avatar = avatarOf(contact);
                return (
                    <button key={contact.id} type="button" aria-label={`查看联系人${displayName(contact)}`}
                        onClick={() => openContactProfile(contact)}
                        className="flex w-full items-center gap-3 border-b border-black/[0.045] bg-white px-4 py-3 text-left active:bg-black/[0.025]">
                        {avatar ? (
                            <TokenImg value={avatar} alt="" className="h-11 w-11 shrink-0 rounded-[9px] object-cover" />
                        ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[9px] bg-[#dfe7f1] text-[17px] font-semibold text-[#8b9caf]">
                                {displayName(contact).slice(0, 1) || '友'}
                            </div>
                        )}
                        <div className="min-w-0 flex-1">
                            <div className="truncate text-[15px] font-medium text-slate-900">{displayName(contact)}</div>
                            <div className="mt-0.5 truncate text-[12px] text-slate-400">{contact.identity || (contact.kind === 'real' ? '角色联系人' : '手机联系人')}</div>
                        </div>
                    </button>
                );
            })}
        </div>
    );

    const renderDiscover = () => (
        <div className="min-h-0 flex-1 overflow-y-auto bg-white no-scrollbar overscroll-contain" aria-label="微聊朋友圈">
            {socialRecords.length === 0 && <div className="py-24 text-center text-sm text-slate-400">还没有朋友圈动态</div>}
            {socialRecords.map(record => (
                <article key={record.id} className="flex gap-3 border-b border-black/[0.045] bg-white px-4 py-4">
                    {targetChar.avatar ? (
                        <TokenImg value={targetChar.avatar} alt="" className="h-11 w-11 shrink-0 rounded-[9px] object-cover" />
                    ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[9px] bg-[#dfe7f1] text-[17px] font-semibold text-[#8b9caf]">{targetChar.name.slice(0, 1)}</div>
                    )}
                    <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[14px] font-medium text-[#586b95]">{targetChar.name}</span>
                            <span className="shrink-0 text-[11px] text-slate-400">{timeLabel(record.timestamp)}</span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-7 text-slate-800">{record.detail}</p>
                        <div className="mt-2 flex items-center gap-5 text-[12px] text-slate-400">
                            <span className="flex items-center gap-1"><ChatCircleDots size={15} /> {1 + (record.id.length % 12)}</span>
                        </div>
                    </div>
                </article>
            ))}
        </div>
    );

    const renderMe = () => (
        <div className="min-h-0 flex-1 overflow-y-auto bg-white no-scrollbar overscroll-contain" aria-label="微聊我">
            <div className="flex items-center gap-4 px-5 py-7">
                {targetChar.avatar ? (
                    <TokenImg value={targetChar.avatar} alt="" className="h-16 w-16 rounded-[12px] object-cover" />
                ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-[12px] bg-[#dfe7f1] text-[24px] font-semibold text-[#8b9caf]">{targetChar.name.slice(0, 1)}</div>
                )}
                <div className="min-w-0">
                    <div className="truncate text-[20px] font-semibold text-slate-900">{targetChar.name}</div>
                    <div className="mt-1 text-[12px] text-slate-400">微聊号：wx_{targetChar.id.slice(-8)}</div>
                    <div className="mt-0.5 text-[12px] text-slate-400">手机主人</div>
                </div>
            </div>
            <div className="border-t border-black/5">
                <button type="button" onClick={onToggleSendToChat}
                    className="flex w-full items-center justify-between border-b border-black/5 px-5 py-4 text-left active:bg-black/[0.02]">
                    <span className="text-[14px] text-slate-800">同步到私聊</span>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] ${sendToChat ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400'}`}>
                        {sendToChat ? '已开启' : '已关闭'}
                    </span>
                </button>
                <button type="button" onClick={onOpenApiSettings}
                    className="flex w-full items-center justify-between border-b border-black/5 px-5 py-4 text-left active:bg-black/[0.02]">
                    <span className="text-[14px] text-slate-800">查手机 API 设置</span>
                    <CaretRight size={17} className="text-slate-300" />
                </button>
                <button type="button" onClick={onClearChats} disabled={chatList.length === 0}
                    className="flex w-full items-center justify-between border-b border-black/5 px-5 py-4 text-left active:bg-black/[0.02] disabled:opacity-40">
                    <span className="text-[14px] text-slate-800">清空聊天记录</span>
                    <span className="text-[12px] text-slate-400">{chatList.length ? `${chatList.length} 条` : '暂无'}</span>
                </button>
            </div>
            <p className="px-5 py-6 text-center text-[11px] leading-relaxed text-slate-300">这是 {targetChar.name} 手机里的微聊</p>
        </div>
    );

    const renderContactProfile = () => {
        if (!selectedContact) return null;
        const contact = selectedContact;
        const avatar = avatarOf(contact);
        const label = displayName(contact);
        const recentChats = chatList.filter(record => contactOf(record)?.id === contact.id).slice(0, 3);
        const affinityText = contact.affinity > 0 ? `+${contact.affinity}` : String(contact.affinity);
        return (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-checkphone-wechat-contact="true">
                {renderHeader()}
                <div className="min-h-0 flex-1 overflow-y-auto bg-[#f7f7f7] no-scrollbar overscroll-contain">
                    <div className="flex flex-col items-center bg-white px-6 pb-6 pt-7">
                        {avatar ? (
                            <TokenImg value={avatar} alt="" className="h-[72px] w-[72px] rounded-[14px] object-cover" />
                        ) : (
                            <div className="flex h-[72px] w-[72px] items-center justify-center rounded-[14px] bg-[#dfe7f1] text-[26px] font-semibold text-[#8b9caf]">{label.slice(0, 1) || '友'}</div>
                        )}
                        <div className="mt-3 text-center text-[19px] font-semibold text-slate-900">{label}</div>
                        <div className="mt-1 text-[12px] text-slate-400">{contact.identity || (contact.kind === 'real' ? '角色联系人' : '手机联系人')}</div>
                        <div className="mt-1 text-[11px] text-slate-400">微聊号：wx_{contact.id.slice(-8)}</div>
                    </div>
                    <div className="mt-2 bg-white">
                        <div className="flex items-center justify-between border-b border-black/[0.045] px-5 py-3.5">
                            <span className="text-[13px] text-slate-400">关系</span>
                            <span className="max-w-[68%] truncate text-[13px] text-slate-700">{contact.identity || '未填写'}</span>
                        </div>
                        <div className="flex items-center justify-between border-b border-black/[0.045] px-5 py-3.5">
                            <span className="text-[13px] text-slate-400">机主的备注</span>
                            <span className="max-w-[68%] truncate text-right text-[13px] text-slate-700">{contact.note || '未填写'}</span>
                        </div>
                        <div className="flex items-center justify-between border-b border-black/[0.045] px-5 py-3.5">
                            <span className="text-[13px] text-slate-400">好感度</span>
                            <span className={`text-[13px] font-medium ${contact.affinity >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{affinityText}</span>
                        </div>
                        {contact.learned && (
                            <div className="flex items-start justify-between gap-4 border-b border-black/[0.045] px-5 py-3.5">
                                <span className="shrink-0 text-[13px] text-slate-400">机主的印象</span>
                                <span className="text-right text-[13px] leading-5 text-slate-700">{contact.learned}</span>
                            </div>
                        )}
                    </div>
                    <div className="mt-3 bg-white">
                        <div className="border-b border-black/[0.045] px-5 py-3 text-[12px] text-slate-400">最近聊天</div>
                        {recentChats.length === 0 && <div className="px-5 py-7 text-center text-[12px] text-slate-400">还没有聊天记录</div>}
                        {recentChats.map(record => (
                            <button key={record.id} type="button" onClick={() => { setSelectedContact(null); setSelected(record); }}
                                className="flex w-full items-center gap-3 border-b border-black/[0.045] px-5 py-3 text-left active:bg-black/[0.02]">
                                <div className="min-w-0 flex-1">
                                    <div className="truncate text-[13px] text-slate-800">{previewOf(record)}</div>
                                    <div className="mt-0.5 text-[10px] text-slate-400">{timeLabel(record.timestamp)}</div>
                                </div>
                                <CaretRight size={15} className="text-slate-300" />
                            </button>
                        ))}
                    </div>
                    <div className="px-4 py-5">
                        <button type="button" onClick={() => onOpenContact(contact)}
                            className="w-full rounded-lg border border-black/10 bg-white py-2.5 text-[13px] font-medium text-slate-700 active:bg-black/[0.02]">
                            查看完整关系资料
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    const renderChatDetail = () => {
        if (!selected) return null;
        const parsed = parseTranscript(selected.detail).map(item => ({ isMe: item.isMe, content: item.text }));
        const contact = contactOf(selected);
        const partnerAvatar = contact ? avatarOf(contact) : undefined;
        return (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-checkphone-wechat-detail="true">
                {renderHeader()}
                <div className="min-h-0 flex-1 overflow-y-auto bg-[#ededed] px-4 py-4 no-scrollbar overscroll-contain" aria-label="聊天记录">
                    {parsed.length === 0 && <div className="py-20 text-center text-sm text-slate-400">这段聊天没有文字内容</div>}
                    <div className="space-y-4">
                        {parsed.map((message, index) => (
                            <div key={index} className={`flex items-end gap-2 ${message.isMe ? 'justify-end' : 'justify-start'}`}>
                                {!message.isMe && (
                                    partnerAvatar ? <TokenImg value={partnerAvatar} alt="" className="h-9 w-9 shrink-0 rounded-[7px] object-cover" />
                                        : <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] bg-[#dfe7f1] text-[14px] font-semibold text-[#8b9caf]">{selected.title.slice(0, 1)}</div>
                                )}
                                <div className={`max-w-[72%] break-words rounded-[8px] px-3.5 py-2.5 text-[14px] leading-6 ${message.isMe ? 'bg-[#95ec69] text-slate-900' : 'bg-white text-slate-800'}`}>
                                    {message.content}
                                </div>
                                {message.isMe && (
                                    targetChar.avatar
                                        ? <TokenImg value={targetChar.avatar} alt="" className="h-9 w-9 shrink-0 rounded-[7px] object-cover" />
                                        : <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] bg-[#dfe7f1] text-[14px] font-semibold text-[#8b9caf]">{targetChar.name.slice(0, 1)}</div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
                <div className="shrink-0 border-t border-black/5 bg-white px-4 py-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}>
                    <button type="button" onClick={() => onBindRecord(selected)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-black/10 bg-white py-2.5 text-[13px] font-medium text-slate-700 active:bg-black/[0.02]">
                        <LinkSimple size={16} /> 绑定到联系人
                    </button>
                    <p className="mt-2 text-center text-[10px] text-slate-400">历史记录 · 只读</p>
                </div>
            </div>
        );
    };

    const content = () => {
        if (tab === 'chats') return renderChats();
        if (tab === 'contacts') return renderContacts();
        if (tab === 'discover') return renderDiscover();
        return renderMe();
    };

    return (
        <div className="absolute inset-0 flex flex-col overflow-hidden bg-white text-slate-900" data-checkphone-wechat="true" data-statusbar-tone="dark">
            {selectedContact ? (
                renderContactProfile()
            ) : selected ? (
                renderChatDetail()
            ) : (
                <>
                    {renderHeader()}
                    {content()}
                    <nav aria-label="微聊底部导航" className="grid shrink-0 grid-cols-4 border-t border-black/5 bg-[#f7f7f7]" style={{ paddingBottom: 'var(--safe-bottom)' }}>
                        {([
                            { id: 'chats' as const, label: '消息', Icon: ChatCircleDots },
                            { id: 'contacts' as const, label: '通讯录', Icon: AddressBook },
                            { id: 'discover' as const, label: '朋友圈', Icon: Compass },
                            { id: 'me' as const, label: '我', Icon: UserCircle },
                        ]).map(({ id, label, Icon }) => {
                            const active = tab === id;
                            return (
                                <button key={id} type="button" aria-label={label} aria-current={active ? 'page' : undefined} onClick={() => changeTab(id)}
                                    className={`mx-1 my-1 flex flex-col items-center gap-0.5 rounded-[12px] py-1.5 text-[10px] ${active ? 'bg-white text-[#7f7f7f]' : 'text-[#b2b2b2]'}`}>
                                    <Icon size={24} weight={active ? 'fill' : 'regular'} />
                                    <span>{label}</span>
                                </button>
                            );
                        })}
                    </nav>
                </>
            )}
        </div>
    );
};

export default CheckPhoneWeChat;
