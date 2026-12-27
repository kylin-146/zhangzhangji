// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    characters: [] as any[],
    characterGroups: [] as any[],
    userProfile: { name: '我', avatar: '', bio: '' },
    closeApp: vi.fn(),
    updateCharacter: vi.fn(),
    saveCharacter: vi.fn(),
    getCharacter: vi.fn(),
    trackEvent: vi.fn(),
}));

vi.mock('../context/OSContext', () => ({
    useOS: () => ({
        characters: mocks.characters,
        characterGroups: mocks.characterGroups,
        updateCharacter: mocks.updateCharacter,
        closeApp: mocks.closeApp,
        userProfile: mocks.userProfile,
    }),
}));
vi.mock('./db', () => ({ DB: { getCharacter: mocks.getCharacter, saveCharacter: mocks.saveCharacter } }));
vi.mock('./analytics', () => ({ trackEvent: mocks.trackEvent }));

import RelationshipsApp from '../apps/RelationshipsApp';

function fixtureCharacters() {
    return [
        { id: 'a', name: '甲', avatar: '', groupId: 'g1', definedRelationships: { toPlayer: '恋人', fromPlayer: '朋友', characters: { b: '同事', ghost: '幽灵' } } },
        { id: 'b', name: '乙', avatar: '', groupId: 'g2', definedRelationships: { toPlayer: '对手', characters: { a: '搭档' } } },
        { id: 'c', name: '丙', avatar: '', groupId: 'g1', definedRelationships: { fromPlayer: '粉丝' } },
        { id: 'd', name: '丁', avatar: '', definedRelationships: { characters: { b: '老师' } } },
    ];
}

let root: Root;
let host: HTMLDivElement;

const flush = async () => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
};

async function renderApp() {
    await act(async () => { root.render(React.createElement(RelationshipsApp)); });
}

const click = (element: Element | null) => {
    if (!element) throw new Error('找不到要点击的元素');
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
};

const button = (text: string) => Array.from(host.querySelectorAll('button')).find(node => node.textContent?.trim() === text || node.getAttribute('aria-label') === text) as HTMLButtonElement | undefined;
const tab = (text: string) => Array.from(host.querySelectorAll('[role="tab"]')).find(node => node.textContent?.trim() === text) as HTMLButtonElement | undefined;
const select = (label: string) => host.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement | null;
const searchInput = () => host.querySelector('input[aria-label="搜索角色或关系"]') as HTMLInputElement | null;
const relationInput = () => host.querySelector('input[placeholder="例如：朋友、恋人、同事、竞争对手"]') as HTMLInputElement | null;
const graphSvg = () => host.querySelector('svg[aria-label="人物关系图"]') as SVGSVGElement | null;
const viewportGroup = () => host.querySelector('[data-relationship-viewport="true"]') as SVGGElement | null;
const graphNode = (id: string) => host.querySelector(`[data-relationship-node="${id}"]`) as SVGGElement | null;
const graphEdge = (id: string) => host.querySelector(`[data-relationship-edge="${id}"]`) as SVGGElement | null;

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
    const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

async function openGraph() {
    await act(async () => { click(tab('关系图')!); });
}

function pointerEvent(type: string, pointerId: number, clientX: number, clientY: number) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button: 0 });
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    Object.defineProperty(event, 'pointerType', { value: 'touch' });
    return event;
}

function readTransform() {
    const text = viewportGroup()?.getAttribute('transform') ?? '';
    const match = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(text);
    return {
        text,
        x: match ? Number(match[1]) : Number.NaN,
        y: match ? Number(match[2]) : Number.NaN,
        scale: match ? Number(match[3]) : Number.NaN,
    };
}

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mocks.characters = fixtureCharacters();
    mocks.characterGroups = [{ id: 'g1', name: '朋友', createdAt: 1 }, { id: 'g2', name: '同事', createdAt: 2 }];
    mocks.userProfile = { name: '我', avatar: '', bio: '' };
    mocks.getCharacter.mockImplementation(async (id: string) => mocks.characters.find(character => character.id === id));
    mocks.saveCharacter.mockImplementation(async (next: any) => {
        mocks.characters = mocks.characters.map(character => character.id === next.id ? next : character);
    });
    mocks.updateCharacter.mockImplementation(async (id: string, updater: (character: any) => any) => {
        mocks.characters = mocks.characters.map(character => character.id === id ? { ...character, ...updater(character) } : character);
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await renderApp();
});

afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    vi.unstubAllGlobals();
});

describe('人物关系列表 / 关系图切换', () => {
    it('默认保留列表编辑：选择方向、填写并保存到 definedRelationships', async () => {
        expect(tab('列表')?.getAttribute('aria-selected')).toBe('true');
        expect(select('从谁的视角')?.value).toBe('a');
        expect(select('关系对象')?.value).toBe('player');
        expect(button('角色看玩家')?.getAttribute('aria-pressed')).toBe('true');
        expect(relationInput()?.value).toBe('恋人');

        await act(async () => { setValue(relationInput()!, '挚友'); });
        const save = button('保存关系')!;
        expect(save.disabled).toBe(false);
        await act(async () => { click(save); await flush(); });

        expect(mocks.saveCharacter).toHaveBeenCalledTimes(1);
        expect(mocks.saveCharacter.mock.calls[0][0].definedRelationships).toMatchObject({
            toPlayer: '挚友',
            fromPlayer: '朋友',
            characters: { b: '同事', ghost: '幽灵' },
        });
        expect(mocks.updateCharacter).toHaveBeenCalledWith('a', expect.any(Function));
        expect(host.textContent).toContain('已保存');
        expect(mocks.trackEvent).toHaveBeenCalledWith('保存人物关系', { 方向: '玩家角色' });

        // 切去关系图再切回列表，原列表入口仍在。
        await openGraph();
        expect(tab('关系图')?.getAttribute('aria-selected')).toBe('true');
        await act(async () => { click(tab('列表')!); });
        expect(relationInput()).not.toBeNull();
        expect(graphSvg()).toBeNull();
    });

    it('关系图包含玩家和所有角色节点、有向边与关系标签；双向边是两条不同弧线', async () => {
        await openGraph();
        expect(tab('关系图')?.getAttribute('aria-selected')).toBe('true');
        expect(Array.from(host.querySelectorAll('[data-relationship-node]')).map(node => node.getAttribute('data-relationship-node'))).toEqual([
            'player', 'character:a', 'character:b', 'character:c', 'character:d',
        ]);
        // 选中的边画在最上层，DOM 顺序会变，但边的集合完整。
        expect(Array.from(host.querySelectorAll('[data-relationship-edge]')).map(edge => edge.getAttribute('data-relationship-edge')).sort()).toEqual([
            'character:a->player',
            'player->character:a',
            'character:a->character:b',
            'character:b->player',
            'character:b->character:a',
            'player->character:c',
            'character:d->character:b',
        ].sort());
        expect(graphNode('player')?.getAttribute('aria-label')).toBe('玩家 我，编辑关系');
        expect(graphNode('character:a')?.getAttribute('aria-label')).toBe('角色 甲，编辑关系');
        expect(graphEdge('character:a->player')?.getAttribute('aria-label')).toBe('甲 对 我 的关系：恋人');
        expect(graphEdge('player->character:a')?.getAttribute('aria-label')).toBe('我 对 甲 的关系：朋友');
        expect(graphEdge('character:a->character:b')?.getAttribute('aria-label')).toBe('甲 对 乙 的关系：同事');
        expect(host.textContent).toContain('4 个角色 · 7 条关系');

        const forward = graphEdge('character:a->player')!;
        const backward = graphEdge('player->character:a')!;
        const forwardPath = forward.querySelector('path')!;
        const backwardPath = backward.querySelector('path')!;
        expect(forwardPath.getAttribute('marker-end')).toMatch(/^url\(#.+arrow(?:-active)?\)$/);
        expect(backwardPath.getAttribute('marker-end')).toMatch(/^url\(#.+arrow(?:-active)?\)$/);
        expect(forwardPath.getAttribute('d')).not.toBe(backwardPath.getAttribute('d'));
        expect(forwardPath.getAttribute('d')).not.toBe(graphEdge('character:a->character:b')!.querySelector('path')!.getAttribute('d'));
        expect(forward.textContent).toContain('恋人');
        expect(backward.textContent).toContain('朋友');
    });

    it('点边把对应方向带入编辑器，修改后保存并刷新关系图标签', async () => {
        await openGraph();
        await act(async () => { click(graphEdge('character:b->player')!); });
        expect(select('从谁的视角')?.value).toBe('b');
        expect(select('关系对象')?.value).toBe('player');
        expect(button('角色看玩家')?.getAttribute('aria-pressed')).toBe('true');
        expect(relationInput()?.value).toBe('对手');

        await act(async () => { click(graphEdge('player->character:a')!); });
        expect(select('从谁的视角')?.value).toBe('a');
        expect(select('关系对象')?.value).toBe('player');
        expect(button('玩家看角色')?.getAttribute('aria-pressed')).toBe('true');
        expect(relationInput()?.value).toBe('朋友');

        await act(async () => { click(graphEdge('character:a->player')!); });
        expect(select('从谁的视角')?.value).toBe('a');
        expect(select('关系对象')?.value).toBe('player');
        expect(button('角色看玩家')?.getAttribute('aria-pressed')).toBe('true');
        expect(relationInput()?.value).toBe('恋人');

        await act(async () => { setValue(relationInput()!, '挚友'); });
        await act(async () => { click(button('保存关系')!); await flush(); });
        expect(mocks.saveCharacter).toHaveBeenCalledTimes(1);
        expect(mocks.saveCharacter.mock.calls[0][0].definedRelationships).toMatchObject({
            toPlayer: '挚友',
            fromPlayer: '朋友',
            characters: { b: '同事', ghost: '幽灵' },
        });
        expect(mocks.trackEvent).toHaveBeenCalledWith('保存人物关系', { 方向: '玩家角色' });

        await renderApp();
        expect(graphEdge('character:a->player')?.getAttribute('aria-label')).toBe('甲 对 我 的关系：挚友');
        expect(graphEdge('character:a->player')?.textContent).toContain('挚友');
        expect(graphEdge('player->character:a')?.textContent).toContain('朋友');
    });

    it('清空保存可删除图中关系，刷新后边与标签一起消失', async () => {
        await openGraph();
        await act(async () => { click(graphEdge('character:d->character:b')!); });
        expect(select('从谁的视角')?.value).toBe('d');
        expect(select('关系对象')?.value).toBe('b');
        expect(relationInput()?.value).toBe('老师');

        await act(async () => { setValue(relationInput()!, ''); });
        await act(async () => { click(button('保存关系')!); await flush(); });
        expect(mocks.saveCharacter).toHaveBeenCalledTimes(1);
        expect(mocks.saveCharacter.mock.calls[0][0].definedRelationships.characters).toEqual({});
        expect(mocks.trackEvent).toHaveBeenCalledWith('保存人物关系', { 方向: '角色角色' });

        await renderApp();
        expect(graphEdge('character:d->character:b')).toBeNull();
        expect(graphNode('character:d')).not.toBeNull();
        expect(graphNode('character:b')).not.toBeNull();
        expect(host.textContent).toContain('4 个角色 · 6 条关系');
    });

    it('点角色或玩家节点打开对应关系，角色间关系也能编辑', async () => {
        await openGraph();
        await act(async () => { click(graphNode('character:c')!); });
        expect(select('从谁的视角')?.value).toBe('c');
        expect(select('关系对象')?.value).toBe('player');
        expect(button('玩家看角色')?.getAttribute('aria-pressed')).toBe('true');
        expect(relationInput()?.value).toBe('粉丝');

        await act(async () => { click(graphNode('character:a')!); });
        expect(select('从谁的视角')?.value).toBe('a');
        expect(relationInput()?.value).toBe('恋人');
        expect(button('角色看玩家')?.getAttribute('aria-pressed')).toBe('true');

        await act(async () => { click(graphNode('character:d')!); });
        expect(select('从谁的视角')?.value).toBe('d');
        expect(select('关系对象')?.value).toBe('b');
        expect(relationInput()?.value).toBe('老师');
        expect(button('切换视角：查看对方眼中的关系')).toBeDefined();

        await act(async () => { click(graphNode('player')!); });
        expect(select('从谁的视角')?.value).toBe('a');
        expect(select('关系对象')?.value).toBe('player');
        expect(relationInput()?.value).toBe('恋人');

        // 键盘回车与空格也能激活节点。
        await act(async () => { graphNode('character:b')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
        expect(select('从谁的视角')?.value).toBe('b');
        expect(relationInput()?.value).toBe('对手');
        await act(async () => { graphNode('character:c')!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); });
        expect(select('从谁的视角')?.value).toBe('c');
        expect(relationInput()?.value).toBe('粉丝');
    });

    it('角色分组筛选与搜索收窄图和计数；无匹配时可一键清除筛选', async () => {
        await openGraph();
        expect(host.textContent).toContain('4 个角色 · 7 条关系');

        await act(async () => { setValue(select('按角色分组筛选')!, 'group:g1'); });
        expect(host.textContent).toContain('2 个角色 · 3 条关系');
        expect(graphNode('character:a')).not.toBeNull();
        expect(graphNode('character:c')).not.toBeNull();
        expect(graphNode('character:b')).toBeNull();
        expect(graphEdge('character:a->character:b')).toBeNull();

        await act(async () => { setValue(select('按角色分组筛选')!, 'ungrouped'); });
        expect(host.textContent).toContain('1 个角色 · 0 条关系');
        expect(graphNode('character:d')).not.toBeNull();
        expect(graphNode('character:b')).toBeNull();
        expect(graphEdge('character:d->character:b')).toBeNull();

        await act(async () => { setValue(select('按角色分组筛选')!, 'all'); });
        await act(async () => { setValue(searchInput()!, '乙'); });
        expect(host.textContent).toContain('3 个角色 · 4 条关系');
        expect(graphNode('character:b')).not.toBeNull();
        expect(graphNode('character:a')).not.toBeNull();
        expect(graphNode('character:d')).not.toBeNull();
        expect(graphNode('character:c')).toBeNull();
        expect(graphEdge('character:a->character:b')).not.toBeNull();

        await act(async () => { setValue(searchInput()!, '老师'); });
        expect(host.textContent).toContain('2 个角色 · 1 条关系');
        expect(graphNode('character:b')).not.toBeNull();
        expect(graphNode('character:d')).not.toBeNull();
        expect(graphNode('character:a')).toBeNull();
        expect(graphEdge('character:d->character:b')).not.toBeNull();
        expect(graphEdge('character:a->player')).toBeNull();

        await act(async () => { setValue(searchInput()!, '不存在'); });
        expect(graphSvg()).toBeNull();
        expect(host.textContent).toContain('没有匹配的角色或关系');
        expect(host.textContent).toContain('0 个角色 · 0 条关系');

        await act(async () => { click(button('清除筛选')!); });
        expect(searchInput()?.value).toBe('');
        expect(select('按角色分组筛选')?.value).toBe('all');
        expect(host.querySelectorAll('[data-relationship-node]')).toHaveLength(5);
        expect(host.querySelectorAll('[data-relationship-edge]')).toHaveLength(7);
        expect(host.textContent).toContain('4 个角色 · 7 条关系');
    });

    it('支持按钮缩放、复位、滚轮缩放与单指拖动，双指捏合可继续放大', async () => {
        await openGraph();
        expect(readTransform().text).toBe('translate(0 0) scale(1)');

        await act(async () => { click(button('放大关系图')!); });
        expect(readTransform().scale).toBeCloseTo(1.25);
        await act(async () => { click(button('缩小关系图')!); });
        expect(readTransform().scale).toBeCloseTo(1);
        expect(readTransform().x).toBeCloseTo(0);
        expect(readTransform().y).toBeCloseTo(0);
        await act(async () => { click(button('放大关系图')!); click(button('放大关系图')!); });
        expect(readTransform().scale).toBeCloseTo(1.5625);
        await act(async () => { click(button('复位关系图')!); });
        expect(readTransform().text).toBe('translate(0 0) scale(1)');

        const svg = graphSvg()!;
        await act(async () => {
            svg.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100, clientX: 100, clientY: 100 }));
        });
        expect(readTransform().scale).toBeCloseTo(1.25);
        expect(readTransform().x).toBeCloseTo(-25);
        expect(readTransform().y).toBeCloseTo(-25);
        await act(async () => { click(button('复位关系图')!); });

        await act(async () => {
            svg.dispatchEvent(pointerEvent('pointerdown', 7, 100, 100));
            svg.dispatchEvent(pointerEvent('pointermove', 7, 130, 120));
            svg.dispatchEvent(pointerEvent('pointerup', 7, 130, 120));
        });
        expect(readTransform().x).toBeCloseTo(30);
        expect(readTransform().y).toBeCloseTo(20);
        expect(readTransform().scale).toBeCloseTo(1);
        await act(async () => { click(button('复位关系图')!); });

        await act(async () => {
            svg.dispatchEvent(pointerEvent('pointerdown', 11, 100, 100));
            svg.dispatchEvent(pointerEvent('pointerdown', 12, 200, 100));
            svg.dispatchEvent(pointerEvent('pointermove', 11, 50, 100));
            svg.dispatchEvent(pointerEvent('pointermove', 12, 250, 100));
            svg.dispatchEvent(pointerEvent('pointerup', 11, 50, 100));
            svg.dispatchEvent(pointerEvent('pointerup', 12, 250, 100));
        });
        expect(readTransform().scale).toBeGreaterThan(1);
    });
});
