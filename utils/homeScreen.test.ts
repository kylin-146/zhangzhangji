// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../context/OSContext', () => ({ useOS: () => ({ theme: { skin: 'default' } }) }));
vi.mock('../apps/DesktopHome', () => ({ default: () => React.createElement('div', { 'data-testid': 'freeform-home' }, '自由首屏') }));
vi.mock('../apps/Launcher', () => ({ default: () => React.createElement('div', { 'data-testid': 'classic-home' }, '经典桌面') }));

import HomeScreen from '../apps/HomeScreen';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

it('首屏默认进入自由首屏', async () => {
    await act(async () => root.render(React.createElement(HomeScreen)));
    expect(host.querySelector('[data-testid="freeform-home"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="classic-home"]')).toBeNull();
});

it('选择过经典桌面后首屏入口恢复经典桌面', async () => {
    localStorage.setItem('os_home_mode_v1', 'classic');
    await act(async () => root.render(React.createElement(HomeScreen)));
    expect(host.querySelector('[data-testid="classic-home"]')).not.toBeNull();
});
