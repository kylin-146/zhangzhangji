// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLocalTestMouseGestures } from '../hooks/useLocalTestMouseGestures';
import { isHorizontalTestSwipe, isMouseGestureTestLink } from './testMouseGestures';

describe('本地测试链接的鼠标手势判定', () => {
    it.each([
        ['http:', 'localhost', false, true],
        ['http:', '127.0.0.1', false, true],
        ['http:', '[::1]', false, true],
        ['http:', 'demo.localhost', false, true],
        ['http:', 'fork.example.com', false, false],
        ['https:', 'friedsully.com', false, false],
        ['https:', 'fork.example.com', true, true],
        ['capacitor:', 'localhost', true, false],
        ['file:', '', true, false],
    ] as const)('protocol=%s host=%s dev=%s -> %s', (protocol, hostname, dev, expected) => {
        expect(isMouseGestureTestLink({ protocol, hostname } as Pick<Location, 'hostname' | 'protocol'>, dev)).toBe(expected);
    });

    it('只接管以横向为主且超过起步距离的拖动', () => {
        expect(isHorizontalTestSwipe(-80, 4)).toBe(true);
        expect(isHorizontalTestSwipe(80, -8)).toBe(true);
        expect(isHorizontalTestSwipe(8, 0)).toBe(false);
        expect(isHorizontalTestSwipe(30, 40)).toBe(false);
        expect(isHorizontalTestSwipe(20, 18)).toBe(false);
    });
});

describe('测试链接的鼠标按键映射', () => {
    let root: Root;
    let host: HTMLDivElement;
    let onBack: ReturnType<typeof vi.fn>;
    const Harness = () => { useLocalTestMouseGestures(onBack); return null; };

    beforeEach(async () => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        onBack = vi.fn();
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
        await act(async () => root.render(React.createElement(Harness)));
    });
    afterEach(async () => {
        await act(async () => root.unmount());
        host.remove();
        vi.restoreAllMocks();
    });

    it('右键走返回并拦掉浏览器右键菜单', async () => {
        const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
        await act(async () => { document.body.dispatchEvent(menu); });
        expect(menu.defaultPrevented).toBe(true);
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('左键仍保持原生的点击确认，不会被当返回或吞掉', async () => {
        const click = vi.fn();
        document.body.addEventListener('click', click);
        await act(async () => {
            document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1 }));
            document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
            document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
        });
        expect(onBack).not.toHaveBeenCalled();
        expect(click).toHaveBeenCalledTimes(1);
        document.body.removeEventListener('click', click);
    });
});
