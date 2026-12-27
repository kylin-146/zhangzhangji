// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ChatCharacterSettingsDialog from '../components/chat/ChatCharacterSettingsDialog';
import type { CharacterProfile } from '../types';

vi.mock('../apps/Character', () => ({
    default: ({ profileCharacterId }: { profileCharacterId: string }) =>
        React.createElement('textarea', { 'aria-label': '核心指令', 'data-character': profileCharacterId }),
}));

const character = { id: 'iris', name: '小梨', description: '', avatar: '🌿' } as CharacterProfile;
let root: Root;
let host: HTMLDivElement;
const noop = () => {};

// jsdom lacks the native dialog lifecycle.
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    if (!HTMLDialogElement.prototype.showModal) Object.assign(HTMLDialogElement.prototype, {
        showModal(this: HTMLDialogElement) { this.open = true; },
        close(this: HTMLDialogElement) { this.open = false; },
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

it('opens the moved character settings in a dedicated dialog and exposes calibration', async () => {
    const onClose = vi.fn();
    const onMemory = vi.fn();
    await act(async () => {
        root.render(React.createElement(ChatCharacterSettingsDialog, { character, onClose, onMemory }));
    });
    const dialog = host.querySelector<HTMLDialogElement>('[data-character-settings-dialog]')!;
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dialog.querySelector('h2')?.textContent).toBe('角色设置');
    expect(dialog.querySelector('textarea')?.dataset.character).toBe(character.id);
    act(() => dialog.querySelector<HTMLButtonElement>('.chat-character-settings-foot button')!.click());
    expect(onMemory).toHaveBeenCalledTimes(1);
    act(() => dialog.querySelector<HTMLButtonElement>('[aria-label="关闭角色设置"]')!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
});
