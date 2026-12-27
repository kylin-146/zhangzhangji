import React, { useEffect, useRef, useState } from 'react';
import type { APIConfig, Toast } from '../../types';
import { generateAiText, parseAiJson } from '../../utils/aiTextGeneration';
import {
    createGameHallId,
    createLocalTextSession,
    normalizeTextChoices,
    TEXT_ADVENTURE_FALLBACK,
    TEXT_ADVENTURE_THEMES,
    type TextAdventureSession,
} from '../../utils/gameHall';
import { BusyHint, GameModeShell, ModeButton, ModeHeader } from './shared';
import { ArrowClockwise, BookOpenText, ChatCircleDots, PaperPlaneTilt, Sparkle } from '@phosphor-icons/react';

interface Props {
    session?: TextAdventureSession;
    onChange: (session: TextAdventureSession) => void;
    onBack: () => void;
    apiConfig: APIConfig;
    addToast: (message: string, type?: Toast['type']) => void;
}

const normalizeScene = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export default function TextAdventureGame({ session, onChange, onBack, apiConfig, addToast }: Props) {
    const [theme, setTheme] = useState('悬疑');
    const [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState('');
    const [notice, setNotice] = useState('');
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }));
    }, [session?.turns.length, session?.status]);

    const startStory = async () => {
        if (busy) return;
        setBusy(true);
        setNotice('');
        try {
            const raw = await generateAiText(
                apiConfig,
                '你是中文文字冒险游戏的主持人。你写第二人称的沉浸式故事，每次只输出一个 JSON 对象。',
                `题材：${theme}。请写一个吸引人的开场场景，以“你”为主角，80~200 字；给出 3 个简短、差异明显的行动选项。只输出 JSON：{"title":"故事标题","scene":"开场正文","choices":["行动一","行动二","行动三"]}`,
                { maxTokens: 800 },
            );
            const parsed = parseAiJson(raw) as { title?: unknown; scene?: unknown; choices?: unknown } | null;
            const title = normalizeScene(parsed?.title, 30) || '未命名故事';
            const scene = normalizeScene(parsed?.scene, 1200);
            const choices = normalizeTextChoices(parsed?.choices);
            if (!scene || choices.length === 0) throw new Error('开场格式不完整');
            onChange({
                id: createGameHallId('text'),
                title, theme, turns: [{ role: 'narrator', content: scene }], choices,
                status: 'playing', fallback: false, usedFallback: false, createdAt: Date.now(),
            });
            setDraft('');
        } catch {
            const local = createLocalTextSession();
            onChange({ ...local, theme: '悬疑' });
            setNotice('当前没有连上 AI，先进入本地示例故事《雾港来信》；配置对话模型后可以自由推进全新的故事。');
        } finally {
            setBusy(false);
        }
    };

    const act = async (action: string) => {
        if (!session || session.status !== 'playing' || busy) return;
        const trimmed = action.trim();
        if (!trimmed) return;
        setDraft('');

        if (session.fallback) {
            const nodeMap = TEXT_ADVENTURE_FALLBACK.nodes;
            const currentNode = nodeMap[session.nodeId || 'start'];
            const choice = currentNode?.choices.find(item => item.label === trimmed);
            if (!choice) {
                if (currentNode?.ending) return;
                setNotice('本地示例故事请点选下方的行动选项；连接 AI 后可以自由输入行动。');
                return;
            }
            const nextNode = nodeMap[choice.next];
            if (!nextNode) return;
            onChange({
                ...session,
                turns: [...session.turns, { role: 'player', content: trimmed }, { role: 'narrator', content: nextNode.text }],
                choices: nextNode.choices.map(item => item.label),
                status: nextNode.ending ? 'ended' : 'playing',
                nodeId: choice.next,
            });
            return;
        }

        setBusy(true);
        try {
            const recent = [...session.turns, { role: 'player' as const, content: trimmed }]
                .slice(-10)
                .map(turn => `${turn.role === 'player' ? '玩家' : '旁白'}：${turn.content}`)
                .join('\n\n');
            const raw = await generateAiText(
                apiConfig,
                '你是中文文字冒险游戏的主持人。你写第二人称的沉浸式故事，每次只输出一个 JSON 对象，不要写代码块。',
                `故事标题：${session.title}\n题材：${session.theme}\n最近的经历：\n${recent}\n\n请续写玩家行动后的新场景，150~300 字，并给出 3 个新的行动选项。如果故事已经可以收束，ending 设为 true。只输出 JSON：{"scene":"...","choices":["...","...","..."],"ending":false}`,
                { maxTokens: 900 },
            );
            const parsed = parseAiJson(raw) as { scene?: unknown; choices?: unknown; ending?: unknown } | null;
            const scene = normalizeScene(parsed?.scene, 1600);
            if (!scene) throw new Error('AI 没有给出场景');
            const choices = normalizeTextChoices(parsed?.choices);
            const ended = parsed?.ending === true || choices.length === 0;
            onChange({
                ...session,
                turns: [...session.turns, { role: 'player', content: trimmed }, { role: 'narrator', content: scene }],
                choices,
                status: ended ? 'ended' : 'playing',
            });
        } catch {
            setNotice('AI 暂时没有接上，这次行动还没有推进，可以再试一次。');
            addToast('故事生成失败，请重试', 'error');
        } finally {
            setBusy(false);
        }
    };

    if (!session) {
        return (
            <GameModeShell>
                <ModeHeader title="AI 文游" subtitle="一个人 · 一个故事 · 你决定下一步" onBack={onBack} />
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 no-scrollbar">
                    <div className="relative overflow-hidden rounded-3xl border border-emerald-300/15 bg-gradient-to-br from-emerald-500/20 via-[#0e1716] to-cyan-500/10 p-5">
                        <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-emerald-400/10 blur-2xl" />
                        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10 text-emerald-200"><BookOpenText size={30} weight="duotone" /></div>
                        <h2 className="mt-4 text-[22px] font-bold">故事从你推开门开始</h2>
                        <p className="mt-2 text-[12px] leading-6 text-white/50">没有骰子，没有队友，只有 AI 主持人和你。选一个题材，写下一句话，看看故事会走到哪里。</p>
                    </div>
                    <div className="mt-5">
                        <h3 className="text-[13px] font-semibold text-white/80">选择故事题材</h3>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {TEXT_ADVENTURE_THEMES.map(item => (
                                <button key={item} type="button" onClick={() => setTheme(item)} className={`rounded-full border px-3.5 py-2 text-[12px] ${theme === item ? 'border-emerald-300/40 bg-emerald-400/15 text-emerald-100' : 'border-white/10 bg-white/[0.04] text-white/50'}`}>{item}</button>
                            ))}
                        </div>
                    </div>
                    <div className="mt-5 flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-[11px] leading-5 text-white/40">
                        <ChatCircleDots size={17} className="shrink-0 text-emerald-200/60" />
                        每一段旁白后都可以从行动选项里选，也可以自己写接下来想做什么。
                    </div>
                    <ModeButton className="mt-5 w-full" onClick={() => void startStory()} disabled={busy}>
                        {busy ? <BusyHint>AI 正在铺开故事世界…</BusyHint> : <><Sparkle size={16} weight="fill" className="mr-2" /> 开始这个故事</>}
                    </ModeButton>
                </div>
            </GameModeShell>
        );
    }

    const ended = session.status === 'ended';
    const hasRestartChoice = session.choices.some(choice => /重新开始/.test(choice));

    return (
        <GameModeShell>
            <ModeHeader
                title="AI 文游"
                subtitle={`${session.theme} · ${session.title}${session.fallback ? ' · 本地示例' : ''}`}
                onBack={onBack}
                right={ended && !hasRestartChoice ? (
                    <button type="button" onClick={() => void startStory()} disabled={busy} className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] text-white/65 active:scale-95 disabled:opacity-40">
                        <ArrowClockwise size={14} className="mr-1 inline" /> 新故事
                    </button>
                ) : undefined}
            />
            <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-5 no-scrollbar">
                {notice && <div className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.07] px-3 py-2 text-[11px] leading-5 text-amber-100/65">{notice}</div>}
                {session.turns.map((turn, index) => turn.role === 'narrator' ? (
                    <div key={index} className="rounded-3xl border border-white/[0.08] bg-white/[0.045] px-4 py-3.5 text-[14px] leading-7 text-white/75 whitespace-pre-wrap">{turn.content}</div>
                ) : (
                    <div key={index} className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-indigo-400/15 px-3.5 py-2 text-[12px] leading-6 text-white/65">
                        <span className="mr-1 text-[10px] text-indigo-200/50">你</span>{turn.content}
                    </div>
                ))}
                {ended && <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-3 text-center text-[11px] text-white/35">故事暂时到这里。</div>}
            </div>

            <div className="shrink-0 border-t border-white/[0.08] bg-[#0b0a14]/90 px-4 pt-3 backdrop-blur" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 12px)' }}>
                {(session.choices.length > 0) && (
                    <div className="mb-2 flex flex-wrap gap-2">
                        {session.choices.map(choice => (
                            <button key={choice} type="button" disabled={busy} onClick={() => void act(choice)} className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2 text-left text-[12px] leading-5 text-white/70 active:bg-white/[0.12] disabled:opacity-40">{choice}</button>
                        ))}
                    </div>
                )}
                {!session.fallback && !ended && (
                    <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] p-1.5">
                        <input
                            value={draft}
                            onChange={event => setDraft(event.target.value)}
                            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!busy) void act(draft); } }}
                            placeholder="或者，写下你想做的事…"
                            className="min-h-10 min-w-0 flex-1 bg-transparent px-2 text-[12px] text-white outline-none placeholder:text-white/25"
                        />
                        <button type="button" aria-label="推进故事" disabled={busy || !draft.trim()} onClick={() => void act(draft)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500 text-white disabled:opacity-30">
                            {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <PaperPlaneTilt size={16} weight="fill" />}
                        </button>
                    </div>
                )}
                {session.fallback && !ended && <p className="text-center text-[10px] leading-5 text-white/25">本地示例故事只能点选行动；连接对话模型后可以自由输入。</p>}
                {session.fallback && ended && hasRestartChoice && (
                    <ModeButton className="mt-2 w-full" onClick={() => void act('重新开始')} disabled={busy}>
                        <ArrowClockwise size={15} className="mr-2" /> 重新开始
                    </ModeButton>
                )}
                {!session.fallback && ended && (
                    <ModeButton className="mt-2 w-full" onClick={() => void startStory()} disabled={busy}>
                        {busy ? <BusyHint>AI 正在铺开故事世界…</BusyHint> : <><ArrowClockwise size={15} className="mr-2" /> 开始新故事</>}
                    </ModeButton>
                )}
            </div>
        </GameModeShell>
    );
}
