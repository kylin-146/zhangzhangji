// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AppID } from '../types';
import FloatingWeChatHost from '../components/wechat/FloatingWeChatHost';
import {
    closeFloatingWeChat,
    expandFloatingWeChat,
    minimizeFloatingWeChat,
    openFloatingWeChat,
    resetFloatingWeChatForTests,
    restoreFloatingWeChat,
} from './floatingWeChatWindow';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const { osState, mounts } = vi.hoisted(() => ({
    osState: {
        isLocked: false,
        activeApp: 'launcher' as string,
    },
    mounts: { count: 0 },
}));

vi.mock('../context/OSContext', () => ({ useOS: () => osState }));
vi.mock('../apps/WeChatApp', async () => {
    const React = await import('react');
    return {
        default: (props: { floating?: boolean }) => {
            const [mountId] = React.useState(() => ++mounts.count);
            const [value, setValue] = React.useState('');
            return React.createElement(
                'div',
                {
                    'data-testid': 'fake-wechat-app',
                    'data-floating': String(!!props.floating),
                    'data-mount': mountId,
                },
                React.createElement('button', {
                    type: 'button',
                    'data-testid': 'fake-wechat-change',
                    onClick: () => setValue('已切换页签'),
                }, '切换'),
                React.createElement('span', { 'data-testid': 'fake-wechat-state' }, value),
            );
        },
    };
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    resetFloatingWeChatForTests();
    mounts.count = 0;
    osState.isLocked = false;
    osState.activeApp = AppID.Launcher;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    resetFloatingWeChatForTests();
});

async function renderHost() {
    await act(async () => {
        root.render(React.createElement(FloatingWeChatHost));
    });
}

async function openSession() {
    await act(async () => { openFloatingWeChat(); });
    await vi.waitFor(() => expect(container.querySelector('[data-testid="fake-wechat-app"]')).not.toBeNull());
}

const mode = () => container.querySelector('[data-floating-wechat-mode]')?.getAttribute('data-floating-wechat-mode');
const app = () => container.querySelector('[data-testid="fake-wechat-app"]') as HTMLElement | null;

describe('整机微信悬浮窗宿主', () => {
    it('悬浮的是完整微信界面，收起/恢复不卸载内部页面', async () => {
        await renderHost();
        await openSession();
        expect(mode()).toBe('windowed');
        expect(app()?.getAttribute('data-floating')).toBe('true');
        expect(container.querySelectorAll('[data-floating-wechat-resize]')).toHaveLength(8);

        const mountId = app()?.getAttribute('data-mount');
        act(() => container.querySelector<HTMLButtonElement>('[data-testid="fake-wechat-change"]')!.click());
        expect(container.querySelector('[data-testid="fake-wechat-state"]')?.textContent).toBe('已切换页签');

        await act(async () => { minimizeFloatingWeChat(); });
        expect(mode()).toBe('minimized');
        expect(container.querySelector('[data-floating-wechat-layer]')?.hasAttribute('hidden')).toBe(true);
        expect(container.querySelector('.floating-wechat-bubble')).not.toBeNull();
        expect(app()?.getAttribute('data-mount')).toBe(mountId);
        expect(container.querySelector('[data-testid="fake-wechat-state"]')?.textContent).toBe('已切换页签');

        await act(async () => { restoreFloatingWeChat(); });
        expect(mode()).toBe('windowed');
        expect(container.querySelector('[data-floating-wechat-layer]')?.hasAttribute('hidden')).toBe(false);
        expect(container.querySelector('.floating-wechat-bubble')).toBeNull();
        expect(container.querySelectorAll('[data-floating-wechat-resize]')).toHaveLength(8);
        expect(app()?.getAttribute('data-mount')).toBe(mountId);

        await act(async () => { expandFloatingWeChat(); });
        expect(mode()).toBe('fullscreen');
        expect(container.querySelector('.floating-wechat-window')?.classList.contains('is-fullscreen')).toBe(true);
        expect(container.querySelectorAll('[data-floating-wechat-resize]')).toHaveLength(0);

        await act(async () => { closeFloatingWeChat(); });
        expect(container.querySelector('[data-floating-wechat-layer]')).toBeNull();
        expect(container.querySelector('[data-testid="fake-wechat-app"]')).toBeNull();
    });

    it('窗口形态下把微信放进等比例缩放画布，全屏时不再缩放', async () => {
        await renderHost();
        await openSession();
        const canvas = container.querySelector<HTMLElement>('.floating-wechat-canvas')!;
        expect(canvas).not.toBeNull();
        expect(canvas.contains(app())).toBe(true);
        expect(canvas.style.transform).toContain('scale(');
        expect(canvas.style.transformOrigin).toBe('top left');

        await act(async () => { expandFloatingWeChat(); });
        expect(mode()).toBe('fullscreen');
        expect(container.querySelector<HTMLElement>('.floating-wechat-canvas')?.style.transform).toBe('');
    });

    it('关闭时应用如果是全屏微信，不把悬浮窗盖在全屏微信上', async () => {
        await renderHost();
        osState.activeApp = AppID.WeChat;
        await act(async () => { openFloatingWeChat(); });
        await vi.waitFor(() => expect(container.querySelector('[data-testid="fake-wechat-app"]')).not.toBeNull());
        expect(container.querySelector('[data-floating-wechat-layer]')?.hasAttribute('hidden')).toBe(true);
    });
});
