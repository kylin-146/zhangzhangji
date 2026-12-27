// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import FloatingChatHost from '../components/chat/FloatingChatHost';
import {
    closeFloatingChat,
    expandFloatingChat,
    minimizeFloatingChat,
    openFloatingChat,
    resetFloatingChatForTests,
    restoreFloatingChat,
} from './floatingChatWindow';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const { osState, mounts } = vi.hoisted(() => ({
    osState: {
        characters: [
            { id: 'char-a', name: '小A' },
            { id: 'char-b', name: '小B' },
        ],
        isLocked: false,
    },
    mounts: { count: 0 },
}));

vi.mock('../context/OSContext', () => ({ useOS: () => osState }));
vi.mock('../apps/Chat', async () => {
    const React = await import('react');
    return {
        default: (props: { homePhone?: { characterId: string }; floatingChat?: { characterId: string }; chatWindowActive?: boolean }) => {
            const [messages, setMessages] = React.useState<string[]>([]);
            const [mountId] = React.useState(() => ++mounts.count);
            return React.createElement(
                'div',
                {
                    'data-testid': 'fake-chat',
                    'data-char': (props.floatingChat ?? props.homePhone)?.characterId,
                    'data-chat-surface': props.homePhone ? 'compact-home' : props.floatingChat ? 'floating-full' : 'normal',
                    'data-mount': mountId,
                    'data-active': String(props.chatWindowActive),
                },
                React.createElement(
                    'button',
                    {
                        type: 'button',
                        'data-testid': 'fake-chat-add',
                        onClick: () => setMessages((prev) => [...prev, '消息' + (prev.length + 1)]),
                    },
                    '新增消息'
                ),
                React.createElement('span', { 'data-testid': 'fake-messages' }, messages.join('|'))
            );
        },
    };
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    resetFloatingChatForTests();
    mounts.count = 0;
    osState.isLocked = false;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    resetFloatingChatForTests();
});

async function renderHost() {
    await act(async () => {
        root.render(React.createElement(FloatingChatHost));
    });
}

async function openSession(characterId: string) {
    await act(async () => {
        openFloatingChat(characterId);
    });
    await vi.waitFor(() => expect(container.querySelector('[data-testid="fake-chat"]')).not.toBeNull());
}

const mode = () => container.querySelector('[data-floating-chat-mode]')?.getAttribute('data-floating-chat-mode');
const messages = () => container.querySelector('[data-testid="fake-messages"]')?.textContent;

describe('悬浮聊天窗口宿主', () => {
    it('缩小、重新打开、全屏、退出全屏都保持同一个 Chat 挂载和已加载消息', async () => {
        await renderHost();
        await openSession('char-a');
        const chat = () => container.querySelector('[data-testid="fake-chat"]')!;
        const mountId = chat().getAttribute('data-mount');
        expect(chat().getAttribute('data-char')).toBe('char-a');
        expect(chat().getAttribute('data-chat-surface')).toBe('floating-full');
        expect(chat().getAttribute('data-active')).toBe('true');
        expect(container.querySelectorAll('.floating-chat-drag-bar')).toHaveLength(2);

        act(() => container.querySelector<HTMLButtonElement>('[data-testid="fake-chat-add"]')!.click());
        act(() => container.querySelector<HTMLButtonElement>('[data-testid="fake-chat-add"]')!.click());
        expect(messages()).toBe('消息1|消息2');

        await act(async () => minimizeFloatingChat());
        expect(mode()).toBe('minimized');
        expect(container.querySelector('[data-floating-chat-session]')!.hasAttribute('hidden')).toBe(true);
        expect(container.querySelector('.floating-chat-bubble')).not.toBeNull();
        expect(chat().getAttribute('data-mount')).toBe(mountId);
        expect(chat().getAttribute('data-active')).toBe('false');
        expect(messages()).toBe('消息1|消息2');

        await act(async () => restoreFloatingChat());
        expect(mode()).toBe('windowed');
        expect(container.querySelector('[data-floating-chat-session]')!.hasAttribute('hidden')).toBe(false);
        expect(container.querySelector('.floating-chat-bubble')).toBeNull();
        expect(container.querySelectorAll('.floating-chat-drag-bar')).toHaveLength(2);
        expect(chat().getAttribute('data-mount')).toBe(mountId);
        expect(chat().getAttribute('data-active')).toBe('true');
        expect(messages()).toBe('消息1|消息2');

        await act(async () => expandFloatingChat());
        expect(mode()).toBe('fullscreen');
        expect(container.querySelector('.floating-chat-window')!.classList.contains('is-fullscreen')).toBe(true);
        expect(container.querySelectorAll('.floating-chat-drag-bar')).toHaveLength(0);
        expect(chat().getAttribute('data-mount')).toBe(mountId);
        expect(messages()).toBe('消息1|消息2');

        act(() => container.querySelector<HTMLButtonElement>('button[aria-label="退出全屏"]')!.click());
        expect(mode()).toBe('windowed');
        expect(container.querySelectorAll('.floating-chat-drag-bar')).toHaveLength(2);
        expect(chat().getAttribute('data-mount')).toBe(mountId);
        expect(messages()).toBe('消息1|消息2');
    });

    it('点击气泡重新打开，点击标题栏按钮收起、全屏和关闭', async () => {
        await renderHost();
        await openSession('char-a');
        const mountId = container.querySelector('[data-testid="fake-chat"]')!.getAttribute('data-mount');

        act(() => container.querySelector<HTMLButtonElement>('button[aria-label="收起为气泡"]')!.click());
        expect(container.querySelector('.floating-chat-bubble')).not.toBeNull();
        expect(container.querySelector('[data-testid="fake-chat"]')!.getAttribute('data-mount')).toBe(mountId);

        act(() => container.querySelector<HTMLButtonElement>('.floating-chat-bubble')!.click());
        expect(container.querySelector('.floating-chat-bubble')).toBeNull();
        act(() => container.querySelector<HTMLButtonElement>('button[aria-label="全屏聊天"]')!.click());
        expect(mode()).toBe('fullscreen');

        act(() => container.querySelector<HTMLButtonElement>('button[aria-label="关闭悬浮聊天"]')!.click());
        expect(container.querySelector('[data-testid="fake-chat"]')).toBeNull();
        expect(container.querySelector('[data-floating-chat-session]')).toBeNull();
    });

    it('换一个角色才替换会话；锁定手机时窗口隐藏但 Chat 仍保持挂载', async () => {
        await renderHost();
        await openSession('char-a');
        const firstMount = container.querySelector('[data-testid="fake-chat"]')!.getAttribute('data-mount');

        await act(async () => {
            osState.isLocked = true;
            root.render(React.createElement(FloatingChatHost));
        });
        expect(container.querySelector('[data-floating-chat-session]')!.hasAttribute('hidden')).toBe(true);
        expect(container.querySelector('.floating-chat-bubble')).toBeNull();
        expect(container.querySelector('[data-testid="fake-chat"]')!.getAttribute('data-mount')).toBe(firstMount);

        await act(async () => {
            osState.isLocked = false;
            root.render(React.createElement(FloatingChatHost));
        });
        expect(container.querySelector('[data-floating-chat-session]')!.hasAttribute('hidden')).toBe(false);
        expect(container.querySelector('[data-testid="fake-chat"]')!.getAttribute('data-mount')).toBe(firstMount);

        await act(async () => openFloatingChat('char-b'));
        await vi.waitFor(() =>
            expect(container.querySelector('[data-testid="fake-chat"]')?.getAttribute('data-char')).toBe('char-b')
        );
        await act(async () => closeFloatingChat());
    });
});
