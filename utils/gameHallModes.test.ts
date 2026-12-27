// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIConfig, CharacterProfile } from '../types';

vi.mock('./aiTextGeneration', () => ({
    generateAiText: vi.fn().mockRejectedValue(new Error('offline test')),
    parseAiJson: vi.fn(),
    parseAiJsonArray: vi.fn(),
    aiJsonText: vi.fn(),
}));

import TurtleSoupGame from '../apps/gameHall/TurtleSoupGame';
import UndercoverGame from '../apps/gameHall/UndercoverGame';
import MurderGame from '../apps/gameHall/MurderGame';
import TextAdventureGame from '../apps/gameHall/TextAdventureGame';
import type { GameHallSessions } from './gameHall';

const apiConfig = { baseUrl: '', apiKey: '', model: '' } as APIConfig;
const toast = vi.fn();
const back = vi.fn();

const characters = [
    { id: 'c1', name: '阿青', description: '冷静的图书管理员', avatar: '' },
    { id: 'c2', name: '小满', description: '爱凑热闹的学生', avatar: '' },
] as unknown as CharacterProfile[];

function Harness({ initialMode }: { initialMode: keyof GameHallSessions }) {
    const [sessions, setSessions] = useState<GameHallSessions>({});
    const common = {
        apiConfig, addToast: toast, onBack: back,
        session: undefined,
        onChange: (session: any) => setSessions(previous => ({ ...previous, [initialMode]: session })),
    };
    const session = sessions[initialMode] as any;
    if (initialMode === 'turtle') return React.createElement(TurtleSoupGame, { ...common, session });
    if (initialMode === 'undercover') return React.createElement(UndercoverGame, { ...common, session, characters });
    if (initialMode === 'murder') return React.createElement(MurderGame, { ...common, session });
    return React.createElement(TextAdventureGame, { ...common, session });
}

const wait = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
    if (!Element.prototype.scrollTo) (Element.prototype as any).scrollTo = vi.fn();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

const clickText = (text: string) => {
    const button = [...host.querySelectorAll('button')].find(item => item.textContent?.includes(text));
    if (!button) throw new Error(`找不到按钮：${text}`);
    button.click();
    return button;
};

describe('游戏大厅四个模式可进入并启动', () => {
    it('海龟汤：无 API 时进入本地题库', async () => {
        act(() => root.render(React.createElement(Harness, { initialMode: 'turtle' })));
        await act(async () => { clickText('开始一局'); await wait(); });
        expect(host.textContent).toMatch(/酒吧里的那杯水|二十楼的按钮/);
        expect(host.textContent).toMatch(/当前没有连上|新谜题/);
    });

    it('谁是卧底：无 API 时也能发牌并进入描述阶段', async () => {
        act(() => root.render(React.createElement(Harness, { initialMode: 'undercover' })));
        await act(async () => { clickText('开始一局'); await wait(60); });
        expect(host.textContent).toContain('你的词');
        expect(host.querySelector('textarea[aria-label="你的描述"]')).not.toBeNull();
        expect(host.textContent).toContain('阿青');
        expect(host.textContent).toContain('小满');
    });

    it('剧本杀：无 API 时进入本地案件并显示嫌疑人', async () => {
        act(() => root.render(React.createElement(Harness, { initialMode: 'murder' })));
        await act(async () => { clickText('开始新案件'); await wait(); });
        expect(host.textContent).toContain('雨夜书房');
        expect(host.textContent).toContain('沈岚');
        expect(host.textContent).toContain('调查现场');
    });

    it('AI 文游：无 API 时进入本地互动故事并能选择行动', async () => {
        act(() => root.render(React.createElement(Harness, { initialMode: 'text' })));
        await act(async () => { clickText('开始这个故事'); await wait(); });
        expect(host.textContent).toContain('雾港来信');
        await act(async () => { clickText('打开信封'); await wait(); });
        expect(host.textContent).toContain('信里只有一句话');
    });
});
