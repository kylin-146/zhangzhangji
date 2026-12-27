import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Plus, SlidersHorizontal } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import Switch from '../components/os/Switch';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { DB, openDB } from '../utils/db';
import { SESSION_SPACE_ID } from '../utils/userSpaces';
import { parseTranscript, runRealConversation, serializeTurns, topicText } from '../utils/relationshipChat';
import { createRoleChatSession, type RoleChatPair } from '../features/roleChat/role-chat.mjs';
import { createRoleChatStorage, ensureRoleChatPairHistory } from '../features/roleChat/storage';
import {
    ROLE_CHAT_FREQUENCY_OPTIONS, isGoodRoleRelationship, readRoleChatAutoSettings, resolveRoleChatFrequency,
    roleChatFrequencyConfig, roleChatPairKey, saveRoleChatAutoCreateChat, saveRoleChatPairFrequency,
    type RoleChatFrequency,
} from '../features/roleChat/autoSettings';

/** 一轮生成可能包含多条气泡；逐条上屏，避免一次全部弹出。 */
const ROLE_CHAT_REVEAL_DELAY_MS = 500;

type RoleChatAppProps = {
    /** 从微信会话列表进入时直接打开这一对角色；不传则显示选择页。 */
    initialPair?: RoleChatPair;
    /** 微信加号首次发起时，空记录创建后自动生成第一轮。 */
    autoStartNew?: boolean;
    /** 嵌入微信时由微信接管返回；不传则保持独立 App 的返回方式。 */
    onBack?: () => void;
};

export default function RoleChatApp({ initialPair, autoStartNew = false, onBack }: RoleChatAppProps = {}) {
    const { characters, userProfile, apiConfig, closeApp } = useOS();
    const current = useRef({ userProfile, apiConfig });
    current.current = { userProfile, apiConfig };
    const [first, setFirst] = useState('');
    const [second, setSecond] = useState('');
    const [showDirection, setShowDirection] = useState(false);
    const [showFrequency, setShowFrequency] = useState(false);
    const [frequencyModes, setFrequencyModes] = useState<Record<string, RoleChatFrequency>>({});
    const [autoCreateChat, setAutoCreateChat] = useState(true);
    const [frequencyError, setFrequencyError] = useState('');
    const [visibleCount, setVisibleCount] = useState(120);
    const [visibleTotal, setVisibleTotal] = useState(0);
    const [revealingMessages, setRevealingMessages] = useState(false);
    const initializedPairRef = useRef('');
    const previousLengthRef = useRef(0);
    const [session, setSession] = useState(() => makeSession());
    function makeSession() {
        return createRoleChatSession({
            ...createRoleChatStorage(openDB),
            spaceId: SESSION_SPACE_ID,
            autoDelayMs: 3000,
            async generate({ pair, messages, direction, signal }) {
                const [a, b] = await Promise.all([DB.getCharacter(pair.firstId), DB.getCharacter(pair.secondId)]);
                signal.throwIfAborted();
                const { userProfile: user, apiConfig: api } = current.current;
                if (!a || !b || !api.apiKey || !api.model || !api.baseUrl) throw new Error('角色或对话 API 不可用');
                const aContact = a.phoneState?.contacts?.find(c => c.kind === 'real' && c.linkedCharId === b.id);
                const bContact = b.phoneState?.contacts?.find(c => c.kind === 'real' && c.linkedCharId === a.id);
                if (aContact?.status === 'blocked' || bContact?.status === 'blocked') throw new Error('这两个角色当前无法私聊');
                const existingDetail = serializeTurns(messages.slice(-40).flatMap(m => m.text.split('\n').map(text => ({ isMe: m.speakerId === a.id, text }))));
                const previousCount = parseTranscript(existingDetail).length;
                const result = await runRealConversation({ a, b, user, api, rounds: 1, existingDetail, direction, signal,
                    affinityA: aContact?.affinity ?? 0, affinityB: bContact?.affinity ?? 0,
                    aContact, bContact, bNote: aContact?.note, aNote: bContact?.note,
                    aSummary: topicText(aContact?.topicBox), bSummary: topicText(bContact?.topicBox),
                });
                signal.throwIfAborted();
                return parseTranscript(result.aDetail).slice(previousCount).map(m => ({ speakerId: m.isMe ? a.id : b.id, text: m.text }));
            },
        });
    }
    useEffect(() => {
        // Strict Mode can replay an effect's lifetime; each mount owns a fresh session.
        const active = makeSession();
        setSession(active);
        if (initialPair) {
            setFirst(initialPair.firstId);
            setSecond(initialPair.secondId);
            void (async () => {
                try {
                    await ensureRoleChatPairHistory(openDB, initialPair);
                } catch {
                    // Opening can still read an older history; an empty record is only for list visibility.
                }
                await active.selectPair(initialPair.firstId, initialPair.secondId);
            })();
        }
        return () => active.dispose();
    }, []);
    const state = useSyncExternalStore(session.subscribe, session.getState);
    const pair = state.pair;
    const pairKey = pair ? `${pair.firstId}:${pair.secondId}` : '';
    const frequencyKey = pair ? roleChatPairKey(pair.firstId, pair.secondId) : '';
    const firstCharacter = pair ? characters.find(character => character.id === pair.firstId) : undefined;
    const secondCharacter = pair ? characters.find(character => character.id === pair.secondId) : undefined;
    const savedFrequency = frequencyKey ? frequencyModes[frequencyKey] : undefined;
    const frequency = resolveRoleChatFrequency(firstCharacter, secondCharacter, savedFrequency);
    const frequencyConfig = roleChatFrequencyConfig(frequency.mode);
    const relationshipGood = isGoodRoleRelationship(firstCharacter, secondCharacter);

    useEffect(() => {
        let active = true;
        readRoleChatAutoSettings().then(settings => {
            if (!active) return;
            setFrequencyModes(settings.pairs);
            setAutoCreateChat(settings.autoCreateChat);
        }).catch(() => { /* 读取失败时按关系默认频率 */ });
        return () => { active = false; };
    }, []);

    const chooseFrequency = async (mode: RoleChatFrequency | null) => {
        if (!pair) return;
        setFrequencyError('');
        try {
            const settings = await saveRoleChatPairFrequency(frequencyKey, mode);
            setFrequencyModes(settings.pairs);
            setAutoCreateChat(settings.autoCreateChat);
        } catch {
            setFrequencyError('保存频率失败，请重试');
        }
    };

    const chooseAutoCreateChat = async (enabled: boolean) => {
        setFrequencyError('');
        try {
            const settings = await saveRoleChatAutoCreateChat(enabled);
            setAutoCreateChat(settings.autoCreateChat);
            setFrequencyModes(settings.pairs);
        } catch {
            setFrequencyError('保存自动私聊开关失败，请重试');
        }
    };

    // 历史记录一次显示；只有本轮新追加的消息才需要逐条上屏。
    useEffect(() => {
        if (!pair) {
            initializedPairRef.current = '';
            previousLengthRef.current = 0;
            setVisibleTotal(0);
            setRevealingMessages(false);
            return;
        }
        if (initializedPairRef.current !== pairKey) {
            if (state.phase === 'loading') {
                previousLengthRef.current = 0;
                setVisibleTotal(0);
                setRevealingMessages(false);
                return;
            }
            initializedPairRef.current = pairKey;
            previousLengthRef.current = state.messages.length;
            setVisibleTotal(state.messages.length);
            setRevealingMessages(false);
            return;
        }
        if (state.messages.length > previousLengthRef.current) {
            previousLengthRef.current = state.messages.length;
            setRevealingMessages(true);
        } else if (state.messages.length < previousLengthRef.current) {
            previousLengthRef.current = state.messages.length;
            setVisibleTotal(state.messages.length);
            setRevealingMessages(false);
        }
    }, [pair, pairKey, state.phase, state.messages.length]);

    useEffect(() => {
        if (!revealingMessages) return;
        const total = state.messages.length;
        if (visibleTotal >= total) {
            setRevealingMessages(false);
            return;
        }
        const timer = window.setTimeout(() => {
            setVisibleTotal(count => Math.min(total, count + 1));
        }, ROLE_CHAT_REVEAL_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [revealingMessages, visibleTotal, state.messages.length]);
    const back = () => {
        if (showFrequency) setShowFrequency(false);
        else if (showDirection) setShowDirection(false);
        else if (pair) {
            if (onBack) onBack();
            else { session.clearPair(); setVisibleCount(120); }
        } else if (onBack) onBack();
        else closeApp();
    };
    useLocalBackHandler(() => { back(); return true; }, 20, !!pair || !!onBack);
    const names = new Map(characters.map(c => [c.id, c.name]));
    const configured = Boolean(apiConfig.apiKey && apiConfig.model && apiConfig.baseUrl);

    /**
     * Open a pair from the picker/list. Embedded in WeChat, the pair order follows the persisted
     * asset key (sorted ids) so the title in the list and the title in the chat always match.
     * An empty history is written first, so the pair is visible in the WeChat list even before
     * the first model round or when no API is configured.
     */
    const openPair = async (firstId: string, secondId: string, autoStart = false) => {
        const ids = onBack ? [firstId, secondId].sort() : [firstId, secondId];
        const nextPair = { firstId: ids[0], secondId: ids[1] };
        setFirst(nextPair.firstId);
        setSecond(nextPair.secondId);
        try {
            await ensureRoleChatPairHistory(openDB, nextPair);
        } catch {
            // The session can still load an existing history or generate later; listing will reconcile.
        }
        const opened = await session.selectPair(nextPair.firstId, nextPair.secondId);
        // 自动续聊可能在 selectPair 解决后立刻开始；先把已读历史钉成逐条显示的基线。
        if (opened) {
            const current = session.getState();
            if (current.pair) {
                initializedPairRef.current = `${current.pair.firstId}:${current.pair.secondId}`;
                previousLengthRef.current = current.messages.length;
                setVisibleTotal(current.messages.length);
                setRevealingMessages(false);
            }
        }
        if (opened && autoStart && configured && session.getState().messages.length === 0) {
            void session.continueOnce();
        }
    };
    const revealedLength = Math.min(visibleTotal, state.messages.length);
    const revealedMessages = state.messages.slice(0, revealedLength);
    const displayedMessages = revealedMessages.slice(-visibleCount);
    const waitingToShowMessages = revealedLength < state.messages.length;
    const bottom = useRef<HTMLDivElement>(null);
    useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [revealedLength, pairKey]);
    const pending = state.phase === 'loading' || state.phase === 'generating' || waitingToShowMessages;
    return <main className="flex h-full min-h-0 flex-col bg-[#ededed] text-slate-900" data-role-chat="true" data-role-chat-revealing={waitingToShowMessages ? 'true' : 'false'} data-statusbar-tone="dark" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-black/5 bg-[#ededed] px-4">
            <BackButton onClick={back} className="min-h-12 min-w-12" />
            <h1 className="min-w-0 truncate text-lg font-semibold">{pair ? `${names.get(pair.firstId) ?? '角色'}与${names.get(pair.secondId) ?? '角色'}` : '角色私聊'}</h1>
            {pair && <span className="ml-auto shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-800">角色私聊</span>}
            {pair && <button type="button" aria-label="角色私聊频率" onClick={() => { setFrequencyError(''); setShowFrequency(true); }} className="flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-slate-200/70 px-2.5 text-xs font-medium text-slate-700">
                <SlidersHorizontal size={16} />频率
            </button>}
        </header>
        {pair && <div data-role-chat-banner="true" role="note" className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-[11px] leading-relaxed text-amber-800">
            这是「{names.get(pair.firstId) ?? '角色'}」与「{names.get(pair.secondId) ?? '角色'}」之间的角色私聊，你只是旁观者，不参与对话。
        </div>}
        {!pair ? <div data-role-chat-picker="true" className="mx-auto w-full max-w-md space-y-4 p-4">
            <h2 className="text-base font-semibold">选择要旁观的角色</h2>
            <label className="block text-sm font-medium">第一位角色<select className="mt-1 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={first} onChange={e => setFirst(e.target.value)}>
                <option value="">请选择</option>{characters.filter(c => c.id !== second).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block text-sm font-medium">第二位角色<select className="mt-1 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={second} onChange={e => setSecond(e.target.value)}>
                <option value="">请选择</option>{characters.filter(c => c.id !== first).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            {characters.length < 2 && <p className="text-sm text-slate-600">请先在神经链接创建两个角色。</p>}
            <button type="button" className="min-h-12 w-full rounded-xl bg-[#07c160] px-4 font-medium text-white disabled:opacity-50" disabled={!names.has(first) || !names.has(second) || first === second} onClick={() => void openPair(first, second, autoStartNew)}>打开私聊</button>
        </div> : <>
            <section aria-label="对话记录" className="min-h-0 flex-1 overflow-y-auto bg-[#ededed] px-4 py-5">
                {state.messages.length === 0 && <p className="text-center text-sm text-slate-600">{state.phase === 'loading' ? '正在读取对话…' : '还没有对话'}</p>}
                {revealedMessages.length > visibleCount && <button type="button" className="mx-auto mb-4 block min-h-12 rounded-xl bg-white px-4 text-sm font-medium" onClick={() => setVisibleCount(count => count + 120)}>查看更早消息</button>}
                {displayedMessages.map((message, i) => <article key={revealedLength - displayedMessages.length + i} className={`mb-4 flex flex-col ${message.speakerId === pair.firstId ? 'items-start' : 'items-end'}`}>
                    <span className="mb-1 max-w-full truncate text-sm text-slate-600">{names.get(message.speakerId) ?? '角色'}</span>
                    <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 ${message.speakerId === pair.firstId ? 'bg-white' : 'bg-[#95ec69]'}`}>{message.text}</p>
                </article>)}
                <div ref={bottom} />
            </section>
            <footer className="shrink-0 space-y-2 border-t border-black/5 bg-[#f7f7f7] p-4">
                {state.error && <p role="alert" className="text-sm text-red-700">{state.error.message}</p>}
                {!configured && <p className="text-sm text-slate-600">配置对话 API 后可继续生成。</p>}
                {showDirection && <label className="block text-sm font-medium">聊天方向<textarea maxLength={2000} rows={3} className="mt-1 block w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2" placeholder="留空由角色自由发挥" value={state.direction} onChange={e => session.setDirection(e.target.value)} /></label>}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" aria-label="聊天方向" aria-expanded={showDirection} className="grid min-h-12 min-w-12 place-items-center rounded-xl bg-slate-100" onClick={() => setShowDirection(!showDirection)}><Plus size={20} /></button>
                    <div className="flex items-center gap-2 text-sm"><span>自动续聊</span><Switch checked={state.autoContinue} aria-label="自动续聊" disabled={!state.autoContinue && (!configured || state.phase === 'loading')} onChange={session.setAutoContinue} /></div>
                    <button type="button" className="min-h-12 rounded-xl bg-[#07c160] px-4 font-medium text-white disabled:opacity-50" disabled={!configured || pending || state.autoContinue} onClick={() => void session.continueOnce()}>{state.phase === 'generating' ? '生成中…' : waitingToShowMessages ? '逐条显示中…' : 'AI 继续'}</button>
                </div>
            </footer>
        </>}
        {showFrequency && pair && <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="角色私聊频率设置" onClick={() => setShowFrequency(false)}>
            <div className="max-h-[88vh] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-5 text-slate-900 shadow-2xl" onClick={event => event.stopPropagation()}>
                <div className="flex items-center justify-between"><h2 className="text-base font-semibold">角色私聊频率</h2><button type="button" onClick={() => setShowFrequency(false)} className="text-sm text-slate-500">完成</button></div>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">这是「{names.get(pair.firstId) ?? '角色'}」和「{names.get(pair.secondId) ?? '角色'}」之间的主动私聊频率。关系好默认高档；手动设置优先于关系默认。群聊内容触发的私聊另算。</p>
                <label className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                    <span className="min-w-0"><span className="block font-bold text-slate-700">自动开启角色私聊</span><span className="mt-1 block text-[10px] leading-relaxed text-slate-400">关闭后，尚未建立角色私聊的角色对不会自动新建会话；已存在的手动会话仍可继续。</span></span>
                    <Switch aria-label="自动开启角色私聊" checked={autoCreateChat} onChange={enabled => void chooseAutoCreateChat(enabled)} />
                </label>
                <div className="mt-3 rounded-2xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                    <p>关系判定：{relationshipGood ? '双方好友且双向好感达到 60，默认「高」' : '尚未达到关系好默认条件，默认关闭'}</p>
                    <p className="mt-1">当前生效：<span className="font-bold text-slate-800">{frequencyConfig.label}</span>{frequency.overridden ? '（手动设置）' : '（关系默认）'}{frequency.mode !== 'off' && ` · 每天最多 ${frequencyConfig.dailyLimit} 轮`}</p>
                    {savedFrequency && <button type="button" onClick={() => void chooseFrequency(null)} className="mt-2 text-xs font-medium text-[#07c160]">跟随关系默认</button>}
                    {frequencyError && <p role="alert" className="mt-2 text-xs text-red-600">{frequencyError}</p>}
                </div>
                <div className="mt-3 space-y-2">
                    {ROLE_CHAT_FREQUENCY_OPTIONS.map(option => <button
                        key={option.mode}
                        type="button"
                        onClick={() => void chooseFrequency(option.mode)}
                        className={`w-full rounded-2xl border px-3 py-2.5 text-left ${frequency.mode === option.mode ? 'border-[#07c160] bg-[#effbf2]' : 'border-slate-200 bg-white'}`}
                    >
                        <span className="flex items-center justify-between text-sm font-semibold text-slate-800"><span>{option.label}</span>{frequency.mode === option.mode && <span className="text-xs text-[#07c160]">当前</span>}</span>
                        <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">{option.description}</span>
                    </button>)}
                </div>
            </div>
        </div>}
    </main>;
}
