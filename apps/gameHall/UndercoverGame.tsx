import React, { useMemo, useState } from 'react';
import type { APIConfig, CharacterProfile, Toast } from '../../types';
import { generateAiText, parseAiJson } from '../../utils/aiTextGeneration';
import {
    createGameHallId,
    UNDERCOVER_FALLBACK_PAIRS,
    type UndercoverPlayer,
    type UndercoverRound,
    type UndercoverSession,
    type UndercoverWordPair,
} from '../../utils/gameHall';
import { BusyHint, GameModeShell, ModeButton, ModeHeader } from './shared';
import { ArrowClockwise, CaretRight, Check, CheckCircle, Sparkle, UsersThree } from '@phosphor-icons/react';

interface Props {
    session?: UndercoverSession;
    onChange: (session: UndercoverSession) => void;
    onBack: () => void;
    apiConfig: APIConfig;
    characters: CharacterProfile[];
    addToast: (message: string, type?: Toast['type']) => void;
}

const GENERIC_NAMES = ['AI 玩家·青柠', 'AI 玩家·阿岚', 'AI 玩家·小北', 'AI 玩家·橙子', 'AI 玩家·海盐'];

const roleOf = (player: UndercoverPlayer, undercoverId: string) => player.id === undercoverId ? 'undercover' : 'civilian';
const wordOf = (pair: UndercoverWordPair, player: UndercoverPlayer, undercoverId: string) =>
    player.id === undercoverId ? pair.undercover : pair.civilian;
const cluesOf = (pair: UndercoverWordPair, player: UndercoverPlayer, undercoverId: string) =>
    player.id === undercoverId ? pair.undercoverClues : pair.civilianClues;

const normalizeDescriptions = (value: unknown, players: UndercoverPlayer[], pair: UndercoverWordPair, undercoverId: string, round: number) => {
    const result: Record<string, string> = {};
    const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    for (const player of players) {
        const generated = typeof source[player.id] === 'string' ? String(source[player.id]).trim().slice(0, 100) : '';
        if (generated) {
            result[player.id] = generated;
            continue;
        }
        const clues = cluesOf(pair, player, undercoverId);
        result[player.id] = clues.length ? clues[(round - 1) % clues.length] : '这个我有点说不好，先听听大家怎么说。';
    }
    return result;
};

export default function UndercoverGame({ session, onChange, onBack, apiConfig, characters, addToast }: Props) {
    const [selectedIds, setSelectedIds] = useState<string[]>(() => characters.slice(0, 3).map(character => character.id));
    const [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState('');
    const [notice, setNotice] = useState('');

    const selectedCharacters = useMemo(
        () => selectedIds.map(id => characters.find(character => character.id === id)).filter((character): character is CharacterProfile => !!character),
        [characters, selectedIds],
    );

    const toggleCharacter = (id: string) => {
        if (selectedIds.includes(id)) {
            setSelectedIds(selectedIds.filter(item => item !== id));
            return;
        }
        if (selectedIds.length >= 3) {
            addToast('最多选择 3 名角色，其他位置由 AI 玩家补齐', 'info');
            return;
        }
        setSelectedIds([...selectedIds, id]);
    };

    const createWordPair = async (): Promise<{ pair: UndercoverWordPair; fallback: boolean }> => {
        try {
            const raw = await generateAiText(
                apiConfig,
                '你是一位谁是卧底游戏的主持人。只输出一个 JSON 对象。',
                '请设计一组适合“谁是卧底”的词对：平民词和卧底词要相似但不同。再分别给平民词、卧底词各写 3 条不会直接说出词语本身的描述线索。只输出 JSON：{"civilian":"...","undercover":"...","civilianClues":["..."],"undercoverClues":["..."]}',
                { maxTokens: 700 },
            );
            const parsed = parseAiJson(raw) as Partial<UndercoverWordPair> | null;
            const civilian = typeof parsed?.civilian === 'string' ? parsed.civilian.trim().slice(0, 20) : '';
            const undercover = typeof parsed?.undercover === 'string' ? parsed.undercover.trim().slice(0, 20) : '';
            const civilianClues = Array.isArray(parsed?.civilianClues)
                ? parsed.civilianClues.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map(item => item.trim().slice(0, 60)).slice(0, 5)
                : [];
            const undercoverClues = Array.isArray(parsed?.undercoverClues)
                ? parsed.undercoverClues.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map(item => item.trim().slice(0, 60)).slice(0, 5)
                : [];
            if (!civilian || !undercover || civilian === undercover || !civilianClues.length || !undercoverClues.length) throw new Error('词对不完整');
            return { pair: { civilian, undercover, civilianClues, undercoverClues }, fallback: false };
        } catch {
            return { pair: UNDERCOVER_FALLBACK_PAIRS[Math.floor(Math.random() * UNDERCOVER_FALLBACK_PAIRS.length)], fallback: true };
        }
    };

    const generateDescriptions = async (players: UndercoverPlayer[], pair: UndercoverWordPair, undercoverId: string, round: number) => {
        const aiPlayers = players.filter(player => !player.isUser && player.alive);
        const fallbackDescriptions = normalizeDescriptions({}, aiPlayers, pair, undercoverId, round);
        if (!aiPlayers.length) return { descriptions: fallbackDescriptions, fallback: true };
        try {
            const profiles = aiPlayers.map(player => {
                const character = characters.find(item => item.id === player.characterId);
                const word = wordOf(pair, player, undercoverId);
                const clues = cluesOf(pair, player, undercoverId).join('；');
                return `玩家ID：${player.id}\n名字：${player.name}\n人设：${(character?.description || character?.systemPrompt || '普通玩家').slice(0, 180)}\n你拿到的词：${word}\n可以借用的特征：${clues}`;
            }).join('\n\n');
            const raw = await generateAiText(
                apiConfig,
                '你是“谁是卧底”游戏里的 AI 玩家。每名玩家只知道自己的身份。请严格按玩家 ID 输出一句自然的描述，不能直接说出词语本身，也不要暴露谁是卧底。只输出一个 JSON 对象。',
                `这是第 ${round} 轮。请为下面每名玩家写一句描述，让他们各自的人设和用词习惯不同，但都围绕自己拿到的词。不要复述“可以借用的特征”，用更口语化的一句话表达。\n\n${profiles}\n\n只输出 JSON：{"descriptions":{"玩家ID":"一句描述"}}`,
                { maxTokens: 900 },
            );
            const parsed = parseAiJson(raw) as { descriptions?: unknown } | null;
            return { descriptions: normalizeDescriptions(parsed?.descriptions, aiPlayers, pair, undercoverId, round), fallback: false };
        } catch {
            return { descriptions: fallbackDescriptions, fallback: true };
        }
    };

    const buildPlayers = (): UndercoverPlayer[] => {
        const chosen = selectedCharacters.slice(0, 3).map(character => ({
            id: character.id, name: character.name, isUser: false, characterId: character.id, alive: true,
        }));
        const generic = GENERIC_NAMES.slice(0, 3 - chosen.length).map((name, index) => ({
            id: `ai-${index + 1}`, name, isUser: false, alive: true,
        }));
        return [{ id: 'user', name: '你', isUser: true, alive: true }, ...chosen, ...generic].slice(0, 4);
    };

    const startGame = async () => {
        if (busy) return;
        setBusy(true);
        setNotice('');
        try {
            const { pair, fallback: pairFallback } = await createWordPair();
            const players = buildPlayers();
            const undercoverId = players[Math.floor(Math.random() * players.length)].id;
            const { descriptions, fallback: descriptionFallback } = await generateDescriptions(players, pair, undercoverId, 1);
            onChange({
                id: createGameHallId('undercover'),
                phase: 'describe',
                round: 1,
                wordPair: pair,
                undercoverId,
                players,
                roundDescriptions: descriptions,
                history: [],
                usedFallback: pairFallback || descriptionFallback,
                createdAt: Date.now(),
            });
            setDraft('');
            if (pairFallback || descriptionFallback) {
                setNotice('AI 暂时没有接上，本局使用本地词库和描述；配置对话模型后可以玩 AI 生成版。');
            } else {
                addToast('身份和词语已经分配', 'success');
            }
        } catch {
            addToast('开局失败，请重试', 'error');
        } finally {
            setBusy(false);
        }
    };

    const submitDescription = () => {
        if (!session || session.phase !== 'describe' || !draft.trim()) return;
        onChange({
            ...session,
            phase: 'vote',
            roundDescriptions: { ...session.roundDescriptions, user: draft.trim().slice(0, 100) },
        });
        setDraft('');
    };

    const vote = async (targetId: string) => {
        if (!session || session.phase !== 'vote' || busy) return;
        setBusy(true);
        const alive = session.players.filter(player => player.alive);
        const votes: Record<string, string> = { user: targetId };
        for (const player of alive.filter(item => !item.isUser)) {
            const targets = alive.filter(item => item.id !== player.id);
            votes[player.id] = targets[Math.floor(Math.random() * targets.length)].id;
        }
        const counts = new Map<string, number>();
        for (const target of Object.values(votes)) counts.set(target, (counts.get(target) || 0) + 1);
        const max = Math.max(...counts.values());
        const tied = [...counts.entries()].filter(([, count]) => count === max).map(([id]) => id);
        const eliminatedId = tied[Math.floor(Math.random() * tied.length)];
        const eliminated = session.players.find(player => player.id === eliminatedId)!;
        const nextPlayers = session.players.map(player => player.id === eliminated.id ? { ...player, alive: false } : player);
        const aliveAfter = nextPlayers.filter(player => player.alive);

        let result: UndercoverSession['result'];
        if (eliminated.id === session.undercoverId) result = 'civilians';
        else if (eliminated.isUser) result = 'user-out';
        else if (aliveAfter.length <= 2 && aliveAfter.some(player => player.id === session.undercoverId)) result = 'undercover';

        const record: UndercoverRound = {
            round: session.round,
            descriptions: session.roundDescriptions,
            votes,
            eliminatedId: eliminated.id,
            eliminatedName: eliminated.name,
            eliminatedRole: roleOf(eliminated, session.undercoverId),
            ...(result ? { result } : {}),
        };
        const history = [...session.history, record];

        if (result) {
            onChange({ ...session, phase: 'ended', players: nextPlayers, history, result });
            addToast('本局结束', 'info');
            setBusy(false);
            return;
        }

        try {
            const nextRound = session.round + 1;
            const { descriptions, fallback } = await generateDescriptions(nextPlayers, session.wordPair, session.undercoverId, nextRound);
            onChange({
                ...session,
                phase: 'describe',
                round: nextRound,
                players: nextPlayers,
                roundDescriptions: descriptions,
                history,
                usedFallback: session.usedFallback || fallback,
            });
            setDraft('');
            if (fallback) setNotice('AI 描述暂时没有接上，本轮使用本地线索。');
        } catch {
            addToast('下一轮生成失败，请重试', 'error');
        } finally {
            setBusy(false);
        }
    };

    const userName = '你';
    const userPlayer = session?.players.find(player => player.isUser);
    const userWord = session ? (session.undercoverId === 'user' ? session.wordPair.undercover : session.wordPair.civilian) : '';
    const lastRound = session?.history[session.history.length - 1];
    const alivePlayers = session?.players.filter(player => player.alive) ?? [];

    if (!session) {
        return (
            <GameModeShell>
                <ModeHeader title="谁是卧底" subtitle="你 + AI 玩家 · 一句话找卧底" onBack={onBack} />
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 no-scrollbar">
                    <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-violet-500/20 via-white/[0.06] to-sky-500/10 p-5">
                        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10 text-violet-200"><UsersThree size={30} weight="duotone" /></div>
                        <h2 className="mt-4 text-[22px] font-bold">找出那个拿到不同词的人</h2>
                        <p className="mt-2 text-[12px] leading-6 text-white/50">
                            每人拿到一个词，平民的词相同，卧底拿到一个相似但不同的词。每轮每人用一句话描述自己的词，然后投票淘汰最可疑的人。
                        </p>
                    </div>
                    <div className="mt-5">
                        <div className="flex items-center justify-between">
                            <h3 className="text-[13px] font-semibold text-white/80">选择 AI 玩家</h3>
                            <span className="text-[10px] text-white/35">已选 {selectedCharacters.length} / 3</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-5 text-white/35">不足 3 人的位置会自动补 AI 玩家，你固定参加本局。</p>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            {characters.length === 0 && <div className="col-span-2 rounded-2xl border border-dashed border-white/10 px-3 py-6 text-center text-[11px] text-white/35">还没有角色，本局会使用 3 名 AI 玩家</div>}
                            {characters.map(character => {
                                const active = selectedIds.includes(character.id);
                                return (
                                    <button
                                        key={character.id}
                                        type="button"
                                        onClick={() => toggleCharacter(character.id)}
                                        className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left transition ${active ? 'border-violet-300/40 bg-violet-400/15' : 'border-white/10 bg-white/[0.04]'}`}
                                    >
                                        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[12px] font-bold ${active ? 'bg-violet-300 text-[#180e2d]' : 'bg-white/10 text-white/50'}`}>{character.name.slice(0, 1)}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[12px] font-medium text-white/75">{character.name}</span>
                                            <span className="block truncate text-[10px] text-white/30">{active ? '参加本局' : '点选加入'}</span>
                                        </span>
                                        {active && <Check size={15} className="shrink-0 text-violet-200" />}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-[11px] leading-5 text-white/40">
                        你只会看到自己的词，不会知道自己的身份。卧底要藏到最后，平民要把他投出去。
                    </div>
                    <ModeButton className="mt-5 w-full" onClick={() => void startGame()} disabled={busy}>
                        {busy ? <BusyHint>正在发牌…</BusyHint> : <><Sparkle size={16} weight="fill" className="mr-2" /> 开始一局</>}
                    </ModeButton>
                </div>
            </GameModeShell>
        );
    }

    const ended = session.phase === 'ended';
    const result = session.result;
    const undercover = session.players.find(player => player.id === session.undercoverId);
    const userIsUndercover = session.undercoverId === 'user';
    const resultTitle = result === 'civilians' ? '平民获胜' : result === 'undercover' ? '卧底获胜' : '你被淘汰';
    const resultDetail = result === 'user-out'
        ? `卧底是${undercover?.name || '未知玩家'}。`
        : result === 'civilians'
            ? `卧底${undercover?.name || '未知玩家'}被找出来了。`
            : '卧底撑到了最后。';

    return (
        <GameModeShell>
            <ModeHeader
                title="谁是卧底"
                subtitle={ended ? '本局结束' : `第 ${session.round} 轮 · ${session.phase === 'describe' ? '描述词语' : '投票淘汰'}`}
                onBack={onBack}
                right={!ended ? (
                    <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] text-white/40">存活 {alivePlayers.length}</span>
                ) : undefined}
            />
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 no-scrollbar">
                {notice && (
                    <div className="mb-3 rounded-2xl border border-amber-300/15 bg-amber-300/[0.07] px-3 py-2 text-[11px] leading-5 text-amber-100/65">{notice}</div>
                )}
                <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-gradient-to-r from-violet-500/20 to-fuchsia-500/10 p-4">
                    <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold tracking-[0.2em] text-violet-200/70">你的词</div>
                        <div className="mt-1 text-[26px] font-black tracking-wide text-white">{userWord}</div>
                    </div>
                    <div className="text-right text-[10px] leading-5 text-white/35">
                        <div>{userIsUndercover ? '卧底身份：未知' : '平民身份：未知'}</div>
                        <div>活下去，找同类</div>
                    </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                    {session.players.map(player => (
                        <span key={player.id} className={`rounded-full border px-2.5 py-1 text-[10px] ${player.alive ? 'border-white/10 bg-white/[0.07] text-white/65' : 'border-white/[0.06] bg-white/[0.02] text-white/25 line-through'}`}>
                            {player.name}{player.isUser ? '（你）' : ''}
                        </span>
                    ))}
                </div>

                {lastRound && !ended && (
                    <div className="mt-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-[11px] text-white/45">
                        上一轮淘汰：{lastRound.eliminatedName}（{lastRound.eliminatedRole === 'undercover' ? '卧底' : '平民'}）
                    </div>
                )}

                {ended && (
                    <div className="mt-4 rounded-3xl border border-violet-300/20 bg-violet-400/[0.1] p-4">
                        <div className="text-[10px] font-bold tracking-[0.2em] text-violet-200/70">本局结果</div>
                        <h2 className="mt-1 text-[22px] font-black text-white">{resultTitle}</h2>
                        <p className="mt-1 text-[12px] leading-5 text-white/50">{resultDetail}</p>
                        <div className="mt-3 grid gap-2">
                            {session.players.map(player => (
                                <div key={player.id} className="flex items-center gap-2 rounded-2xl bg-black/10 px-3 py-2 text-[12px]">
                                    <span className={`min-w-0 flex-1 truncate ${player.alive ? 'text-white/75' : 'text-white/35 line-through'}`}>{player.name}{player.isUser ? '（你）' : ''}</span>
                                    <span className={`rounded-full px-2 py-0.5 text-[10px] ${player.id === session.undercoverId ? 'bg-rose-400/20 text-rose-200' : 'bg-white/10 text-white/45'}`}>
                                        {player.id === session.undercoverId ? '卧底' : '平民'} · {wordOf(session.wordPair, player, session.undercoverId)}
                                    </span>
                                </div>
                            ))}
                        </div>
                        <ModeButton className="mt-4 w-full" onClick={() => void startGame()} disabled={busy}>
                            {busy ? <BusyHint>正在发牌…</BusyHint> : <><ArrowClockwise size={16} className="mr-2" /> 再来一局</>}
                        </ModeButton>
                    </div>
                )}

                {!ended && (
                    <>
                        <div className="mt-5 flex items-center justify-between">
                            <h3 className="text-[13px] font-semibold text-white/80">本轮描述</h3>
                            <span className="text-[10px] text-white/30">不能直接说出词语</span>
                        </div>
                        <div className="mt-2 space-y-2">
                            {alivePlayers.map(player => {
                                const description = session.roundDescriptions[player.id] || '';
                                return (
                                    <div key={player.id} className="rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-3">
                                        <div className="flex items-center gap-2 text-[11px] text-white/40">
                                            <span className={`grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold ${player.isUser ? 'bg-white text-[#1b1730]' : 'bg-violet-300/20 text-violet-200'}`}>{player.name.slice(0, 1)}</span>
                                            <span className="min-w-0 flex-1 truncate text-white/70">{player.name}{player.isUser ? '（你）' : ''}</span>
                                            {!player.isUser && <span className="text-[9px] text-white/25">AI</span>}
                                        </div>
                                        <p className={`mt-2 text-[13px] leading-6 ${description ? 'text-white/70' : 'text-white/25'}`}>{description || (session.phase === 'describe' ? '正在等你说完…' : '没有描述')}</p>
                                    </div>
                                );
                            })}
                        </div>

                        {session.phase === 'describe' && !ended && (
                            <div className="mt-3">
                                <textarea
                                    aria-label="你的描述"
                                    value={draft}
                                    maxLength={100}
                                    onChange={event => setDraft(event.target.value)}
                                    placeholder="用一句话描述你的词，别直接说出来…"
                                    rows={2}
                                    className="min-h-20 w-full resize-none rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-[13px] leading-6 text-white outline-none placeholder:text-white/25 focus:border-violet-300/30"
                                />
                                <ModeButton className="mt-2 w-full" onClick={submitDescription} disabled={busy || !draft.trim()}>
                                    提交我的描述 <CaretRight size={15} className="ml-1" />
                                </ModeButton>
                            </div>
                        )}

                        {session.phase === 'vote' && !ended && (
                            <div className="mt-4">
                                <h3 className="text-[13px] font-semibold text-white/80">投票淘汰</h3>
                                <p className="mt-1 text-[11px] text-white/35">投票后 AI 玩家也会同时投票，得票最多的人出局。</p>
                                <div className="mt-2 grid grid-cols-2 gap-2">
                                    {alivePlayers.filter(player => !player.isUser).map(player => (
                                        <button
                                            key={player.id}
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void vote(player.id)}
                                            className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-3 text-left active:bg-rose-400/10 disabled:opacity-40"
                                        >
                                            <CheckCircle size={16} weight="fill" className="text-rose-300/70" />
                                            <span className="min-w-0 flex-1 truncate text-[12px] text-white/70">{player.name}</span>
                                        </button>
                                    ))}
                                </div>
                                {busy && <div className="mt-3"><BusyHint>AI 玩家正在投票…</BusyHint></div>}
                            </div>
                        )}
                    </>
                )}
            </div>
        </GameModeShell>
    );
}
