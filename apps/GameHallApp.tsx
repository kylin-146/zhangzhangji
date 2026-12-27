import React, { useEffect, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import {
    createGameHallId,
    loadGameHallState,
    saveGameHallState,
    type GameHallMode,
    type GameHallSessions,
    type TurtleSession,
    type UndercoverSession,
    type MurderSession,
    type TextAdventureSession,
} from '../utils/gameHall';
import TurtleSoupGame from './gameHall/TurtleSoupGame';
import UndercoverGame from './gameHall/UndercoverGame';
import MurderGame from './gameHall/MurderGame';
import TextAdventureGame from './gameHall/TextAdventureGame';
import { ArrowRight, BookOpenText, ChatCircleDots, MagnifyingGlass, Sparkle, UsersThree } from '@phosphor-icons/react';

const CARDS: {
    id: GameHallMode;
    title: string;
    subtitle: string;
    note: string;
    Icon: React.ComponentType<any>;
    bg: string;
    accent: string;
}[] = [
    {
        id: 'turtle', title: '海龟汤', subtitle: '看一段怪事，问出汤底', note: '提问 · 推理',
        Icon: ChatCircleDots, accent: '#ffd59a', bg: 'linear-gradient(145deg, #3a2a17 0%, #2a1630 100%)',
    },
    {
        id: 'undercover', title: '谁是卧底', subtitle: '一句描述，找出拿错词的人', note: '描述 · 投票',
        Icon: UsersThree, accent: '#d4c2ff', bg: 'linear-gradient(145deg, #2b1f4c 0%, #172a42 100%)',
    },
    {
        id: 'murder', title: '剧本杀', subtitle: '调查线索，指认凶手', note: '线索 · 询问',
        Icon: MagnifyingGlass, accent: '#ffc0c5', bg: 'linear-gradient(145deg, #3c1b2c 0%, #241729 100%)',
    },
    {
        id: 'text', title: 'AI 文游', subtitle: '你写下一步，AI 续写故事', note: '选择 · 自由输入',
        Icon: BookOpenText, accent: '#b8f0d4', bg: 'linear-gradient(145deg, #12302d 0%, #14253c 100%)',
    },
];

const isOngoing = (mode: GameHallMode, sessions: GameHallSessions) => {
    if (mode === 'turtle') return !!sessions.turtle && !sessions.turtle.revealed;
    if (mode === 'undercover') return !!sessions.undercover && sessions.undercover.phase !== 'ended';
    if (mode === 'murder') return !!sessions.murder && sessions.murder.phase !== 'ended';
    return !!sessions.text && sessions.text.status !== 'ended';
};

const sessionLabel = (mode: GameHallMode, sessions: GameHallSessions) => {
    if (!sessions[mode]) return '还没有开局';
    if (mode === 'turtle' && sessions.turtle) return sessions.turtle.revealed ? '已揭晓 · 再来一局' : `进行中 · ${sessions.turtle.title}`;
    if (mode === 'undercover' && sessions.undercover) return sessions.undercover.phase === 'ended' ? '本局结束 · 再来一局' : `第 ${sessions.undercover.round} 轮`;
    if (mode === 'murder' && sessions.murder) return sessions.murder.phase === 'ended' ? '案件已结 · 再来一局' : sessions.murder.title;
    if (mode === 'text' && sessions.text) return sessions.text.status === 'ended' ? '故事结束 · 再来一局' : sessions.text.title;
    return '还没有开局';
};

export default function GameHallApp() {
    const { closeApp, apiConfig, characters, addToast } = useOS();
    const [view, setView] = useState<'home' | GameHallMode>('home');
    const [sessions, setSessions] = useState<GameHallSessions>({});
    const [ready, setReady] = useState(false);
    const loadedRef = useRef(false);

    useEffect(() => {
        let alive = true;
        loadGameHallState().then(state => {
            if (!alive) return;
            setSessions(state.sessions);
            loadedRef.current = true;
            setReady(true);
        }).catch(() => {
            if (!alive) return;
            loadedRef.current = true;
            setReady(true);
        });
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        if (!ready || !loadedRef.current) return;
        const timer = window.setTimeout(() => {
            void saveGameHallState({ version: 1, sessions, updatedAt: Date.now() }).catch(() => addToast('游戏进度保存失败，请检查存储空间', 'error'));
        }, 250);
        return () => window.clearTimeout(timer);
    }, [sessions, ready, addToast]);

    const backHome = () => setView('home');
    const update = <K extends GameHallMode>(mode: K, session: GameHallSessions[K]) => {
        setSessions(previous => ({ ...previous, [mode]: session }));
    };

    if (view === 'turtle') {
        return <TurtleSoupGame session={sessions.turtle} onChange={session => update('turtle', session)} onBack={backHome} apiConfig={apiConfig} addToast={addToast} />;
    }
    if (view === 'undercover') {
        return <UndercoverGame session={sessions.undercover} onChange={session => update('undercover', session)} onBack={backHome} apiConfig={apiConfig} characters={characters} addToast={addToast} />;
    }
    if (view === 'murder') {
        return <MurderGame session={sessions.murder} onChange={session => update('murder', session)} onBack={backHome} apiConfig={apiConfig} addToast={addToast} />;
    }
    if (view === 'text') {
        return <TextAdventureGame session={sessions.text} onChange={session => update('text', session)} onBack={backHome} apiConfig={apiConfig} addToast={addToast} />;
    }

    return (
        <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0b0a14] text-white" data-statusbar-tone="light">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,rgba(99,102,241,0.24),transparent_58%),radial-gradient(90%_65%_at_100%_100%,rgba(236,72,153,0.15),transparent_60%)]" />
            <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                <header className="shrink-0" style={{ paddingTop: 'var(--chrome-top)' }}>
                    <div className="flex items-center gap-2 px-4 pb-2 pt-2">
                        <BackButton onClick={closeApp} className="text-white/70" aria-label="返回桌面" />
                        <div className="min-w-0 flex-1">
                            <h1 className="text-[20px] font-black tracking-wide">游戏大厅</h1>
                            <p className="mt-0.5 text-[10px] tracking-[0.2em] text-white/35">AI MINI GAMES</p>
                        </div>
                        <span className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-amber-200/80"><Sparkle size={18} weight="fill" /></span>
                    </div>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 no-scrollbar">
                    <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-500/25 via-white/[0.05] to-fuchsia-500/10 px-5 py-5">
                        <div className="absolute -right-12 -top-12 h-36 w-36 rounded-full bg-fuchsia-400/15 blur-2xl" />
                        <div className="relative">
                            <div className="text-[10px] font-bold tracking-[0.28em] text-indigo-200/60">PLAY SOMETHING DIFFERENT</div>
                            <h2 className="mt-2 text-[26px] font-black leading-tight">今晚，<br />玩点不一样的。</h2>
                            <p className="mt-2 max-w-[16rem] text-[12px] leading-6 text-white/45">不用组队、不用准备道具，选一个玩法，AI 会陪你把这一局走完。</p>
                        </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3">
                        {CARDS.map(card => (
                            <button
                                key={card.id}
                                type="button"
                                onClick={() => setView(card.id)}
                                className="group relative flex min-h-[11.5rem] flex-col overflow-hidden rounded-3xl border border-white/10 p-4 text-left shadow-[0_12px_34px_rgba(0,0,0,0.25)] transition active:scale-[0.98]"
                                style={{ background: card.bg }}
                            >
                                <div className="flex items-start justify-between">
                                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 text-white/75" style={{ color: card.accent }}>
                                        <card.Icon size={25} weight="duotone" />
                                    </span>
                                    <ArrowRight size={16} className="mt-1 text-white/25 transition group-active:translate-x-0.5" />
                                </div>
                                <div className="mt-auto pt-4">
                                    <h3 className="text-[18px] font-black tracking-wide text-white">{card.title}</h3>
                                    <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-white/45">{card.subtitle}</p>
                                    <div className="mt-3 flex items-center justify-between gap-2">
                                        <span className="text-[9px] tracking-wide text-white/25">{card.note}</span>
                                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] ${isOngoing(card.id, sessions) ? 'bg-white text-[#1c1735]' : 'bg-white/10 text-white/50'}`}>
                                            {isOngoing(card.id, sessions) ? '继续' : '开局'}
                                        </span>
                                    </div>
                                    <p className="mt-2 truncate text-[10px] text-white/25">{sessionLabel(card.id, sessions)}</p>
                                </div>
                            </button>
                        ))}
                    </div>

                    <div className="mt-5 flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-[11px] leading-5 text-white/35">
                        <Sparkle size={15} className="shrink-0 text-amber-200/60" />
                        每个玩法都会自动保存进度。AI 模式需要先在设置里配置对话模型；没配时也能用本地示例玩。
                    </div>
                </div>
            </div>
        </div>
    );
}
