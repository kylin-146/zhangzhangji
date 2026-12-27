// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ChatHeaderShell from '../components/chat/ChatHeaderShell';

let container: HTMLDivElement, root: Root;
type Props = React.ComponentProps<typeof ChatHeaderShell>;
const render = (patch: Partial<Props>) => act(() => root.render(React.createElement(ChatHeaderShell, {
    activeCharacter: { id: 'qa', name: '测试角色', avatar: '' },
    selectionMode: false, selectedCount: 0, onCancelSelection() {},
    isTyping: false, isSummarizing: false, lastTokenUsage: null,
    onClose() {}, onTriggerAI() {}, onShowCharsPanel() {}, ...patch,
})));
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div'); document.body.append(container);
    root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

const styles: NonNullable<Props['headerStyle']>[] = ['default', 'minimal', 'gradient', 'wechat', 'telegram', 'discord', 'pixel'];
const aligns: NonNullable<Props['headerAlign']>[] = ['left', 'center'];
const statuses: NonNullable<Props['statusStyle']>[] = ['subtle', 'pill', 'dot'];
describe('chat header online appearance', () => {
    it.each(styles.flatMap(headerStyle => aligns.flatMap(headerAlign => statuses.map(statusStyle => ({ headerStyle, headerAlign, statusStyle })))))
   ('$headerStyle / $headerAlign respects $statusStyle', options => {
        render({ ...options, headerDensity: 'compact' });
        const status = container.querySelector('.sully-chat-status')!;
        expect(status).not.toBeNull();
        expect(status.textContent).toBe('在线');
        expect(status.querySelector('.bg-emerald-400') !== null).toBe(options.statusStyle === 'dot');
        expect(status.querySelector('.rounded-full.font-semibold') !== null).toBe(options.statusStyle === 'pill');
    });
    it.each(aligns)('keeps group status text and custom CSS hook with %s alignment', headerAlign => {
        render({ headerAlign, headerStyle: 'telegram', statusStyle: 'dot', statusText: '3 成员' });
        expect(container.querySelector('.sully-chat-status')?.textContent).toBe('3 成员');
        expect(container.textContent).not.toContain('在线');
    });
    it('token 数带单位显示成「1200 tok」', () => {
        render({ headerAlign: 'left', lastTokenUsage: 1200 });
        expect(container.querySelector('.sully-chat-token')?.textContent).toBe('1200 tok');
    });
});

describe('private chat character settings entry', () => {
    it.each(aligns)('puts the settings gear last in the top-right action group (%s alignment)', headerAlign => {
        let opened = 0;
        render({ headerAlign, onOpenCharacterSettings: () => { opened++; } });
        const gear = container.querySelector<HTMLButtonElement>('[data-chat-character-settings]')!;
        expect(gear).not.toBeNull();
        expect(gear.getAttribute('aria-label')).toBe('角色设置');
        expect(gear.title).toBe('角色设置');
        expect(gear.parentElement?.lastElementChild).toBe(gear);
        expect(gear.parentElement?.classList.contains(headerAlign === 'center' ? 'sully-chat-right-actions' : 'sully-chat-header-row')).toBe(true);
        act(() => gear.click());
        expect(opened).toBe(1);
    });

    it('does not add the private gear to group chats or previews without a callback', () => {
        render({ extraAction: { label: '记忆规则', icon: React.createElement('span', null, '?'), onClick() {} } });
        expect(container.querySelector('[data-chat-character-settings]')).toBeNull();
    });
});
