// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const dbMocks = vi.hoisted(() => ({
    recent: vi.fn(), social: vi.fn(), diaries: vi.fn(), tasks: vi.fn(), gallery: vi.fn(),
}));
vi.mock('../utils/db', () => ({
    DB: {
        getRecentMessagesByCharId: dbMocks.recent,
        getSocialPosts: dbMocks.social,
        getDiariesByCharId: dbMocks.diaries,
        getAllTasks: dbMocks.tasks,
        getGalleryImages: dbMocks.gallery,
    },
}));
import CheckPhoneLetCheck from '../apps/CheckPhoneLetCheck';

let root: Root;
let host: HTMLDivElement;
const now = Date.now();
const targetChar: any = { id: 'c2', name: '陆砚辞', avatar: '' };
const characters: any[] = [
    { id: 'c1', name: '枕书', avatar: '' },
    targetChar,
];
const userProfile: any = { name: '用户', avatar: '', bio: '一个会把手机递出去的普通人' };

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
    dbMocks.recent.mockImplementation(async (charId: string) => charId === 'c1' ? [
        { id: 1, charId: 'c1', role: 'user', type: 'text', content: '今晚吃什么', timestamp: now - 2000 },
        { id: 2, charId: 'c1', role: 'assistant', type: 'text', content: '你决定', timestamp: now - 1000 },
    ] : []);
    dbMocks.social.mockResolvedValue([]);
    dbMocks.diaries.mockResolvedValue([]);
    dbMocks.tasks.mockResolvedValue([]);
    dbMocks.gallery.mockResolvedValue([]);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('没有配置查手机 API 时，会先查看真实数据，再提示去配置', async () => {
    const callLLM = vi.fn().mockResolvedValue('[]');
    await act(async () => root.render(React.createElement(CheckPhoneLetCheck, {
        targetChar, characters, userProfile, callLLM, apiConfigured: false, onOpenApiSettings: vi.fn(), onBack: vi.fn(),
    } as any)));
    await waitFor(() => !!host.textContent?.includes('去配置查手机 API'));
    expect(host.textContent).toContain('TA 还没拿到这双能翻手机的“眼睛”');
    expect(callLLM).not.toHaveBeenCalled();
    expect(dbMocks.recent).toHaveBeenCalled();
});

it('API 可用时 TA 会自己挑内容逐项翻看，并显示 TA 的内心反应', async () => {
    const callLLM = vi.fn().mockResolvedValue(JSON.stringify([
        { ref: 'chat:c1', action: '翻到了你和枕书的微聊', thought: '原来你今晚和她约了饭。' },
        { ref: 'profile', action: '看了看你的个人主页', thought: '你这句简介，写给谁看的？' },
    ]));
    await act(async () => root.render(React.createElement(CheckPhoneLetCheck, {
        targetChar, characters, userProfile, callLLM, apiConfigured: true, onOpenApiSettings: vi.fn(), onBack: vi.fn(),
    } as any)));
    await waitFor(() => host.querySelectorAll('[data-letcheck-step="true"]').length === 2, 4500);
    expect(callLLM).toHaveBeenCalledTimes(1);
    expect(String(callLLM.mock.calls[0][0])).toContain('chat:c1');
    expect(host.textContent).toContain('今晚吃什么');
    expect(host.textContent).toContain('原来你今晚和她约了饭。');
    expect(host.textContent).toContain('你这句简介，写给谁看的？');
    await waitFor(() => !!host.textContent?.includes('TA 把手机放下了'), 5500);
    expect(host.textContent).toContain('拿回手机');
});
