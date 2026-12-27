// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Modal from '../components/os/Modal';
import JournalAppearanceButton from '../components/journal/JournalAppearanceEditor';
import { handleLocalBack } from './localBackHandlers';

vi.mock('../context/OSContext', () => ({
    useOS: () => ({
        theme: {},
        updateTheme: vi.fn(async () => undefined),
        addToast: vi.fn(),
        openApp: vi.fn(),
    }),
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

it('closes a regular modal before the host app handles back', async () => {
    const onClose = vi.fn();
    await act(async () => root.render(
        React.createElement(Modal, {
            isOpen: true,
            title: '设置',
            onClose,
            children: React.createElement('p', null, '内容'),
        }),
    ));
    expect(handleLocalBack()).toBe(true);
    expect(onClose).toHaveBeenCalledOnce();
});

it('closes the journal appearance panel on back without leaving the diary page', async () => {
    await act(async () => root.render(
        React.createElement(JournalAppearanceButton, {
            onStartPreview: vi.fn(),
            onCancelPreview: vi.fn(),
        }),
    ));
    const open = host.querySelector<HTMLButtonElement>('button[aria-label="打开交换日记样式设置"]');
    expect(open).toBeTruthy();
    await act(async () => { open!.click(); });
    expect(document.getElementById('sully-journal-appearance-editor')).toBeTruthy();
    await act(async () => { expect(handleLocalBack()).toBe(true); });
    expect(document.getElementById('sully-journal-appearance-editor')).toBeNull();
});
