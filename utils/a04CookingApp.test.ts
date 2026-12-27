// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import A04CookingApp from '../apps/A04CookingApp';
import { recentCookedDish } from './homeRecords';
import { serveCookedDish } from '../apps/a04/cookingRecord';

const character = { id: 'c1', name: '小梨', home3D: undefined as ReturnType<typeof serveCookedDish> | undefined };
const updateCharacter = vi.fn((id: string, patch: (current: typeof character) => { home3D: typeof character.home3D }) => {
    expect(id).toBe(character.id);
    character.home3D = patch(character).home3D;
});
vi.mock('../context/OSContext', () => ({ useOS: () => ({ characters: [character], updateCharacter, closeApp: vi.fn() }) }));
vi.mock('../hooks/useLocalBackHandler', () => ({ useLocalBackHandler: vi.fn() }));
vi.mock('../components/os/BackButton', () => ({ default: ({ onClick }: {onClick: () => void}) => React.createElement('button', { onClick }, '返回') }));
vi.mock('../components/os/TokenImg', () => ({ default: () => null }));

describe('做饭桌面应用', () => {
    let host: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;
    beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); character.home3D = undefined; updateCharacter.mockClear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); act(() => root.render(React.createElement(A04CookingApp))); });
    afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
    const click = (label: string) => {
        const button = [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
        expect(button, `缺少按钮 ${label}`).toBeTruthy();
        act(() => button!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    };
    it('选择食材调料、下锅、出锅、装盘、上桌，只有上桌才保存', () => {
        click('小梨');
        expect((host.querySelector('button.a04-primary') as HTMLButtonElement).disabled).toBe(true);
        click('番茄'); click('鸡蛋'); click('盐'); click('下锅');
        expect(host.textContent).toContain('番茄炒蛋');
        expect(updateCharacter).not.toHaveBeenCalled();
        click('出锅'); click('装盘');
        expect(updateCharacter).not.toHaveBeenCalled();
        click('上桌');
        expect(updateCharacter).toHaveBeenCalledTimes(1);
        expect(recentCookedDish(character.home3D)?.name).toBe('番茄炒蛋');
        expect(host.textContent).toContain('番茄和鸡蛋炒得真香');
        click('再做一道');
        expect(host.textContent).toContain('最近上桌');
    });
});
