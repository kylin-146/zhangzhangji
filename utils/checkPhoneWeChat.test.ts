// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CheckPhoneWeChat from '../apps/CheckPhoneWeChat';

let root: Root;
let host: HTMLDivElement;
const now = Date.now();
const targetChar: any = { id: 'char-1', name: '枕书', avatar: '', phoneState: { records: [] } };
const records: any[] = [
    { id: 'r1', type: 'chat', title: '阿蟑', detail: '我: 今天外面正下着雨呢\n对方: 我上楼了', timestamp: now - 60_000 },
    { id: 'r2', type: 'chat', title: '相偎相碍一家人', detail: '我: 九块一天 你说的 别到时候手抖\n对方: 这就能难倒我？', timestamp: now - 3_600_000 },
];
const contacts: any[] = [
    { id: 'k1', name: '阿蟑', identity: '朋友', kind: 'npc', affinity: 10, status: 'friend', createdAt: now, lastInteraction: now },
];
const socialRecords: any[] = [
    { id: 's1', type: 'social', title: '今天的小红书', detail: '路边的桂花开了，风里都是甜的。', timestamp: now - 1_200_000 },
];
const props = () => ({
    targetChar, records, contacts, socialRecords, userName: '用户', refreshing: false, sendToChat: true,
    onBack: vi.fn(), onRefresh: vi.fn(), onOpenContact: vi.fn(), onChatLongPress: vi.fn(), onBindRecord: vi.fn(),
    onClearChats: vi.fn(), onOpenApiSettings: vi.fn(), onToggleSendToChat: vi.fn(),
    contactLabel: (contact: any) => contact.name,
    contactAvatar: () => undefined,
});
let viewProps: ReturnType<typeof props>;

beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    viewProps = props();
    await act(async () => root.render(React.createElement(CheckPhoneWeChat, viewProps as any)));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('白色微聊显示目标会话列表、底部四栏和黑字状态栏', () => {
    const rootNode = host.querySelector('[data-checkphone-wechat]')!;
    expect(rootNode).not.toBeNull();
    expect(rootNode.getAttribute('data-statusbar-tone')).toBe('dark');
    expect(host.textContent).toContain('微聊');
    expect(host.textContent).toContain('阿蟑');
    expect(host.textContent).toContain('相偎相碍一家人');
    expect(host.textContent).toContain('我上楼了');
    for (const label of ['消息', '通讯录', '朋友圈', '我']) {
        expect(host.querySelector(`button[aria-label="${label}"]`)).not.toBeNull();
    }
    expect(host.querySelector('input[aria-label="搜索聊天"]')).toBeNull();
});

it('会话搜索、打开聊天和绑定联系人正常', async () => {
    await act(async () => host.querySelector('button[aria-label="搜索聊天"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const input = host.querySelector('input[aria-label="搜索聊天"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
        setter.call(input, '相偎');
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.querySelector('button[aria-label="打开与相偎相碍一家人的聊天"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="打开与阿蟑的聊天"]')).toBeNull();

    await act(async () => host.querySelector('button[aria-label="打开与相偎相碍一家人的聊天"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-checkphone-wechat-detail]')).not.toBeNull();
    expect(host.textContent).toContain('这就能难倒我？');
    await act(async () => host.querySelector('button[aria-label="返回聊天列表"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[aria-label="微聊会话列表"]')).not.toBeNull();
    const clearSearch = host.querySelector('button[aria-label="清空搜索"]');
    if (clearSearch) await act(async () => clearSearch.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    await act(async () => host.querySelector('button[aria-label="打开与阿蟑的聊天"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('绑定到联系人'))!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(viewProps.onBindRecord).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }));
});

it('通讯录、朋友圈和我三个底部栏都能切换', async () => {
    await act(async () => host.querySelector('button[aria-label="通讯录"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('button[aria-label="查看联系人阿蟑"]')).not.toBeNull();
    await act(async () => host.querySelector('button[aria-label="查看联系人阿蟑"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-checkphone-wechat-contact]')).not.toBeNull();
    expect(host.textContent).toContain('机主的备注');
    expect(host.textContent).toContain('查看完整关系资料');
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('查看完整关系资料'))!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(viewProps.onOpenContact).toHaveBeenCalledWith(expect.objectContaining({ id: 'k1' }));
    await act(async () => host.querySelector('button[aria-label="返回通讯录"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await act(async () => host.querySelector('button[aria-label="朋友圈"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.textContent).toContain('路边的桂花开了，风里都是甜的。');
    await act(async () => host.querySelector('button[aria-label="我"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.textContent).toContain('微聊号：');
    expect(host.textContent).toContain('同步到私聊');
    expect(host.textContent).toContain('查手机 API 设置');
});
