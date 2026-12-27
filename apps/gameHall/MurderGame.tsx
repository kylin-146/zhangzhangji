import React, { useMemo, useRef, useState } from 'react';
import type { APIConfig, Toast } from '../../types';
import { generateAiText, parseAiJson } from '../../utils/aiTextGeneration';
import {
    createFallbackMurderSession,
    createGameHallId,
    type MurderClue,
    type MurderSession,
    type MurderSuspect,
} from '../../utils/gameHall';
import { BusyHint, GameModeShell, ModeButton, ModeHeader } from './shared';
import { ArrowClockwise, BookOpenText, ChatCircleDots, MagnifyingGlass, PaperPlaneTilt, Sparkle, UserCircle } from '@phosphor-icons/react';

interface Props {
    session?: MurderSession;
    onChange: (session: MurderSession) => void;
    onBack: () => void;
    apiConfig: APIConfig;
    addToast: (message: string, type?: Toast['type']) => void;
}

const THEMES = ['民国', '现代都市', '古风', '校园', '科幻'];

const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';

const parseCase = (raw: string): Omit<MurderSession, 'id' | 'createdAt' | 'phase' | 'revealedClues' | 'questionLog' | 'usedFallback'> | null => {
    const parsed = parseAiJson(raw) as any;
    if (!parsed || typeof parsed !== 'object') return null;
    const suspects: MurderSuspect[] = Array.isArray(parsed.suspects)
        ? parsed.suspects.filter((item: any) => item && typeof item === 'object').map((item: any) => ({
            id: text(item.id, 60) || createGameHallId('suspect'),
            name: text(item.name, 30),
            identity: text(item.identity, 80),
            bio: text(item.bio, 300),
            alibi: text(item.alibi, 300),
            lastSeen: text(item.lastSeen, 200),
            suspicion: text(item.suspicion, 200),
            secret: text(item.secret, 400),
        })).filter((suspect: MurderSuspect) => suspect.name && suspect.identity).slice(0, 6)
        : [];
    const clues: MurderClue[] = Array.isArray(parsed.clues)
        ? parsed.clues.filter((item: any) => item && typeof item === 'object').map((item: any) => ({
            id: text(item.id, 60) || createGameHallId('clue'),
            title: text(item.title, 60) || '线索',
            text: text(item.text, 400),
        })).filter((clue: MurderClue) => clue.text).slice(0, 8)
        : [];
    const title = text(parsed.title, 40);
    const background = text(parsed.background, 1000);
    const victim = text(parsed.victim, 500);
    const truth = text(parsed.truth, 1500);
    const murdererId = text(parsed.murdererId, 60);
    if (!title || !background || !victim || !truth || suspects.length < 2 || clues.length < 2 || !suspects.some(suspect => suspect.id === murdererId)) return null;
    return {
        theme: text(parsed.theme, 20) || '民国',
        title, background, victim, suspects, clues, murdererId, truth,
        correct: undefined,
    };
};

const quickAnswer = (suspect: MurderSuspect, question: string) => {
    if (/案发|当时|哪里|在哪/.test(question)) return suspect.alibi;
    if (/最后|见到|见面|时间/.test(question)) return suspect.lastSeen;
    if (/可疑|怀疑|凶手/.test(question)) return suspect.suspicion;
    return '';
};

export default function MurderGame({ session, onChange, onBack, apiConfig, addToast }: Props) {
    const [theme, setTheme] = useState('民国');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [selectedSuspectId, setSelectedSuspectId] = useState<string | null>(null);
    const [question, setQuestion] = useState('');
    const [asking, setAsking] = useState(false);
    const [accuseConfirm, setAccuseConfirm] = useState(false);
    const [accuseOpen, setAccuseOpen] = useState(false);
    const [accuseId, setAccuseId] = useState<string | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const suspects = useMemo(() => new Map((session?.suspects || []).map(suspect => [suspect.id, suspect])), [session?.suspects]);
    const selectedSuspect = selectedSuspectId ? suspects.get(selectedSuspectId) || null : null;

    const startCase = async () => {
        if (busy) return;
        setBusy(true);
        setNotice('');
        try {
            const raw = await generateAiText(
                apiConfig,
                '你是一位剧本杀作者。请设计一个原创、自洽、适合单人推理的短篇剧本杀案件。只输出一个 JSON 对象。',
                `题材：${theme}。请包含：案件标题、背景、死者、3 名主要嫌疑人（每人有身份、简介、案发时说法、最后一次见到死者的时间、可疑点、只有侦探最终才能知道的秘密）、4 条逐步调查的线索、唯一凶手的 id 和完整真相。嫌疑人 id 用 s1、s2、s3。只输出 JSON：{"theme":"${theme}","title":"...","background":"...","victim":"...","suspects":[{"id":"s1","name":"...","identity":"...","bio":"...","alibi":"...","lastSeen":"...","suspicion":"...","secret":"..."}],"clues":[{"id":"c1","title":"...","text":"..."}],"murdererId":"s1","truth":"..."}`,
                { maxTokens: 2200 },
            );
            const parsed = parseCase(raw);
            if (!parsed) throw new Error('案件格式不完整');
            onChange({
                ...parsed,
                id: createGameHallId('murder'),
                theme: parsed.theme || theme,
                phase: 'investigate',
                revealedClues: 0,
                questionLog: {},
                usedFallback: false,
                createdAt: Date.now(),
            });
            addToast('案件已经生成', 'success');
        } catch {
            const fallback = createFallbackMurderSession();
            onChange({ ...fallback, theme: theme || fallback.theme });
            setNotice('当前没有连上 AI，先用本地案件《雨夜书房》开局；配置对话模型后可以生成新案件。');
        } finally {
            setBusy(false);
        }
    };

    const revealNextClue = () => {
        if (!session || session.phase !== 'investigate' || session.revealedClues >= session.clues.length) return;
        onChange({ ...session, revealedClues: session.revealedClues + 1 });
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }));
    };

    const askSuspect = async (suspect: MurderSuspect, asked: string) => {
        if (!session || asking) return;
        const trimmed = asked.trim();
        if (!trimmed) return;
        setAsking(true);
        let answer = quickAnswer(suspect, trimmed);
        if (!answer) {
            try {
                const raw = await generateAiText(
                    apiConfig,
                    '你正在扮演剧本杀中的嫌疑人。请始终以角色身份回答侦探的问题，可以有所隐瞒，但不要直接说出完整真相，也不要跳出角色。只输出回答，不要 JSON，不要超过 80 字。',
                    `案件：${session.background}\n死者：${session.victim}\n嫌疑人：${suspect.name}，${suspect.identity}；简介：${suspect.bio}；案发时说法：${suspect.alibi}；最后一次见死者：${suspect.lastSeen}；秘密：${suspect.secret}\n完整真相（只供你参考，不要主动暴露）：${session.truth}\n侦探问：${trimmed}\n请用 ${suspect.name} 的口吻回答。`,
                    { maxTokens: 400 },
                );
                answer = raw.trim().slice(0, 220);
            } catch {
                answer = quickAnswer(suspect, trimmed) || '我该说的都说了。你要是真有本事，就看看现场留下了什么。';
            }
        }
        onChange({
            ...session,
            questionLog: {
                ...session.questionLog,
                [suspect.id]: [...(session.questionLog[suspect.id] || []), { id: createGameHallId('question'), question: trimmed, answer }],
            },
        });
        setQuestion('');
        setAsking(false);
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }));
    };

    const accuse = (suspectId: string) => {
        if (!session || session.phase !== 'investigate') return;
        const correct = suspectId === session.murdererId;
        onChange({ ...session, phase: 'ended', accusedId: suspectId, correct });
        setSelectedSuspectId(null);
        setAccuseOpen(false);
        setAccuseId(null);
        setAccuseConfirm(false);
        addToast(correct ? '指认正确' : '指认错误', correct ? 'success' : 'error');
    };

    if (!session) {
        return (
            <GameModeShell>
                <ModeHeader title="剧本杀" subtitle="一个人的推理局 · AI 生成案件" onBack={onBack} />
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 no-scrollbar">
                    <div className="relative overflow-hidden rounded-3xl border border-rose-300/15 bg-gradient-to-br from-rose-500/25 via-[#1c1224] to-amber-500/10 p-5">
                        <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-rose-400/15 blur-2xl" />
                        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10 text-rose-200"><MagnifyingGlass size={30} weight="duotone" /></div>
                        <h2 className="mt-4 text-[22px] font-bold">雨夜、密室和一具尸体</h2>
                        <p className="mt-2 text-[12px] leading-6 text-white/50">
                            AI 生成一桩短篇案件。你是侦探，调查现场线索、询问嫌疑人，最后指认凶手。每个人都有秘密，但不一定每个人都在说谎。
                        </p>
                    </div>
                    <div className="mt-5">
                        <h3 className="text-[13px] font-semibold text-white/80">选择案件题材</h3>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {THEMES.map(item => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => setTheme(item)}
                                    className={`rounded-full border px-3.5 py-2 text-[12px] ${theme === item ? 'border-rose-300/40 bg-rose-400/15 text-rose-100' : 'border-white/10 bg-white/[0.04] text-white/50'}`}
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="mt-5 grid grid-cols-3 gap-2 text-center text-[10px] text-white/35">
                        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3"><MagnifyingGlass size={18} className="mx-auto mb-1 text-rose-200/70" />调查线索</div>
                        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3"><ChatCircleDots size={18} className="mx-auto mb-1 text-amber-200/70" />询问嫌疑人</div>
                        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3"><UserCircle size={18} className="mx-auto mb-1 text-fuchsia-200/70" />指认凶手</div>
                    </div>
                    <ModeButton className="mt-6 w-full" onClick={() => void startCase()} disabled={busy}>
                        {busy ? <BusyHint>AI 正在写案件…</BusyHint> : <><Sparkle size={16} weight="fill" className="mr-2" /> 开始新案件</>}
                    </ModeButton>
                </div>
            </GameModeShell>
        );
    }

    const ended = session.phase === 'ended';
    const murderer = suspects.get(session.murdererId);
    const accused = session.accusedId ? suspects.get(session.accusedId) : undefined;

    return (
        <GameModeShell>
            <ModeHeader
                title="剧本杀"
                subtitle={`${session.theme} · ${session.title}`}
                onBack={onBack}
                right={ended ? (
                    <button type="button" onClick={() => void startCase()} disabled={busy} className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] text-white/65 active:scale-95 disabled:opacity-40">
                        <ArrowClockwise size={14} className="mr-1 inline" /> 新案件
                    </button>
                ) : <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] text-rose-200/70">侦探视角</span>}
            />
            <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-6 no-scrollbar">
                {notice && (
                    <div className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.07] px-3 py-2 text-[11px] leading-5 text-amber-100/65">{notice}</div>
                )}
                <article className="overflow-hidden rounded-3xl border border-rose-300/15 bg-gradient-to-br from-rose-500/20 via-[#17111f] to-white/[0.03] p-4">
                    <div className="flex items-center gap-2 text-[10px] font-bold tracking-[0.2em] text-rose-200/60"><BookOpenText size={14} /> 案件档案</div>
                    <h2 className="mt-2 text-[22px] font-black leading-snug text-white">{session.title}</h2>
                    <p className="mt-3 whitespace-pre-wrap text-[13px] leading-7 text-white/65">{session.background}</p>
                    <div className="mt-3 rounded-2xl border border-white/[0.08] bg-black/15 px-3 py-2 text-[11px] leading-5 text-white/45"><span className="text-rose-200/60">死者 · </span>{session.victim}</div>
                </article>

                {ended && (
                    <article className={`rounded-3xl border p-4 ${session.correct ? 'border-emerald-300/20 bg-emerald-400/[0.08]' : 'border-rose-300/20 bg-rose-400/[0.08]'}`}>
                        <div className="text-[10px] font-bold tracking-[0.2em] text-white/40">指认结果</div>
                        <h2 className="mt-1 text-[21px] font-black text-white">{session.correct ? '你指认了真凶' : '你指认错了人'}</h2>
                        <p className="mt-1 text-[12px] leading-5 text-white/55">你指认的是 {accused?.name || '未知'}；真正的凶手是 <span className="font-bold text-rose-100">{murderer?.name || '未知'}</span>。</p>
                        <div className="mt-3 border-t border-white/10 pt-3 text-[13px] leading-7 text-white/65">{session.truth}</div>
                        <div className="mt-3 space-y-2">
                            {session.suspects.map(suspect => (
                                <div key={suspect.id} className="rounded-2xl bg-black/10 px-3 py-2 text-[11px] leading-5 text-white/50">
                                    <span className={`font-semibold ${suspect.id === session.murdererId ? 'text-rose-200' : 'text-white/65'}`}>{suspect.name}</span> · {suspect.secret}
                                </div>
                            ))}
                        </div>
                        <ModeButton className="mt-4 w-full" onClick={() => void startCase()} disabled={busy}>
                            {busy ? <BusyHint>AI 正在写案件…</BusyHint> : <><ArrowClockwise size={16} className="mr-2" /> 再来一案</>}
                        </ModeButton>
                    </article>
                )}

                {!ended && (
                    <>
                        <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-[12px] font-semibold text-white/80"><MagnifyingGlass size={15} /> 现场线索</div>
                                <span className="text-[10px] text-white/30">{session.revealedClues} / {session.clues.length}</span>
                            </div>
                            {session.revealedClues === 0 && <p className="mt-3 text-[11px] leading-5 text-white/35">先调查现场，再决定相信谁。</p>}
                            <div className="mt-3 space-y-2">
                                {session.clues.slice(0, session.revealedClues).map(clue => (
                                    <div key={clue.id} className="rounded-2xl border border-white/[0.08] bg-black/10 px-3 py-2.5">
                                        <div className="text-[11px] font-semibold text-amber-200/70">{clue.title}</div>
                                        <p className="mt-1 text-[12px] leading-6 text-white/60">{clue.text}</p>
                                    </div>
                                ))}
                            </div>
                            <ModeButton variant="ghost" className="mt-3 w-full" onClick={revealNextClue} disabled={busy || session.revealedClues >= session.clues.length}>
                                {session.revealedClues >= session.clues.length ? '线索已经全部看完' : `调查现场 · 查看下一条线索`}
                            </ModeButton>
                        </section>

                        <section>
                            <div className="flex items-center justify-between px-1">
                                <h3 className="text-[13px] font-semibold text-white/80">嫌疑人</h3>
                                <span className="text-[10px] text-white/30">点击查看资料并询问</span>
                            </div>
                            <div className="mt-2 grid gap-2">
                                {session.suspects.map(suspect => (
                                    <button
                                        key={suspect.id}
                                        type="button"
                                        onClick={() => { setSelectedSuspectId(suspect.id); setQuestion(''); setAccuseConfirm(false); }}
                                        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left active:bg-white/[0.08]"
                                    >
                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-400/30 to-amber-300/10 text-[15px] font-bold text-rose-100">{suspect.name.slice(0, 1)}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13px] font-semibold text-white/80">{suspect.name}</span>
                                            <span className="mt-0.5 block truncate text-[10px] text-white/35">{suspect.identity}</span>
                                        </span>
                                        <ChatCircleDots size={18} className="shrink-0 text-white/25" />
                                    </button>
                                ))}
                            </div>
                        </section>

                        <div className="flex justify-center pt-1">
                            <button type="button" onClick={() => setAccuseOpen(true)} className="rounded-full border border-rose-300/25 bg-rose-400/10 px-5 py-2.5 text-[13px] font-semibold text-rose-100 active:scale-95">
                                指认凶手
                            </button>
                        </div>
                    </>
                )}
            </div>

            {selectedSuspect && !ended && (
                <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50" onClick={() => setSelectedSuspectId(null)}>
                    <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-[28px] border-t border-white/10 bg-[#17121f] pb-[calc(var(--safe-bottom,0px)+12px)]" onClick={event => event.stopPropagation()}>
                        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-3">
                            <div className="flex min-w-0 items-center gap-2">
                                <span className="grid h-10 w-10 place-items-center rounded-full bg-rose-400/20 text-[14px] font-bold text-rose-100">{selectedSuspect.name.slice(0, 1)}</span>
                                <div className="min-w-0">
                                    <div className="truncate text-[15px] font-bold text-white">{selectedSuspect.name}</div>
                                    <div className="truncate text-[10px] text-white/35">{selectedSuspect.identity}</div>
                                </div>
                            </div>
                            <button type="button" aria-label="关闭嫌疑人资料" onClick={() => setSelectedSuspectId(null)} className="text-[12px] text-white/40">关闭</button>
                        </div>
                        <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 no-scrollbar">
                            <p className="text-[12px] leading-6 text-white/55">{selectedSuspect.bio}</p>
                            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3 text-[11px] leading-6 text-white/50">
                                <div><span className="text-white/30">案发时说法：</span>{selectedSuspect.alibi}</div>
                                <div className="mt-1"><span className="text-white/30">最后一次见死者：</span>{selectedSuspect.lastSeen}</div>
                            </div>
                            {(session.questionLog[selectedSuspect.id] || []).map((entry, index) => (
                                <div key={`${entry.question}-${index}`} className="space-y-2">
                                    <p className="ml-auto max-w-[86%] rounded-2xl rounded-br-md bg-indigo-400/15 px-3 py-2 text-[12px] leading-5 text-white/75">{entry.question}</p>
                                    <p className="max-w-[90%] rounded-2xl rounded-bl-md bg-white/[0.06] px-3 py-2 text-[12px] leading-6 text-white/60">{entry.answer}</p>
                                </div>
                            ))}
                            <div className="flex flex-wrap gap-2">
                                {['案发时你在哪里？', '你最后一次见到死者是什么时候？', '你觉得谁最可疑？'].map(item => (
                                    <button key={item} type="button" disabled={asking} onClick={() => void askSuspect(selectedSuspect, item)} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] text-white/50 disabled:opacity-40">{item}</button>
                                ))}
                            </div>
                            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] p-1.5">
                                <input
                                    value={question}
                                    onChange={event => setQuestion(event.target.value)}
                                    onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!asking) void askSuspect(selectedSuspect, question); } }}
                                    placeholder="问嫌疑人一个问题…"
                                    className="min-h-10 min-w-0 flex-1 bg-transparent px-2 text-[12px] text-white outline-none placeholder:text-white/25"
                                />
                                <button type="button" aria-label="发送问题" disabled={asking || !question.trim()} onClick={() => void askSuspect(selectedSuspect, question)} className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-500 text-white disabled:opacity-30">{asking ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <PaperPlaneTilt size={16} weight="fill" />}</button>
                            </div>
                            {accuseConfirm ? (
                                <div className="rounded-2xl border border-rose-300/20 bg-rose-400/[0.08] p-3">
                                    <p className="text-[12px] leading-5 text-rose-100/80">确定指认 {selectedSuspect.name} 是凶手？指认后不能更改。</p>
                                    <div className="mt-2 flex gap-2">
                                        <ModeButton variant="ghost" className="flex-1" onClick={() => setAccuseConfirm(false)}>再想想</ModeButton>
                                        <ModeButton variant="danger" className="flex-1" onClick={() => accuse(selectedSuspect.id)}>确认指认</ModeButton>
                                    </div>
                                </div>
                            ) : (
                                <ModeButton variant="danger" className="w-full" onClick={() => setAccuseConfirm(true)}>指认 TA 是凶手</ModeButton>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {accuseOpen && !ended && (
                <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50" onClick={() => setAccuseOpen(false)}>
                    <div className="w-full max-w-lg rounded-t-[28px] border-t border-white/10 bg-[#17121f] px-4 pb-[calc(var(--safe-bottom,0px)+16px)] pt-4" onClick={event => event.stopPropagation()}>
                        <div className="flex items-center justify-between">
                            <div><h2 className="text-[16px] font-bold text-white">指认凶手</h2><p className="mt-0.5 text-[11px] text-white/35">选一个人，提交后本局结束</p></div>
                            <button type="button" aria-label="关闭指认" onClick={() => setAccuseOpen(false)} className="text-[12px] text-white/40">关闭</button>
                        </div>
                        <div className="mt-3 grid gap-2">
                            {session.suspects.map(suspect => (
                                <button key={suspect.id} type="button" onClick={() => setAccuseId(suspect.id)} className={`flex items-center gap-3 rounded-2xl border px-3 py-3 text-left ${accuseId === suspect.id ? 'border-rose-300/40 bg-rose-400/15' : 'border-white/10 bg-white/[0.04]'}`}>
                                    <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-[12px] font-bold text-white/70">{suspect.name.slice(0, 1)}</span>
                                    <span className="min-w-0 flex-1"><span className="block truncate text-[12px] text-white/75">{suspect.name}</span><span className="block truncate text-[10px] text-white/35">{suspect.identity}</span></span>
                                </button>
                            ))}
                        </div>
                        <ModeButton variant="danger" className="mt-3 w-full" disabled={!accuseId} onClick={() => accuseId && accuse(accuseId)}>确认指认</ModeButton>
                    </div>
                </div>
            )}
        </GameModeShell>
    );
}
