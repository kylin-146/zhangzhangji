import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Plus } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import Switch from '../components/os/Switch';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { DB, openDB } from '../utils/db';
import { SESSION_SPACE_ID } from '../utils/userSpaces';
import { parseTranscript, runRealConversation, serializeTurns, topicText } from '../utils/relationshipChat';
import { createRoleChatSession } from '../features/roleChat/role-chat.mjs';
import { createRoleChatStorage } from '../features/roleChat/storage';

export default function RoleChatApp() {
    const { characters, userProfile, apiConfig, closeApp } = useOS();
    const current = useRef({ userProfile, apiConfig });
    current.current = { userProfile, apiConfig };
    const [first, setFirst] = useState('');
    const [second, setSecond] = useState('');
    const [showDirection, setShowDirection] = useState(false);
    const [visibleCount, setVisibleCount] = useState(120);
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
        return () => active.dispose();
    }, []);
    const state = useSyncExternalStore(session.subscribe, session.getState);
    const pair = state.pair;
    const back = () => {
        if (showDirection) setShowDirection(false);
        else if (pair) { session.clearPair(); setVisibleCount(120); }
        else closeApp();
    };
    useLocalBackHandler(() => { back(); return true; }, 20, !!pair);
    const names = new Map(characters.map(c => [c.id, c.name]));
    const bottom = useRef<HTMLDivElement>(null);
    useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [state.messages]);
    const configured = Boolean(apiConfig.apiKey && apiConfig.model && apiConfig.baseUrl);
    const pending = state.phase === 'loading' || state.phase === 'generating';
    return <main className="flex h-full min-h-0 flex-col bg-slate-50 text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4">
            <BackButton onClick={back} className="min-h-12 min-w-12" />
            <h1 className="min-w-0 truncate text-lg font-semibold">{pair ? `${names.get(pair.firstId) ?? '角色'}与${names.get(pair.secondId) ?? '角色'}` : '角色私聊'}</h1>
        </header>
        {!pair ? <div className="mx-auto w-full max-w-md space-y-4 p-4">
            <h2 className="text-base font-semibold">选择要旁观的角色</h2>
            <label className="block text-sm font-medium">第一位角色<select className="mt-1 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={first} onChange={e => setFirst(e.target.value)}>
                <option value="">请选择</option>{characters.filter(c => c.id !== second).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block text-sm font-medium">第二位角色<select className="mt-1 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={second} onChange={e => setSecond(e.target.value)}>
                <option value="">请选择</option>{characters.filter(c => c.id !== first).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            {characters.length < 2 && <p className="text-sm text-slate-600">请先在神经链接创建两个角色。</p>}
            <button type="button" className="min-h-12 w-full rounded-xl bg-primary px-4 font-medium text-white disabled:opacity-50" disabled={!names.has(first) || !names.has(second) || first === second} onClick={() => void session.selectPair(first, second)}>打开私聊</button>
        </div> : <>
            <section aria-label="对话记录" className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
                {state.messages.length === 0 && <p className="text-center text-sm text-slate-600">{state.phase === 'loading' ? '正在读取对话…' : '还没有对话'}</p>}
                {state.messages.length > visibleCount && <button type="button" className="mx-auto mb-4 block min-h-12 rounded-xl bg-white px-4 text-sm font-medium" onClick={() => setVisibleCount(count => count + 120)}>查看更早消息</button>}
                {state.messages.slice(-visibleCount).map((message, i) => <article key={Math.max(0, state.messages.length - visibleCount) + i} className={`mb-4 flex flex-col ${message.speakerId === pair.firstId ? 'items-start' : 'items-end'}`}>
                    <span className="mb-1 max-w-full truncate text-sm text-slate-600">{names.get(message.speakerId) ?? '角色'}</span>
                    <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 ${message.speakerId === pair.firstId ? 'bg-white' : 'bg-primary/10'}`}>{message.text}</p>
                </article>)}
                <div ref={bottom} />
            </section>
            <footer className="shrink-0 space-y-2 border-t border-slate-200 bg-white p-4">
                {state.error && <p role="alert" className="text-sm text-red-700">{state.error.message}</p>}
                {!configured && <p className="text-sm text-slate-600">配置对话 API 后可继续生成。</p>}
                {showDirection && <label className="block text-sm font-medium">聊天方向<textarea maxLength={2000} rows={3} className="mt-1 block w-full resize-none rounded-xl border border-slate-300 px-3 py-2" placeholder="留空由角色自由发挥" value={state.direction} onChange={e => session.setDirection(e.target.value)} /></label>}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" aria-label="聊天方向" aria-expanded={showDirection} className="grid min-h-12 min-w-12 place-items-center rounded-xl bg-slate-100" onClick={() => setShowDirection(!showDirection)}><Plus size={20} /></button>
                    <div className="flex items-center gap-2 text-sm"><span>自动续聊</span><Switch checked={state.autoContinue} aria-label="自动续聊" disabled={!state.autoContinue && (!configured || state.phase === 'loading')} onChange={session.setAutoContinue} /></div>
                    <button type="button" className="min-h-12 rounded-xl bg-primary px-4 font-medium text-white disabled:opacity-50" disabled={!configured || pending || state.autoContinue} onClick={() => void session.continueOnce()}>{state.phase === 'generating' ? '生成中…' : 'AI 继续'}</button>
                </div>
            </footer>
        </>}
    </main>;
}
