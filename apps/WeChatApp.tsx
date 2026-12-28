import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
    AddressBook, CaretDown, CaretLeft, ChatCircleDots, Compass, MagnifyingGlass, PictureInPicture, Plus, Star, UserCircle, UserPlus, UsersThree, X,
} from '@phosphor-icons/react';
import { closeFloatingWeChat, collapseFloatingWeChat, consumeFloatingWeChatChatRequest, minimizeFloatingWeChat, openFloatingWeChat, peekFloatingWeChatChatRequest } from '../utils/floatingWeChatWindow';
import { useOS } from '../context/OSContext';
import { AppID, type CharacterGroup, type CharacterProfile, type GroupProfile } from '../types';
import TokenImg from '../components/os/TokenImg';
import { appShortcutLaunch } from '../utils/appShortcutLaunch';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { loadWeChatConversations, type WeChatConversation, type RoleChatPair } from '../utils/wechatConversations';
import RoleChatApp from './RoleChatApp';
import WeChatMoments from './WeChatMoments';
import WeChatMe from './WeChatMe';
import WeChatWallet from './WeChatWallet';
import WeChatNewMessagePage from '../components/wechat/WeChatNewMessagePage';
import WeChatFriendRequestPage from '../components/wechat/WeChatFriendRequestPage';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { DB } from '../utils/db';
import { readAllChatRecordIds } from '../utils/chatRecordManagement';
import { CHAT_CLEANUP_CONFIRMATION, deleteChatHistoryCleanup, prepareChatHistoryCleanupByIds } from '../utils/chatHistoryCleanup';
import { markAmsgStateDirty } from '../utils/amsgStateSync';
import {
  type WeChatConversationPrefs, conversationPrefKey, hideWeChatConversation, isWeChatConversationHidden,
  loadWeChatConversationPrefs, saveWeChatConversationPrefs, toggleWeChatConversationPin, toggleWeChatPinnedCollapsed,
} from '../utils/wechatConversationPrefs';
import { maybeTriggerRelationshipRoleChats } from '../features/roleChat/auto';
import { acceptWeChatFriend, blockWeChatFriend, getWeChatChatGate, migrateLegacyWeChatFriends, readWeChatRelation, removeWeChatFriend, requestWeChatFriend, setWeChatRelation, type WeChatRelation } from '../utils/wechatRelations';
import { loadWeChatExperienceGlobal, resolveWeChatExperienceSettings, saveWeChatExperienceGlobal, type WeChatExperienceGlobal } from '../utils/wechatExperienceSettings';
import { DEFAULT_WECHAT_EXPERIENCE_GLOBAL } from '../utils/wechatExperienceSettings';
import { getWeChatInteractionStats, loadWeChatInteractionIcons, resolveWeChatInteractionBadges, type WeChatInteractionBadge } from '../utils/wechatInteraction';

const Chat = lazy(() => import('./Chat'));

type Tab = 'chats' | 'contacts' | 'discover' | 'me';
const TAB_KEY = 'xiaoshouji_wechat_tab_v1';
const tabTitle: Record<Tab, string> = { chats: '微信', contacts: '通讯录', discover: '发现', me: '我' };

function formatConversationTime(timestamp: number): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  const two = (value: number) => String(value).padStart(2, '0');
  if (sameDay) return `${two(date.getHours())}:${two(date.getMinutes())}`;
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}/${date.getDate()}`;
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

const Avatar: React.FC<{ value?: string; label: string; group?: boolean; size?: 'sm' | 'md' }> = ({ value, label, group, size = 'md' }) => {
  const cls = size === 'sm' ? 'h-10 w-10 rounded-lg' : 'h-12 w-12 rounded-xl';
  if (value) return <TokenImg value={value} className={`${cls} shrink-0 object-cover`} />;
  return <div className={`${cls} shrink-0 flex items-center justify-center text-white ${group ? 'bg-[#7aa66a]' : 'bg-[#5c8f6b]'}`} aria-hidden="true">
    {group ? <UsersThree size={size === 'sm' ? 20 : 24} weight="fill" /> : <span className="text-lg font-medium">{label.slice(0, 1) || '?'}</span>}
  </div>;
};

const SWIPE_ACTION_WIDTH = 148;

const SwipeConversationRow: React.FC<{
  item: WeChatConversation;
  unread: number;
  pinned: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpen: () => void;
  onPin: () => void;
  onDelete: () => void;
}> = ({ item, unread, pinned, open, onOpenChange, onOpen, onPin, onDelete }) => {
  const [offset, setOffset] = useState(0);
  const start = useRef<{ x: number; y: number; base: number } | null>(null);
  const dragged = useRef(false);
  useEffect(() => { if (!open) setOffset(0); }, [open]);

  const finish = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!start.current) return;
    start.current = null;
    const next = offset >= SWIPE_ACTION_WIDTH / 2
      ? SWIPE_ACTION_WIDTH
      : offset <= -SWIPE_ACTION_WIDTH / 2 ? -SWIPE_ACTION_WIDTH : 0;
    setOffset(next);
    onOpenChange(next !== 0);
    if (dragged.current) {
      window.setTimeout(() => { dragged.current = false; }, 250);
      try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
    }
  };

  const actions = (side: 'left' | 'right') => <>
    <button type="button" key={`pin-${side}`} onClick={() => { onOpenChange(false); onPin(); }} className="flex w-[74px] flex-col items-center justify-center gap-1 text-xs font-bold text-white">
      <Star size={18} weight={pinned ? 'fill' : 'regular'} />
      {pinned ? '取消置顶' : '置顶'}
    </button>
    <button type="button" key={`delete-${side}`} onClick={() => { onOpenChange(false); onDelete(); }} className="flex w-[74px] flex-col items-center justify-center gap-1 text-xs font-bold text-white">
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="h-5 w-5"><path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
      删除
    </button>
  </>;

  const time = formatConversationTime(item.timestamp);
  return <div className={`relative overflow-hidden ${pinned ? 'bg-[#dadada]' : 'bg-[#fa5151]'}`} data-wechat-conversation-pinned={pinned ? 'true' : 'false'}>
    <div className="absolute inset-y-0 left-0 flex bg-[#fa5151]" style={{ width: SWIPE_ACTION_WIDTH }} aria-hidden={!open}>
      {actions('left')}
    </div>
    <div className="absolute inset-y-0 right-0 flex bg-[#fa5151]" style={{ width: SWIPE_ACTION_WIDTH }} aria-hidden={!open}>
      {actions('right')}
    </div>
    <button
      type="button"
      data-wechat-conversation-kind={item.kind}
      aria-label={`${item.name}${pinned ? '，已置顶' : ''}`}
      onPointerDown={event => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        start.current = { x: event.clientX, y: event.clientY, base: offset };
        dragged.current = false;
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
      }}
      onPointerMove={event => {
        if (!start.current) return;
        const dx = event.clientX - start.current.x;
        const dy = event.clientY - start.current.y;
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) return;
        if (Math.abs(dx) > 8) dragged.current = true;
        setOffset(Math.max(-SWIPE_ACTION_WIDTH, Math.min(SWIPE_ACTION_WIDTH, start.current.base + dx)));
      }}
      onPointerUp={finish}
      onPointerCancel={event => { start.current = null; dragged.current = false; setOffset(0); onOpenChange(false); try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* ignore */ } }}
      onClick={event => {
        if (dragged.current) { event.preventDefault(); return; }
        if (open) { onOpenChange(false); return; }
        onOpen();
      }}
      className={`relative flex w-full touch-pan-y items-center gap-3 px-4 py-3 text-left transition-transform duration-150 ${pinned ? 'bg-gradient-to-b from-[#f7f7f7] via-[#ececec] to-[#dadada] active:from-[#eeeeee] active:via-[#e4e4e4] active:to-[#d0d0d0]' : 'bg-white active:bg-slate-100'}`}
      style={{ transform: `translateX(${offset}px)` }}
    >
      <span className="relative shrink-0">
        <Avatar value={item.avatar} label={item.name} group={item.kind === 'group'} />
        {unread > 0 && <span aria-label={`${unread} 条未读`} className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#fa5151] px-1 text-[10px] font-semibold leading-none text-white">{unread > 99 ? '99+' : unread}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[15px] font-medium text-slate-900">{item.name}</span>
          {pinned && <span className="shrink-0 rounded bg-white/75 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">置顶</span>}
          {item.kind === 'group' && <span className="shrink-0 rounded bg-[#e9f5ec] px-1.5 py-0.5 text-[10px] text-[#3c8b51]">群聊</span>}
          {item.kind === 'roleChat' && <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">角色私聊</span>}
        </span>
        <span className={`mt-0.5 block truncate text-xs ${pinned ? 'text-slate-500' : 'text-slate-400'}`}>{item.preview || '暂无消息'}</span>
      </span>
      <span className={`shrink-0 self-start pt-1 text-[10px] ${pinned ? 'text-slate-400' : 'text-slate-300'}`}>{time}</span>
    </button>
  </div>;
};

const WeChatApp: React.FC<{ floating?: boolean; floatingFullscreen?: boolean }> = ({ floating = false, floatingFullscreen = false }) => {
  const { characters, groups, closeApp, openApp, setActiveCharacterId, unreadMessages, userProfile, realtimeConfig, apiConfig, clearUnread, addToast } = useOS();
  const [tab, setTab] = useState<Tab>(() => {
    try {
      const saved = localStorage.getItem(TAB_KEY);
      if (saved === 'contacts' || saved === 'discover' || saved === 'me') return saved;
      return 'chats';
    } catch { return 'chats'; }
  });
  const [conversations, setConversations] = useState<WeChatConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [roleChatRoute, setRoleChatRoute] = useState<{ mode: 'picker' } | { mode: 'pair'; pair: RoleChatPair } | null>(null);
  const [chatRoute, setChatRoute] = useState<{ kind: 'char'; characterId: string } | null>(() => {
    if (!floating) return null;
    const characterId = peekFloatingWeChatChatRequest();
    return characterId ? { kind: 'char', characterId } : null;
  });
  const [walletOpen, setWalletOpen] = useState(false);
  const [conversationVersion, setConversationVersion] = useState(0);
  const [statusTone, setStatusTone] = useState<'light' | 'dark'>(() => tab === 'discover' ? 'light' : 'dark');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [prefs, setPrefs] = useState<WeChatConversationPrefs>({ pinned: [], hidden: {}, pinnedCollapsed: false });
  const [openConversationKey, setOpenConversationKey] = useState<string | null>(null);
  const [roleChatAutoVersion, setRoleChatAutoVersion] = useState(0);
  const [relations, setRelations] = useState<Record<string, WeChatRelation>>({});
  const [newMessageOpen, setNewMessageOpen] = useState(false);
  const [friendRequestId, setFriendRequestId] = useState<string | null>(null);
  const [characterGroups, setCharacterGroups] = useState<CharacterGroup[]>([]);
  const [interactionBadges, setInteractionBadges] = useState<Record<string, WeChatInteractionBadge[]>>({});
  const [globalExperience, setGlobalExperience] = useState<WeChatExperienceGlobal>(DEFAULT_WECHAT_EXPERIENCE_GLOBAL);
  const proactiveRoleChatRef = useRef(false);
  const { requestConfirm, confirmDialog } = useConfirmDialog({ portal: true });

  useEffect(() => {
    let active = true;
    DB.getCharacterGroups().then(groups => { if (active) setCharacterGroups(groups); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!floating) return;
    consumeFloatingWeChatChatRequest();
    const openChat = () => {
      const characterId = consumeFloatingWeChatChatRequest();
      if (characterId) setChatRoute({ kind: 'char', characterId });
    };
    window.addEventListener('floating-wechat-open-chat', openChat);
    return () => window.removeEventListener('floating-wechat-open-chat', openChat);
  }, [floating]);

  useEffect(() => {
    try { localStorage.setItem(TAB_KEY, tab); } catch { /* ignore */ }
  }, [tab]);

  useEffect(() => {
    setPlusMenuOpen(false);
    setSearchQuery('');
    setSearchOpen(false);
    setStatusTone(tab === 'discover' ? 'light' : 'dark');
  }, [tab]);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [searchOpen]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    loadWeChatConversations(characters, groups)
      .then(value => { if (active) setConversations(value); })
      .catch(() => { if (active) setError('聊天列表读取失败，请重新打开。'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [characters, groups, conversationVersion]);

  useEffect(() => {
    let active = true;
    loadWeChatConversationPrefs().then(value => { if (active) setPrefs(value); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function refresh() {
      await migrateLegacyWeChatFriends(characters.map(character => character.id));
      const global = await loadWeChatExperienceGlobal();
      const entries = await Promise.all(characters.map(async character => {
        const relation = await readWeChatRelation(character.id);
        const settings = resolveWeChatExperienceSettings(character.wechatExperienceSettings).interaction;
        const badges = settings.enabled
          ? resolveWeChatInteractionBadges(await getWeChatInteractionStats(character.id), settings, global, await loadWeChatInteractionIcons(character.id)) : [];
        return [character.id, relation, badges] as const;
      }));
      if (!active) return;
      setGlobalExperience(global);
      setRelations(Object.fromEntries(entries.map(([id, relation]) => [id, relation])));
      setInteractionBadges(Object.fromEntries(entries.map(([id, , badges]) => [id, badges])));
    }
    void refresh().catch(() => { if (active) setError('微信关系读取失败，请重新打开。'); });
    const onGlobalChange = () => { void refresh().catch(() => {}); };
    window.addEventListener('wechat-experience-global-changed', onGlobalChange);
    return () => { active = false; window.removeEventListener('wechat-experience-global-changed', onGlobalChange); };
  }, [characters, conversationVersion]);

  useEffect(() => {
    const onAutoChat = () => {
      setConversationVersion(version => version + 1);
      setRoleChatAutoVersion(version => version + 1);
    };
    window.addEventListener('role-chat-auto-updated', onAutoChat);
    return () => window.removeEventListener('role-chat-auto-updated', onAutoChat);
  }, []);

  useEffect(() => {
    if (proactiveRoleChatRef.current || !characters.length) return;
    proactiveRoleChatRef.current = true;
    void maybeTriggerRelationshipRoleChats({ characters, user: userProfile, api: apiConfig })
      .then(triggered => {
        if (triggered) {
          setConversationVersion(version => version + 1);
          setRoleChatAutoVersion(version => version + 1);
        }
      })
      .catch(() => { /* 关系主动私聊失败不影响微信列表 */ });
  }, [characters, userProfile, apiConfig]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const totalUnread = useMemo(
    () => Object.values(unreadMessages).reduce((sum, value) => sum + (value || 0), 0),
    [unreadMessages],
  );
  const visibleConversations = useMemo(() => {
    const ordered = [...conversations]
      .filter(item => !isWeChatConversationHidden(item, prefs))
      // 只有加了好友的角色才出现在微信聊天列表；新建的角色是陌生人不自动进来。
      .filter(item => item.kind !== 'char' || relations[item.id]?.status === 'friend')
      .filter(item => !normalizedSearch || `${item.name} ${item.preview}`.toLowerCase().includes(normalizedSearch))
      .sort((a, b) => {
        const ak = conversationPrefKey(a), bk = conversationPrefKey(b);
        const ai = prefs.pinned.indexOf(ak), bi = prefs.pinned.indexOf(bk);
        if (ai !== -1 || bi !== -1) {
          if (ai === -1) return 1;
          if (bi === -1) return -1;
          return ai - bi;
        }
        return b.timestamp - a.timestamp || a.name.localeCompare(b.name, 'zh-CN');
      });
    return ordered;
  }, [conversations, normalizedSearch, prefs, relations]);

  const changeTab = (next: Tab) => {
    setPlusMenuOpen(false);
    setSearchQuery('');
    setTab(next);
  };
  // 悬浮窗里的微信跳去私聊/群聊/其他 App 时，先把微信缩成气泡，避免小窗盖在刚打开的全屏页面上。
  const openWeChatDestination = (appId: AppID) => {
    if (floating) minimizeFloatingWeChat();
    openApp(appId);
  };
  // 「新消息 / 创建群聊」和加号菜单的「发起群聊」都直接进入建群页，不先落在群聊列表。
  const startGroupCreation = () => {
    setNewMessageOpen(false);
    setPlusMenuOpen(false);
    appShortcutLaunch.request({ appId: AppID.GroupChat, action: 'createGroup' });
    openWeChatDestination(AppID.GroupChat);
  };
  const openSearch = () => {
    setPlusMenuOpen(false);
    setSearchQuery('');
    setSearchOpen(true);
  };
  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery('');
  };
  const handleHeaderBack = () => {
    if (!floating) { closeApp(); return; }
    // 星标始终是「返回桌面」：关闭当前悬浮微信，直接回到桌面。
    // 想保留进度缩小成气泡请用小窗条上的收起按钮；全屏时可用「变回悬浮窗」。
    closeFloatingWeChat();
  };
  const openCharacter = async (character: CharacterProfile) => {
    closeSearch();
    try {
      const relation = relations[character.id] ?? await readWeChatRelation(character.id);
      // 新角色先走加好友：不再因为好友门禁关着就直接进聊天。成为好友后才出现在会话列表里。
      if (relation.status !== 'friend') {
        if (relation.status === 'blocked') { addToast('对方已将你拉黑', 'error'); return; }
        setFriendRequestId(character.id);
        setNewMessageOpen(true);
        setPlusMenuOpen(false);
        return;
      }
      const settings = resolveWeChatExperienceSettings(character.wechatExperienceSettings).relationship;
      const gate = await getWeChatChatGate(character.id, {
        ...settings,
        friendGate: settings.friendGate || globalExperience.relationship.newChatsRequireFriend,
      });
      if (!gate.allowed) {
        addToast(gate.reason === 'blocked' ? '对方已将你拉黑' : gate.reason === 'locked' ? '这段聊天已被锁定' : '先添加好友才能聊天', 'error');
        return;
      }
      setActiveCharacterId(character.id);
      setNewMessageOpen(false);
      setFriendRequestId(null);
      // 从微信进入的私聊留在微信 App 内（全屏或悬浮窗都走同一个聊天路由），返回仍是微信。
      setChatRoute({ kind: 'char', characterId: character.id });
    } catch { addToast('联系人状态读取失败，请重试', 'error'); }
  };
  const openFriendRequest = (character: CharacterProfile) => {
    closeSearch();
    setPlusMenuOpen(false);
    setNewMessageOpen(true);
    setFriendRequestId(character.id);
  };
  const openFriendChat = (character: CharacterProfile) => {
    setActiveCharacterId(character.id);
    setFriendRequestId(null);
    setNewMessageOpen(false);
    setChatRoute({ kind: 'char', characterId: character.id });
  };
  const updateFriendRelation = (characterId: string, relation: WeChatRelation) => {
    setRelations(current => ({ ...current, [characterId]: relation }));
  };
  const updateRelationshipSetting = async (patch: Partial<WeChatExperienceGlobal['relationship']>) => {
    const next = { ...globalExperience, relationship: { ...globalExperience.relationship, ...patch } };
    setGlobalExperience(next);
    try { await saveWeChatExperienceGlobal(next); }
    catch { addToast('微信关系设置保存失败，请重试', 'error'); }
  };
  const changeRelation = async (character: CharacterProfile, action: 'request' | 'accept' | 'remove' | 'block' | 'unblock' | 'lock' | 'unlock') => {
    try {
      if (action === 'remove' || action === 'block') {
        if (!await requestConfirm({ title: action === 'block' ? '拉黑好友' : '删除好友', message: `确定${action === 'block' ? '拉黑' : '删除'}「${character.name}」吗？聊天记录会保留。`, confirmText: action === 'block' ? '拉黑' : '删除', variant: 'warning' })) return;
      }
      const relation = action === 'request' ? await requestWeChatFriend(character.id)
        : action === 'accept' ? await acceptWeChatFriend(character.id)
        : action === 'remove' ? await removeWeChatFriend(character.id)
        : action === 'block' ? await blockWeChatFriend(character.id)
        : action === 'unblock' ? await setWeChatRelation(character.id, { status: 'stranger' })
        : await setWeChatRelation(character.id, { chatLocked: action === 'lock' });
      setRelations(current => ({ ...current, [character.id]: relation }));
    } catch { addToast('好友关系保存失败，请重试', 'error'); }
  };
  const openGroup = (group: GroupProfile) => {
    closeSearch();
    appShortcutLaunch.request({ appId: AppID.GroupChat, resourceId: group.id });
    openWeChatDestination(AppID.GroupChat);
  };
  const openConversation = (item: WeChatConversation) => {
    closeSearch();
    if (item.kind === 'roleChat') {
      if (item.pair) setRoleChatRoute({ mode: 'pair', pair: item.pair });
      return;
    }
    if (item.kind === 'char') {
      const character = characters.find(value => value.id === item.id);
      if (character) openCharacter(character);
    } else {
      const group = groups.find(value => value.id === item.id);
      if (group) openGroup(group);
    }
  };
  const closeRoleChat = () => {
    setRoleChatRoute(null);
    setConversationVersion(version => version + 1);
  };

  const savePrefs = (next: WeChatConversationPrefs) => {
    setPrefs(next);
    void saveWeChatConversationPrefs(next).catch(() => addToast('聊天置顶状态保存失败', 'error'));
  };

  const togglePinConversation = (item: WeChatConversation) => {
    savePrefs(toggleWeChatConversationPin(prefs, conversationPrefKey(item)));
  };

  const deleteConversation = async (item: WeChatConversation) => {
    const target = item.kind === 'roleChat' ? `「${item.name}」的角色私聊` : `「${item.name}」的聊天`;
    if (!await requestConfirm({
      title: '删除聊天',
      message: `删除后将清空${target}记录并从微信列表移除。角色、群聊、关系和记忆不会被删除，之后有新消息会重新出现。`,
      confirmText: '删除', variant: 'warning',
    })) return;
    try {
      if (item.kind === 'roleChat') {
        await DB.deleteAsset(item.id);
      } else {
        const owner = item.kind === 'group' ? { id: item.id, group: true } : { id: item.id };
        const ids = await readAllChatRecordIds(owner);
        if (ids.length) {
          const plan = await prepareChatHistoryCleanupByIds(item.kind === 'group' ? { groupId: item.id } : item.id, ids);
          await deleteChatHistoryCleanup(plan, { reviewed: true, text: CHAT_CLEANUP_CONFIRMATION });
          if (item.kind === 'char') {
            const char = characters.find(value => value.id === item.id);
            if (char) markAmsgStateDirty({ char, userProfile, groups, realtimeConfig }, 'invalidate');
          } else {
            const group = groups.find(value => value.id === item.id);
            for (const memberId of group?.members || []) {
              const char = characters.find(value => value.id === memberId);
              if (char) markAmsgStateDirty({ char, userProfile, groups, realtimeConfig }, 'invalidate');
            }
          }
        }
        if (item.kind === 'char') clearUnread(item.id);
        savePrefs(hideWeChatConversation(prefs, conversationPrefKey(item)));
      }
      setOpenConversationKey(null);
      setConversationVersion(version => version + 1);
    } catch (error) {
      addToast(error instanceof Error ? error.message : '删除聊天失败', 'error');
    }
  };

  // FriendFeed 自己的页面层级（详情、评论、设置）用更高优先级处理；这里只负责微信页签这一级。
  useLocalBackHandler(() => {
    if (friendRequestId) { setFriendRequestId(null); return true; }
    if (newMessageOpen) { setNewMessageOpen(false); return true; }
    if (chatRoute) { setChatRoute(null); return true; }
    if (searchOpen) { closeSearch(); return true; }
    if (plusMenuOpen) { setPlusMenuOpen(false); return true; }
    if (tab !== 'chats') { changeTab('chats'); return true; }
    return false;
  }, 20, !!friendRequestId || newMessageOpen || !!chatRoute || (!roleChatRoute && (searchOpen || plusMenuOpen || tab !== 'chats')));

  const renderChats = () => {
    if (loading) return <div className="py-16 text-center text-sm text-slate-400">正在读取聊天…</div>;
    if (error) return <div className="py-16 text-center text-sm text-rose-500">{error}</div>;
    if (!conversations.length) return <div className="py-16 text-center text-sm text-slate-400">还没有角色或群聊。</div>;
    if (!visibleConversations.length) return <div className="px-6 py-16 text-center text-sm leading-relaxed text-slate-400">
      {normalizedSearch ? '没有找到相关聊天。' : <>还没有好友。点右上角「＋」→「添加朋友」，或到「通讯录」加好友。</>}
    </div>;
    const pinnedKeys = new Set(prefs.pinned);
    const pinnedItems = visibleConversations.filter(item => pinnedKeys.has(conversationPrefKey(item)));
    const regularItems = visibleConversations.filter(item => !pinnedKeys.has(conversationPrefKey(item)));
    const pinnedCollapsed = prefs.pinnedCollapsed && !normalizedSearch;
    const renderRow = (item: WeChatConversation) => {
        const key = conversationPrefKey(item);
        const unread = item.kind === 'char' ? (unreadMessages[item.id] || 0) : 0;
        return <SwipeConversationRow
          key={`${item.kind}:${item.id}`}
          item={item}
          unread={unread}
          pinned={prefs.pinned.includes(key)}
          open={openConversationKey === key}
          onOpenChange={next => setOpenConversationKey(next ? key : null)}
          onOpen={() => { setOpenConversationKey(null); openConversation(item); }}
          onPin={() => togglePinConversation(item)}
          onDelete={() => { setOpenConversationKey(null); void deleteConversation(item); }}
        />;
    };
    const togglePinned = () => {
      if (normalizedSearch) return;
      setOpenConversationKey(null);
      savePrefs(toggleWeChatPinnedCollapsed(prefs));
    };
    const pinnedCount = <span className="rounded-full bg-black/[0.06] px-1.5 py-px text-[10px] tabular-nums">{pinnedItems.length}</span>;
    return <div className="bg-[#ededed]">
      {pinnedItems.length > 0 && (
        <section aria-label="置顶聊天" data-wechat-pinned-section className="bg-[#ededed] pb-1.5">
          {normalizedSearch ? (
            <div className="flex items-center gap-1.5 px-4 pb-1.5 pt-2.5 text-xs font-medium text-slate-500">
              <Star size={13} weight="fill" className="text-[#07c160]" />置顶聊天{pinnedCount}
            </div>
          ) : (
            <button type="button" data-wechat-pinned-toggle aria-expanded={!pinnedCollapsed} aria-controls="wechat-pinned-conversations" onClick={togglePinned} className="flex w-full items-center justify-between px-4 pb-1.5 pt-2.5 text-left text-xs text-slate-500 active:bg-black/5">
              <span className="flex items-center gap-1.5 font-medium">
                <Star size={13} weight="fill" className="text-[#07c160]" />置顶聊天{pinnedCount}
              </span>
              <span className="flex items-center gap-0.5">
                {pinnedCollapsed ? '展开' : '收起'}
                <CaretDown size={13} weight="bold" className={`transition-transform ${pinnedCollapsed ? '-rotate-90' : ''}`} />
              </span>
            </button>
          )}
          <div id="wechat-pinned-conversations" data-wechat-pinned-content hidden={pinnedCollapsed} className="divide-y divide-black/5">
            {pinnedItems.map(renderRow)}
          </div>
        </section>
      )}
      {regularItems.length > 0 && (
        <div data-wechat-conversation-list="regular" className="divide-y divide-slate-100 bg-white">
          {regularItems.map(renderRow)}
        </div>
      )}
    </div>;
  };

  const renderContacts = () => {
    const orderedCharacters = [...characters]
      .filter(character => !normalizedSearch || `${character.name} ${character.description || ''}`.toLowerCase().includes(normalizedSearch))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    const visibleGroups = normalizedSearch
      ? groups.filter(group => `${group.name || ''}`.toLowerCase().includes(normalizedSearch))
      : groups;
    if (normalizedSearch && !visibleGroups.length && !orderedCharacters.length) {
      return <div className="py-16 text-center text-sm text-slate-400">没有找到相关联系人。</div>;
    }
    return <div className="space-y-3 bg-[#f6f6f6] pb-4">
      {(!normalizedSearch || visibleGroups.length > 0) && <section>
        <div className="px-4 pb-2 pt-2 text-xs text-slate-400">群聊</div>
        <div className="divide-y divide-slate-100 bg-white">
          {visibleGroups.length ? visibleGroups.map(group => <button type="button" key={group.id} onClick={() => openGroup(group)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-100">
            <Avatar value={group.avatar} label={group.name} group size="sm" />
            <div className="min-w-0 flex-1"><div className="truncate text-[15px] text-slate-900">{group.name || '未命名群聊'}</div><div className="mt-0.5 text-xs text-slate-400">{group.members.length} 位成员</div></div>
          </button>) : <div className="px-4 py-4 text-xs text-slate-400">还没有群聊</div>}
        </div>
      </section>}
      {(!normalizedSearch || orderedCharacters.length > 0) && <section>
        <div className="px-4 pb-2 text-xs text-slate-400">角色</div>
        <div className="divide-y divide-slate-100 bg-white">
          {orderedCharacters.length ? orderedCharacters.map(character => <div key={character.id} className="flex items-center gap-2 px-4 py-3"><button type="button" onClick={() => { void openCharacter(character); }} className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-70">
            <Avatar value={character.avatar} label={character.name} size="sm" />
            <div className="min-w-0 flex-1"><div className="truncate text-[15px] text-slate-900">{character.name || '未命名角色'}</div><div className="mt-0.5 truncate text-xs text-slate-400">{character.description || '角色私聊'}</div></div>
          </button>
             {relations[character.id]?.status !== 'friend' && relations[character.id]?.status !== 'blocked' && <button type="button" className="shrink-0 rounded bg-[#07c160] px-2 py-1 text-xs text-white" onClick={() => openFriendRequest(character)}>{relations[character.id]?.status === 'pending' ? '查看申请' : '加好友'}</button>}
             {relations[character.id]?.status === 'blocked' && <button type="button" className="shrink-0 rounded bg-slate-100 px-2 py-1 text-xs text-slate-600" onClick={() => { void changeRelation(character, 'unblock'); }}>解除拉黑</button>}
             {relations[character.id]?.status === 'friend' && <details className="relative shrink-0 text-xs"><summary aria-label={`${character.name}好友管理`} className="cursor-pointer list-none rounded px-2 py-1 text-slate-500">···</summary><div className="absolute right-0 z-20 flex w-28 flex-col rounded-lg bg-white p-1 shadow-lg">
               {resolveWeChatExperienceSettings(character.wechatExperienceSettings).relationship.allowLock && <button type="button" className="rounded px-2 py-2 text-left" onClick={() => { void changeRelation(character, relations[character.id]?.chatLocked ? 'unlock' : 'lock'); }}>{relations[character.id]?.chatLocked ? '解锁聊天' : '锁定聊天'}</button>}
               {resolveWeChatExperienceSettings(character.wechatExperienceSettings).relationship.allowBlock && <button type="button" className="rounded px-2 py-2 text-left text-rose-600" onClick={() => { void changeRelation(character, 'block'); }}>拉黑</button>}
               <button type="button" className="rounded px-2 py-2 text-left text-rose-600" onClick={() => { void changeRelation(character, 'remove'); }}>删除好友</button>
             </div></details>}
             {interactionBadges[character.id]?.length ? <span className="shrink-0 text-xs" aria-label={`互动标识：${interactionBadges[character.id].map(badge => badge.label).join('、')}`}>{interactionBadges[character.id].slice(-1)[0].label}</span> : null}
           </div>) : <div className="px-4 py-4 text-xs text-slate-400">还没有角色</div>}
        </div>
      </section>}
    </div>;
  };

  if (friendRequestId) {
    const character = characters.find(item => item.id === friendRequestId);
    if (character) return <WeChatFriendRequestPage
      key={character.id}
      character={character}
      relation={relations[character.id] ?? { status: 'stranger', chatLocked: false, lockedGroupIds: [], requestThread: [], updatedAt: 0 }}
      userProfile={userProfile}
      apiConfig={apiConfig}
      onBack={() => setFriendRequestId(null)}
      onOpenChat={() => openFriendChat(character)}
      onRelationChange={relation => updateFriendRelation(character.id, relation)}
    />;
  }

  if (newMessageOpen) return <WeChatNewMessagePage
    characters={characters}
    characterGroups={characterGroups}
    relations={relations}
    allowStrangerRequests={globalExperience.relationship.allowStrangerRequests}
    newChatsRequireFriend={globalExperience.relationship.newChatsRequireFriend}
    onBack={() => setNewMessageOpen(false)}
    onCreateGroup={startGroupCreation}
    onOpenRoleChat={() => { setNewMessageOpen(false); setPlusMenuOpen(false); setRoleChatRoute({ mode: 'picker' }); }}
    onOpenCharacter={character => { void openCharacter(character); }}
    onToggleAllowStrangerRequests={next => { void updateRelationshipSetting({ allowStrangerRequests: next }); }}
    onToggleNewChatsRequireFriend={next => { void updateRelationshipSetting({ newChatsRequireFriend: next }); }}
  />;

  if (roleChatRoute) {
    const initialPair = roleChatRoute.mode === 'pair' ? roleChatRoute.pair : undefined;
    return <div className="h-full w-full">
      <RoleChatApp
        key={roleChatRoute.mode === 'picker' ? `picker:${roleChatAutoVersion}` : `${roleChatRoute.pair.firstId}:${roleChatRoute.pair.secondId}:${roleChatAutoVersion}`}
        initialPair={initialPair}
        autoStartNew={roleChatRoute.mode === 'picker'}
        onBack={closeRoleChat}
      />
    </div>;
  }

  if (chatRoute) {
    const wechatChat = {
      characterId: chatRoute.characterId,
      getContext: () => floating
        ? '【悬浮微信】你们正在用悬浮窗里的微信私聊；缩小或拖动窗口，聊天仍是同一段。'
        : '【微信】你们正在微信里私聊。',
      onBack: () => setChatRoute(null),
    };
    return <div className="h-full w-full">
      <Suspense fallback={<div className="py-16 text-center text-sm text-slate-400">正在打开聊天…</div>}>
        <Chat {...(floating ? { floatingChat: wechatChat } : { wechatChat })} chatWindowActive weChatSkin />
      </Suspense>
    </div>;
  }

  if (walletOpen) return <WeChatWallet onBack={() => setWalletOpen(false)} />;

  return <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#ededed] text-slate-900" data-statusbar-tone={statusTone}>
    {tab !== 'discover' && tab !== 'me' && (
      <header className="shrink-0 bg-[#ededed] px-3 pb-2" style={{ paddingTop: 'var(--chrome-top)' }}>
        <div className="relative flex h-10 items-center justify-center">
          <button type="button" aria-label="返回桌面" onClick={handleHeaderBack} className="absolute left-0 flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-black/5">
            <Star size={22} />
          </button>
          <h1 className="max-w-[60%] truncate text-center text-[19px] font-semibold tracking-wide">{tabTitle[tab]}</h1>
          <div className="absolute right-0 flex items-center gap-0.5">
            {floatingFullscreen ? (
              <button type="button" aria-label="变回悬浮窗" title="变回悬浮窗" onClick={collapseFloatingWeChat} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-black/5">
                <PictureInPicture size={21} />
              </button>
            ) : !floating ? (
              <button type="button" aria-label="微信悬浮窗" title="缩成悬浮窗" onClick={() => { openFloatingWeChat(); closeApp(); }} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-black/5">
                <PictureInPicture size={21} />
              </button>
            ) : null}
            <button type="button" aria-label="搜索" onClick={openSearch} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-black/5">
              <MagnifyingGlass size={22} />
            </button>
            <button type="button" aria-label="更多" aria-haspopup="menu" aria-expanded={plusMenuOpen} onClick={() => setPlusMenuOpen(open => !open)} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-black/5">
              <Plus size={23} />
            </button>
          </div>
        </div>
      </header>
    )}
    <main className={tab === 'discover' ? 'min-h-0 flex-1 overflow-hidden' : 'min-h-0 flex-1 overflow-y-auto'}>
      {tab === 'chats' && renderChats()}
      {tab === 'contacts' && renderContacts()}
      {tab === 'discover' && <WeChatMoments onBack={() => changeTab('chats')} onStatusToneChange={setStatusTone} />}
      {tab === 'me' && <WeChatMe onOpenMoments={() => changeTab('discover')} onOpenApp={openWeChatDestination} onOpenWallet={() => setWalletOpen(true)} />}
    </main>
    <nav aria-label="微信底部导航" className="shrink-0 grid grid-cols-4 border-t border-black/5 bg-[#f7f7f7]" style={{ paddingBottom: 'var(--safe-bottom)' }}>
      {([
        { id: 'chats', label: '微信', icon: ChatCircleDots },
        { id: 'contacts', label: '通讯录', icon: AddressBook },
        { id: 'discover', label: '发现', icon: Compass },
        { id: 'me', label: '我', icon: UserCircle },
      ] as const).map(item => {
        const Icon = item.icon;
        const active = tab === item.id;
        return <button type="button" key={item.id} aria-label={item.label} aria-current={active ? 'page' : undefined} onClick={() => changeTab(item.id)} className={`flex flex-col items-center gap-0.5 py-2 text-[10px] ${active ? 'text-[#07c160]' : 'text-slate-500'}`}>
          <span className="relative flex h-6 w-6 items-center justify-center">
            <Icon size={23} weight={active ? 'fill' : 'regular'} />
            {item.id === 'chats' && totalUnread > 0 && (
              <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#fa5151] px-1 text-[9px] font-semibold leading-none text-white">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </span>
          <span>{item.label}</span>
        </button>;
      })}
    </nav>
    {searchOpen && (
      <div className="absolute inset-0 z-[80] flex flex-col bg-[#f5f5f5]" role="dialog" aria-modal="true" aria-label="微信搜索">
        <div className="shrink-0 bg-[#ededed] px-3 pb-2" style={{ paddingTop: 'var(--chrome-top)' }}>
          <div className="flex h-10 items-center gap-2">
            <button type="button" aria-label="关闭搜索" onClick={closeSearch} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-700 active:bg-black/5">
              <CaretLeft size={22} />
            </button>
            <div className="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-white px-2.5 text-slate-400 shadow-sm">
              <MagnifyingGlass size={16} />
              <input
                ref={searchInputRef}
                aria-label={tab === 'chats' ? '搜索聊天' : '搜索联系人'}
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder={tab === 'chats' ? '搜索聊天' : '搜索联系人'}
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
              />
              {searchQuery && (
                <button type="button" aria-label="清空搜索" onClick={() => setSearchQuery('')} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 active:bg-slate-100">
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!searchQuery.trim()
            ? <div className="p-6 text-center text-sm text-slate-400">输入关键词搜索{tab === 'chats' ? '聊天' : '联系人'}</div>
            : tab === 'chats' ? renderChats() : renderContacts()}
        </div>
      </div>
    )}
    {confirmDialog}
    {plusMenuOpen && tab !== 'discover' && tab !== 'me' && (
      <>
        <button type="button" aria-label="关闭更多菜单" className="absolute inset-0 z-40 bg-transparent" onClick={() => setPlusMenuOpen(false)} />
        <div role="menu" aria-label="微信更多功能" className="absolute right-3 z-50 w-44 overflow-hidden rounded-xl bg-[#4c4c4c] text-white shadow-2xl" style={{ top: 'calc(var(--chrome-top, 0px) + 46px)' }}>
          <button type="button" role="menuitem" onClick={() => { setPlusMenuOpen(false); setNewMessageOpen(true); }} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm active:bg-white/10">
            <ChatCircleDots size={19} weight="fill" /> 新消息
          </button>
          <button type="button" role="menuitem" onClick={startGroupCreation} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm active:bg-white/10">
            <UsersThree size={19} weight="fill" /> 发起群聊
          </button>
          <button type="button" role="menuitem" onClick={() => { setPlusMenuOpen(false); setRoleChatRoute({ mode: 'picker' }); }} className="flex w-full items-center gap-3 border-t border-white/10 px-4 py-3 text-left text-sm active:bg-white/10">
            <ChatCircleDots size={19} weight="fill" /> 私聊
          </button>
          <button type="button" role="menuitem" onClick={() => { setPlusMenuOpen(false); setNewMessageOpen(true); }} className="flex w-full items-center gap-3 border-t border-white/10 px-4 py-3 text-left text-sm active:bg-white/10">
            <UserPlus size={19} /> 添加朋友
          </button>
        </div>
      </>
    )}
  </div>;
};

export default WeChatApp;
