// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ toast: vi.fn(), characters: [] as any[] }));
vi.mock('../context/OSContext', () => ({ useOS: () => ({
    characters: mocks.characters, activeCharacterId: 'c', characterGroups: [], apiConfig: {}, apiPresets: [],
    userProfile: { name: '用户' }, closeApp: vi.fn(), updateCharacter: vi.fn(), addToast: mocks.toast,
}) }));
vi.mock('./appShortcutLaunch', () => ({ useAppShortcut: (_app: unknown, _handler: unknown) => undefined }));
vi.mock('../apps/PersonaSim', () => ({ default: () => null, generatePersonaScript: vi.fn() }));
vi.mock('./personaSimStore', () => ({ usePersonaSim: () => ({ status: 'idle' }), usePersonaSimDeepLink: () => null, personaSimStore: {} }));
vi.mock('./emotionApply', () => ({ getLastInnerState: () => '' }));
vi.mock('./analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('./db', async importOriginal => {
    const actual = await importOriginal<typeof import('./db')>();
    return { ...actual, DB: {
        ...actual.DB,
        syncPhoneEvidenceToChat: vi.fn(),
        getRecentMessagesByCharId: vi.fn().mockResolvedValue([]),
        getSocialPosts: vi.fn().mockResolvedValue([]),
        getDiariesByCharId: vi.fn().mockResolvedValue([]),
        getAllTasks: vi.fn().mockResolvedValue([]),
        getGalleryImages: vi.fn().mockResolvedValue([]),
    } };
});
import CheckPhone from '../apps/CheckPhone';
import { handleLocalBack } from './localBackHandlers';

let root: Root;
let host: HTMLDivElement;
const buttonWithText = (text: string) => Array.from(host.querySelectorAll('button')).find(node => node.textContent?.includes(text))!;

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mocks.characters = [
        { id: 'c1', name: '枕书', avatar: '', phoneState: { records: [], customApps: [] } },
        { id: 'c2', name: '陆砚辞', avatar: '', phoneState: { records: [], customApps: [] } },
    ];
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(React.createElement(CheckPhone)));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('入口页是参考图的三个模式，并保留搜索和 API 设置', () => {
    expect(host.querySelector('[data-checkphone-mode="check"]')).not.toBeNull();
    expect(host.textContent).toContain('要看谁的手机？');
    expect(host.textContent).toContain('桌上放着2部手机，拿起一部看看。');
    expect(host.textContent).toContain('查TA的手机');
    expect(host.textContent).toContain('让TA查我');
    expect(host.textContent).toContain('捡手机');
    expect(host.querySelector('input[aria-label="搜索角色"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="信号寻回 API 设置"]')).not.toBeNull();
    expect(host.querySelectorAll('button[aria-label^="查看"][aria-label$="的手机"]')).toHaveLength(2);
});

it('切到「让TA查我」会换成对应的标题和说明', async () => {
    await act(async () => buttonWithText('让TA查我').click());
    expect(host.textContent).toContain('把手机交给谁？');
    expect(host.textContent).toContain('TA 会自己挑想看的；看的时候你只能在旁边干着急。');
});

it('选机后先到锁屏，轻点解锁进入参考样式桌面', async () => {
    await act(async () => host.querySelector('button[aria-label="查看枕书的手机"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-target-phone-lock]')).not.toBeNull();
    expect(host.textContent).toContain('上滑或轻点解锁');
    expect(host.textContent).toContain('枕书 的手机');

    await act(async () => host.querySelector('[data-target-phone-lock]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-target-phone-home]')).not.toBeNull();
    expect(host.textContent).toContain('放下手机');
    expect(host.textContent).toContain('更新整部手机');
    expect(host.textContent).toContain('12月 · 枕书的一天');
    expect(host.textContent).toContain('日记');
    expect(host.textContent).toContain('相册');
    expect(host.textContent).toContain('小红书');
    expect(host.textContent).toContain('备忘录');
    expect(host.querySelector('button[aria-label="音乐"]')).not.toBeNull();
});

it('返回逐级收起子应用、机主桌面和角色选择，不会一下退出查手机', async () => {
    await act(async () => host.querySelector('button[aria-label="查看枕书的手机"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await act(async () => host.querySelector('[data-target-phone-lock]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-target-phone-home]')).not.toBeNull();

    await act(async () => host.querySelector('button[aria-label="消息"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-checkphone-wechat]')).not.toBeNull();

    let handled = false;
    await act(async () => { handled = handleLocalBack(); });
    expect(handled).toBe(true);
    expect(host.querySelector('[data-target-phone-home]')).not.toBeNull();

    await act(async () => { handled = handleLocalBack(); });
    expect(handled).toBe(true);
    expect(host.querySelector('[data-checkphone-mode="check"]')).not.toBeNull();
    expect(handleLocalBack()).toBe(false);
});

it('让TA查我进入 TA 翻我手机的界面，捡手机解锁后出现偷看层', async () => {
    await act(async () => buttonWithText('让TA查我').click());
    await act(async () => host.querySelector('button[aria-label="查看枕书的手机"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-checkphone-letcheck]')).not.toBeNull();
    expect(host.textContent).toContain('TA 正在翻你的手机');

    await act(async () => host.querySelector('button[aria-label="拿回手机"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-checkphone-mode="letCheck"]')).not.toBeNull();

    await act(async () => buttonWithText('捡手机').click());
    await act(async () => host.querySelector('button[aria-label="查看枕书的手机"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-target-phone-lock]')).not.toBeNull();
    await act(async () => host.querySelector('[data-target-phone-lock]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-target-phone-home]')).not.toBeNull();
    expect(host.querySelector('[data-checkphone-pickup-live]')).not.toBeNull();
    expect(host.textContent).toContain('TA 正在用手机');
});
