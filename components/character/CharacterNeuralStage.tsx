import React from 'react';
import { CaretLeft, CaretRight, Trash } from '@phosphor-icons/react';
import type { CharacterProfile } from '../../types';
import TokenImg from '../os/TokenImg';

interface Props {
    characters: CharacterProfile[];
    index: number;
    activeCharacterId?: string;
    onIndexChange: (index: number) => void;
    onOpen: (character: CharacterProfile) => void;
    onDelete: (character: CharacterProfile, event: React.MouseEvent) => void;
}

/** 神经链接的夜间「角色星系」：中间是当前选中的角色，两侧是相邻角色。 */
export default function CharacterNeuralStage({ characters, index, activeCharacterId, onIndexChange, onOpen, onDelete }: Props) {
    const total = characters.length;
    if (!total) return null;
    const safeIndex = Math.min(Math.max(index, 0), total - 1);
    const current = characters[safeIndex];
    const previous = total > 1 ? characters[(safeIndex - 1 + total) % total] : null;
    const next = total > 1 ? characters[(safeIndex + 1) % total] : null;
    const change = (delta: number) => onIndexChange((safeIndex + delta + total) % total);
    const activate = (character: CharacterProfile, side?: 'previous' | 'next') => {
        if (side === 'previous') change(-1);
        else if (side === 'next') change(1);
        else onOpen(character);
    };

    const renderCard = (character: CharacterProfile, side?: 'previous' | 'next') => {
        const isCurrent = !side;
        const active = character.id === activeCharacterId;
        return (
            <div
                key={side || character.id}
                role="button"
                tabIndex={0}
                aria-label={isCurrent ? `打开${character.name}的资料` : `${side === 'previous' ? '上一位' : '下一位'}：${character.name}`}
                onClick={() => activate(character, side)}
                onKeyDown={event => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    activate(character, side);
                }}
                data-character-neural-card={isCurrent ? 'current' : side}
                className={`character-neu-card absolute left-1/2 top-1/2 overflow-hidden text-left transition-[transform,opacity] duration-300 active:scale-[0.98] ${
                    isCurrent
                        ? 'z-20 h-[316px] w-[224px] rounded-[28px] border-[3px] border-[#e7d9df] shadow-[0_20px_60px_rgba(0,0,0,0.55)]'
                        : 'z-10 h-[292px] w-[194px] rounded-[24px] border border-white/15 opacity-55'
                }`}
                style={{
                    transform: isCurrent
                        ? 'translate(-50%, -50%)'
                        : side === 'previous'
                            ? 'translate(calc(-50% - 108px), -50%) scale(0.82) rotate(-4deg)'
                            : 'translate(calc(-50% + 108px), -50%) scale(0.82) rotate(4deg)',
                }}
            >
                <div className={`absolute inset-0 ${isCurrent ? 'bg-gradient-to-b from-[#2f2836] to-[#111018]' : 'bg-[#1a1821]'}`} />
                <TokenImg value={character.avatar} className="absolute inset-0 h-full w-full object-cover" alt={character.name} />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/10 to-black/35" />
                {isCurrent && (
                    <>
                        <span className="absolute left-3 top-3 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[10px] font-medium tracking-wide text-white/90">
                            {active ? '当前角色' : character.isNpc ? 'NPC' : '已连接'}
                        </span>
                        <button
                            type="button"
                            aria-label={`删除${character.name}`}
                            onClick={event => { event.stopPropagation(); onDelete(character, event); }}
                            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-black/45 text-white/85 active:bg-black/70"
                        >
                            <Trash size={17} weight="regular" />
                        </button>
                    </>
                )}
                <div className={`absolute inset-x-0 bottom-0 ${isCurrent ? 'p-4' : 'p-3'}`}>
                    <div className={`truncate font-semibold tracking-wide text-white ${isCurrent ? 'text-[21px]' : 'text-[15px]'}`}>{character.name}</div>
                    {isCurrent && character.description && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/55">{character.description}</p>
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="character-neu-stage relative w-full" data-character-neural-stage>
            <div className="relative mx-auto h-[344px] w-full max-w-[390px]">
                {previous && renderCard(previous, 'previous')}
                {next && renderCard(next, 'next')}
                {renderCard(current)}
            </div>
            <p className="mt-0.5 text-center text-[11px] tracking-[0.08em] text-[#918a98]">左右切换 · 点中间卡片进入</p>
            <div className="mx-auto mt-2.5 flex w-full max-w-[310px] items-center justify-between">
                <button
                    type="button"
                    aria-label="上一个角色"
                    disabled={total <= 1}
                    onClick={() => change(-1)}
                    className="character-neu-arrow grid h-10 w-10 place-items-center rounded-full border border-white/5 bg-[#24232b] text-[#b8a9b1] active:bg-[#302d38] disabled:opacity-25"
                >
                    <CaretLeft size={22} weight="bold" />
                </button>
                <div className="min-w-0 px-3 text-center" aria-live="polite">
                    <div className="truncate text-[15px] font-semibold text-[#f2e9ed]">{current.name}</div>
                    <div className="mt-0.5 text-[11px] tabular-nums text-[#938c9a]">{safeIndex + 1} / {total}</div>
                </div>
                <button
                    type="button"
                    aria-label="下一个角色"
                    disabled={total <= 1}
                    onClick={() => change(1)}
                    className="character-neu-arrow grid h-10 w-10 place-items-center rounded-full border border-white/5 bg-[#24232b] text-[#b8a9b1] active:bg-[#302d38] disabled:opacity-25"
                >
                    <CaretRight size={22} weight="bold" />
                </button>
            </div>
        </div>
    );
}
