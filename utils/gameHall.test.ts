// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppID } from '../types';
import { INSTALLED_APPS } from '../constants';
import { SELF_SAFE_AREA_APPS } from './safeAreaApps';

const mocks = vi.hoisted(() => ({ getAsset: vi.fn(), saveAsset: vi.fn() }));
vi.mock('./db', () => ({ DB: { getAsset: mocks.getAsset, saveAsset: mocks.saveAsset } }));

import {
    MURDER_FALLBACK_CASE,
    TEXT_ADVENTURE_FALLBACK,
    TURTLE_FALLBACKS,
    UNDERCOVER_FALLBACK_PAIRS,
    createFallbackMurderSession,
    createFallbackTurtleSession,
    createLocalTextSession,
    loadGameHallState,
    saveGameHallState,
} from './gameHall';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

afterEach(() => vi.clearAllMocks());

describe('游戏大厅入口与本地玩法', () => {
    it('注册独立 App，四个模式都有入口', () => {
        expect(AppID.GameHall).toBe('game_hall');
        expect(INSTALLED_APPS.find(app => app.id === AppID.GameHall)).toMatchObject({ name: '游戏大厅', icon: 'GameHall' });
        expect(SELF_SAFE_AREA_APPS.has(AppID.GameHall)).toBe(true);
        const shell = read('../components/PhoneShell.tsx');
        expect(shell).toContain("const GameHallApp = lazyApp(() => import('../apps/GameHallApp'))");
        expect(shell).toContain('[AppID.GameHall]: GameHallApp');
        expect(shell).toContain('case AppID.GameHall: return <GameHallApp />');
        const source = read('../apps/GameHallApp.tsx');
        for (const title of ['海龟汤', '谁是卧底', '剧本杀', 'AI 文游']) expect(source).toContain(title);
    });

    it('海龟汤、卧底词对、剧本杀和本地文游都有可玩的兜底数据', () => {
        expect(TURTLE_FALLBACKS.length).toBeGreaterThanOrEqual(2);
        expect(TURTLE_FALLBACKS.every(item => item.surface && item.truth && item.quickQuestions.length > 0)).toBe(true);
        expect(UNDERCOVER_FALLBACK_PAIRS.length).toBeGreaterThanOrEqual(3);
        expect(UNDERCOVER_FALLBACK_PAIRS.every(item => item.civilian && item.undercover && item.civilianClues.length && item.undercoverClues.length)).toBe(true);
        expect(MURDER_FALLBACK_CASE.suspects.length).toBeGreaterThanOrEqual(3);
        expect(MURDER_FALLBACK_CASE.clues.length).toBeGreaterThanOrEqual(3);
        expect(MURDER_FALLBACK_CASE.suspects.some(item => item.id === MURDER_FALLBACK_CASE.murdererId)).toBe(true);
        for (const node of Object.values(TEXT_ADVENTURE_FALLBACK.nodes)) {
            for (const choice of node.choices) expect(TEXT_ADVENTURE_FALLBACK.nodes[choice.next]).toBeTruthy();
        }
        expect(createFallbackTurtleSession().usedFallback).toBe(true);
        expect(createFallbackMurderSession().questionLog).toEqual({});
        expect(createLocalTextSession().fallback).toBe(true);
    });

    it('游戏进度存进 IndexedDB 的 assets 仓库', async () => {
        mocks.getAsset.mockResolvedValue(JSON.stringify({ version: 1, updatedAt: 7, sessions: { turtle: { title: 'x' } } }));
        await expect(loadGameHallState()).resolves.toMatchObject({ version: 1, sessions: { turtle: { title: 'x' } } });
        await saveGameHallState({ version: 1, updatedAt: 8, sessions: {} });
        expect(mocks.saveAsset).toHaveBeenCalledWith('game_hall_state_v1', expect.stringContaining('"updatedAt":8'));
        mocks.getAsset.mockResolvedValue('{bad');
        await expect(loadGameHallState()).resolves.toMatchObject({ sessions: {} });
    });
});
