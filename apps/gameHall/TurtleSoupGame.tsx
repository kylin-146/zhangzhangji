import React, { useRef, useState } from 'react';
import type { APIConfig, Toast } from '../../types';
import { generateAiText, parseAiJson } from '../../utils/aiTextGeneration';
import {
    createFallbackTurtleSession,
    createGameHallId,
    type TurtleSession,
} from '../../utils/gameHall';
import { BusyHint, GameModeShell, ModeButton, ModeHeader } from './shared';
import { ArrowClockwise, ChatCircleDots, Eye, PaperPlaneTilt, Sparkle } from '@phosphor-icons/react';

interface Props {
    session?: TurtleSession;
    onChange: (session: TurtleSession) => void;
    onBack: () => void;
    apiConfig: APIConfig;
    addToast: (message: string, type?: Toast['type']) => void;
}

const ANSWER_STYLES: Record<string, string> = {
    是: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    否: 'border-rose-400/30 bg-rose-400/10 text-rose-200',
    无关: 'border-white/10 bg-white/[0.05] text-white/55',
    是也不是: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
    待定: 'border-white/10 bg-white/[0.05] text-white/45',
};

const normalizeQuestion = (value: string) => value.replace(/[？?。.!！\s]/g, '');

export default function TurtleSoupGame({ session, onChange, onBack, apiConfig, addToast }: Props) {
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [starting, setStarting] = useState(false);
    const [notice, setNotice] = useState('');
    const scrollRef = useRef<HTMLDivElement>(null);

    const startNew = async () => {
        if (starting) return;
        setStarting(true);
        setNotice('');
        try {
            const raw = await generateAiText(
                apiConfig,
                '你是一位擅长设计海龟汤谜题的主持人。谜面要简洁、有悬念；汤底要能自洽解释谜面。只输出一个 JSON 对象。',
                '请原创一个适合单人玩的经典海龟汤。要求：谜面 60~180 字；汤底 80~250 字；再给 4 个能帮助猜谜的快捷问题，每个问题只回答“是”“否”“无关”或“是也不是”。只输出 JSON：{"title":"...","surface":"...","truth":"...","quickQuestions":[{"question":"...","answer":"是"}]}',
                { maxTokens: 1400 },
            );
            const parsed = parseAiJson(raw) as { title?: unknown; surface?: unknown; truth?: unknown; quickQuestions?: unknown } | null;
            const title = typeof parsed?.title === 'string' ? parsed.title.trim().slice(0, 40) : '';
            const surface = typeof parsed?.surface === 'string' ? parsed.surface.trim().slice(0, 800) : '';
            const truth = typeof parsed?.truth === 'string' ? parsed.truth.trim().slice(0, 1200) : '';
            const quickQuestions = Array.isArray(parsed?.quickQuestions)
                ? parsed.quickQuestions
                    .filter((item): item is { question?: unknown; answer?: unknown } => !!item && typeof item === 'object')
                    .map(item => ({
                        question: typeof item.question === 'string' ? item.question.trim().slice(0, 80) : '',
                        answer: typeof item.answer === 'string' ? item.answer.trim().slice(0, 10) : '',
                    }))
                    .filter(item => item.question && item.answer)
                    .slice(0, 6)
                : [];
            if (!title || !surface || !truth) throw new Error('AI 谜题格式不完整');
            onChange({
                id: createGameHallId('turtle'), title, surface, truth, quickQuestions,
                answers: [], revealed: false, usedFallback: false, createdAt: Date.now(),
            });
            addToast('AI 主持人已经准备好新的谜题', 'success');
        } catch {
            const fallback = createFallbackTurtleSession();
            onChange(fallback);
            setNotice('当前没有连上 AI 主持人，先用本地题库开一局；配置对话模型后可以生成新的谜题。');
        } finally {
            setStarting(false);
            setInput('');
        }
    };

    const localAnswer = (question: string, current: TurtleSession) => {
        const normalized = normalizeQuestion(question);
        const quick = current.quickQuestions.find(item => normalizeQuestion(item.question) === normalized);
        if (quick) return quick.answer;
        return '待定';
    };

    const ask = async (question: string) => {
        if (!session || busy || !question.trim()) return;
        const trimmed = question.trim();
        setInput('');
        setBusy(true);
        setNotice('');
        let answer = localAnswer(trimmed, session);
        let hint = answer === '待定'
            ? '没有连上 AI 主持人；这个问题先记下，可以点快捷问题，或者直接公布汤底。'
            : '';

        const isQuick = session.quickQuestions.some(item => normalizeQuestion(item.question) === normalizeQuestion(trimmed));
        if (!isQuick && answer === '待定') {
            try {
                const raw = await generateAiText(
                    apiConfig,
                    '你是海龟汤主持人。你只根据汤底回答玩家的问题。回答必须克制，不能泄露汤底。只输出一个 JSON 对象。',
                    `汤面：${session.surface}\n汤底：${session.truth}\n玩家的提问：${trimmed}\n请只回答“是”“否”“无关”或“是也不是”，并给一句不超过 30 字的提示。只输出 JSON：{"answer":"是|否|无关|是也不是","hint":"..."}`,
                    { maxTokens: 300 },
                );
                const parsed = parseAiJson(raw) as { answer?: unknown; hint?: unknown } | null;
                const rawAnswer = typeof parsed?.answer === 'string' ? parsed.answer.trim() : '';
                const allowed = ['是', '否', '无关', '是也不是'];
                if (allowed.includes(rawAnswer)) {
                    answer = rawAnswer;
                    hint = typeof parsed?.hint === 'string' ? parsed.hint.trim().slice(0, 80) : '';
                }
            } catch {
                // 没有 AI 或返回不合法时继续使用本地快捷问答
            }
        }

        onChange({
            ...session,
            answers: [...session.answers, { id: createGameHallId('answer'), question: trimmed, answer, ...(hint ? { hint } : {}) }],
            usedFallback: session.usedFallback,
        });
        if (answer === '待定') setNotice('这个问题还没有连上 AI 主持人；可以点快捷问题，配置对话模型后就能自由提问。');
        setBusy(false);
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }));
    };

    const reveal = () => {
        if (!session) return;
        onChange({ ...session, revealed: true });
        addToast('汤底已公布', 'info');
    };

    return (
        <GameModeShell>
            <ModeHeader
                title="海龟汤"
                subtitle={session ? session.title : 'AI 出题 · 你来推理'}
                onBack={onBack}
                right={session ? (
                    <button type="button" onClick={() => void startNew()} disabled={starting} className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] text-white/65 active:scale-95 disabled:opacity-40">
                        <ArrowClockwise size={14} className="mr-1 inline" /> 新谜题
                    </button>
                ) : undefined}
            />

            {!session ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
                    <div className="grid h-20 w-20 place-items-center rounded-[28px] bg-gradient-to-br from-amber-400/30 to-rose-500/20 text-amber-200 shadow-xl">
                        <ChatCircleDots size={42} weight="duotone" />
                    </div>
                    <h2 className="mt-5 text-[22px] font-bold">喝一碗海龟汤</h2>
                    <p className="mt-2 max-w-[18rem] text-[12px] leading-6 text-white/45">
                        看一段奇怪的故事，向 AI 主持人提问“是不是”，用“是 / 否 / 无关 / 是也不是”把真相拼出来。
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2 text-[10px] text-white/35">
                        <span className="rounded-full bg-white/[0.06] px-2.5 py-1">AI 出题</span>
                        <span className="rounded-full bg-white/[0.06] px-2.5 py-1">自由提问</span>
                        <span className="rounded-full bg-white/[0.06] px-2.5 py-1">公布汤底</span>
                    </div>
                    <ModeButton className="mt-7 w-full max-w-[16rem]" onClick={() => void startNew()} disabled={starting}>
                        {starting ? <BusyHint>AI 正在出题…</BusyHint> : <><Sparkle size={16} weight="fill" className="mr-2" /> 开始一局</>}
                    </ModeButton>
                </div>
            ) : (
                <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-6 no-scrollbar">
                    {notice && (
                        <div className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.07] px-3 py-2 text-[11px] leading-5 text-amber-100/65">
                            {notice}
                        </div>
                    )}
                    <article className="rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.09] to-white/[0.035] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.2)]">
                        <div className="flex items-center gap-2 text-[10px] font-bold tracking-[0.2em] text-amber-200/60">
                            <Eye size={14} /> 汤面
                        </div>
                        <h2 className="mt-2 text-[20px] font-bold leading-snug text-white">{session.title}</h2>
                        <p className="mt-3 whitespace-pre-wrap text-[14px] leading-7 text-white/75">{session.surface}</p>
                    </article>

                    {session.answers.length === 0 && !session.revealed && (
                        <div className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-[11px] leading-5 text-white/35">
                            从下面的快捷问题开始，或者自己问一个“是不是”的问题
                        </div>
                    )}

                    <div className="space-y-2">
                        {session.answers.map(answer => (
                            <div key={answer.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-3">
                                <div className="flex items-start gap-2">
                                    <span className="mt-0.5 shrink-0 text-[11px] text-white/35">你问</span>
                                    <p className="min-w-0 flex-1 text-[12px] leading-5 text-white/65">{answer.question}</p>
                                </div>
                                <div className="mt-2 flex items-start gap-2 border-t border-white/[0.06] pt-2">
                                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${ANSWER_STYLES[answer.answer] || ANSWER_STYLES['待定']}`}>{answer.answer}</span>
                                    <p className="min-w-0 flex-1 text-[12px] leading-5 text-white/50">{answer.hint || '主持人只给了一个眼神。'}</p>
                                </div>
                            </div>
                        ))}
                    </div>

                    {!session.revealed && session.quickQuestions.length > 0 && (
                        <div className="space-y-2">
                            <div className="text-[10px] font-medium tracking-wide text-white/35">快捷提问</div>
                            <div className="flex flex-wrap gap-2">
                                {session.quickQuestions.map(item => (
                                    <button
                                        key={item.question}
                                        type="button"
                                        disabled={busy || session.revealed}
                                        onClick={() => {
                                            setInput(item.question);
                                            void ask(item.question);
                                        }}
                                        className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-left text-[11px] text-white/60 active:bg-white/[0.1] disabled:opacity-35"
                                    >
                                        {item.question}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {session.revealed && (
                        <article className="rounded-3xl border border-amber-300/20 bg-amber-300/[0.08] p-4">
                            <div className="text-[10px] font-bold tracking-[0.2em] text-amber-200/70">汤底揭晓</div>
                            <p className="mt-2 whitespace-pre-wrap text-[14px] leading-7 text-amber-50/85">{session.truth}</p>
                        </article>
                    )}
                </div>
            )}

            {session && (
                <div className="shrink-0 border-t border-white/[0.08] bg-[#0b0a14]/90 px-4 pt-3 backdrop-blur" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 12px)' }}>
                    {!session.revealed ? (
                        <>
                            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] p-1.5">
                                <input
                                    value={input}
                                    onChange={event => setInput(event.target.value)}
                                    onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!busy) void ask(input); } }}
                                    placeholder="问一个关于汤面的问题…"
                                    className="min-h-10 min-w-0 flex-1 bg-transparent px-2 text-[13px] text-white outline-none placeholder:text-white/25"
                                />
                                <button
                                    type="button"
                                    disabled={busy || !input.trim()}
                                    onClick={() => void ask(input)}
                                    aria-label="向主持人提问"
                                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-500 text-white disabled:opacity-30"
                                >
                                    {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <PaperPlaneTilt size={17} weight="fill" />}
                                </button>
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-3">
                                <span className="text-[10px] text-white/25">主持人只回答是、否、无关或是也不是</span>
                                <button type="button" onClick={reveal} className="shrink-0 rounded-full border border-amber-300/20 bg-amber-300/[0.08] px-3 py-1.5 text-[11px] text-amber-100/75 active:scale-95">
                                    公布汤底
                                </button>
                            </div>
                        </>
                    ) : (
                        <ModeButton className="w-full" onClick={() => void startNew()} disabled={starting}>
                            {starting ? <BusyHint>AI 正在出题…</BusyHint> : <><ArrowClockwise size={16} className="mr-2" /> 再来一局</>}
                        </ModeButton>
                    )}
                </div>
            )}
        </GameModeShell>
    );
}
