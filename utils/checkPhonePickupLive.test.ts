// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CheckPhonePickupLive from '../apps/CheckPhonePickupLive';
import { DB } from './db';

let root: Root;
let host: HTMLDivElement;
const now = Date.now();
const targetChar: any = { id: 'c1', name: '枕书', avatar: '' };
const records: any[] = [
    { id: 'r1', type: 'chat', title: '阿蟑', detail: '我: 今天也早点回家\n对方: 等我忙完这阵', timestamp: now - 5000 },
    { id: 'r2', type: 'social', title: '今天的小红书', detail: '路边的桂花开了，风里都是甜的。', timestamp: now - 300000 },
];
const baseProps = {
    targetChar, records, socialRecords: [records[1]], contacts: [{ id: 'k1', name: '阿蟑', createdAt: now }],
    lastInner: '其实我早就想回去了。', userName: '用户', apiConfigured: false,
};
const wait = async (ms = 0) => { await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); }); };
const waitFor = async (predicate: () => boolean, timeout = 3500) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        if (predicate()) return;
        await wait(40);
    }
    throw new Error('waitFor timeout');
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('捡手机在未接 AI 时会用手机里的真实记录兜底，并保留偷看层开关', async () => {
    const callLLM = vi.fn();
    await act(async () => root.render(React.createElement(CheckPhonePickupLive, { ...baseProps, callLLM } as any)));
    await waitFor(() => !!host.textContent?.includes('等我忙完这阵'), 1000);
    expect(host.querySelector('[data-checkphone-pickup-live]')).not.toBeNull();
    expect(host.textContent).toContain('TA 正在用手机');
    expect(host.textContent).toContain('TA 不知道你在看');
    expect(host.textContent).toContain('只能看到 TA 手机里留下的最近动态');
    expect(host.textContent).toContain('其实我早就想回去了。');
    expect(callLLM).not.toHaveBeenCalled();

    await act(async () => host.querySelector('button[aria-label="收起"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('button[aria-label="偷看 TA 用手机"]')).not.toBeNull();
    await act(async () => host.querySelector('button[aria-label="偷看 TA 用手机"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.textContent).toContain('TA 正在用手机');
});

it('配置 API 后，捡手机显示 AI 写的当下动态和心里话', async () => {
    const callLLM = vi.fn().mockResolvedValue(JSON.stringify([
        { kind: 'chat', app: '微聊', title: '给阿蟑发消息', content: '我晚一点回去，别等我。', thought: '其实我早就想回去了。' },
        { kind: 'social', app: '朋友圈', title: '发了一条动态', content: '今晚的月亮像没写完的句号。', thought: '不想让任何人看见。' },
    ]));
    await act(async () => root.render(React.createElement(CheckPhonePickupLive, { ...baseProps, apiConfigured: true, callLLM } as any)));
    await waitFor(() => host.querySelectorAll('[data-pickup-event]').length === 2, 3500);
    expect(callLLM).toHaveBeenCalledTimes(1);
    expect(callLLM.mock.calls[0][3]).toBe('捡手机');
    expect(host.textContent).toContain('给阿蟑发消息');
    expect(host.textContent).toContain('今晚的月亮像没写完的句号。');
    expect(host.textContent).toContain('不想让任何人看见。');
    await waitFor(() => !!host.textContent?.includes('TA 还没发现你'), 2000);
});

it('捡手机 write:true 的发帖会真的同步到小红书和手机记录', async () => {
    const char: any = { id: `c-pickup-write-${Date.now()}`, name: '陆砚辞', avatar: '', phoneState: { records: [] } };
    await DB.saveCharacter(char);
    const callLLM = vi.fn().mockResolvedValue(JSON.stringify([
        { kind: 'social', app: '小红书', title: '傍晚的江边', content: '江边的风很轻。', thought: '想发出去。', write: true },
    ]));
    await act(async () => root.render(React.createElement(CheckPhonePickupLive, {
        ...baseProps, targetChar: char, records: [], socialRecords: [], contacts: [], apiConfigured: true, callLLM,
    } as any)));
    await waitFor(() => !!host.textContent?.includes('已同步'), 3500);
    const posts = await DB.getXhsOwnedPosts(char.id);
    expect(posts.some(post => post.title === '傍晚的江边' && post.body.includes('风很轻'))).toBe(true);
    const saved = await DB.getCharacter(char.id);
    expect(saved?.phoneState?.records.some(record => record.source === 'pickup' && record.sourceApp === 'xhs')).toBe(true);
});
