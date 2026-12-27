// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import CharacterUserPersonaEditor from './CharacterUserPersonaEditor';

let root: Root | undefined;
let host: HTMLDivElement | undefined;

beforeAll(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
    if (root) await act(async () => { root!.unmount(); });
    root = undefined;
    host?.remove();
    host = undefined;
});

async function render(value: any, onChange = vi.fn()) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
        root!.render(React.createElement(CharacterUserPersonaEditor, {
            value,
            onChange,
            characterName: '小青',
            fallbackName: '我',
            otherCharacterNames: ['小雨', '阿澈'],
        }));
    });
    return { host, onChange };
}

describe('角色专属用户资料', () => {
    it('显示角色会如何称呼用户，并在名字撞上另一个角色时警告', async () => {
        const { host } = await render({ name: '小雨' });
        expect(host.querySelector('[data-persona-identity-preview]')?.textContent).toContain('在 小青 面前，角色会称呼你为「小雨」');
        expect(host.querySelector('[data-persona-identity-preview]')?.textContent).toContain('整体档案中的「我」');
        expect(host.querySelector('[data-persona-name-collision]')?.textContent).toContain('和另一位角色「小雨」同名');
    });

    it('普通名字没有冲突，清空按钮只清空角色的专属文字资料', async () => {
        const { host, onChange } = await render({ name: '阿夏', supplement: '同学' });
        expect(host.querySelector('[data-persona-name-collision]')).toBeNull();
        const clear = [...host.querySelectorAll('button')].find(item => item.textContent?.includes('清空专属文字资料'));
        expect(clear).toBeTruthy();
        await act(async () => { clear!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
        expect(onChange).toHaveBeenCalledWith({});
    });
});
