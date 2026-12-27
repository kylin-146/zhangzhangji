// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    activities: [] as any[], posts: [] as any[], char: null as any,
    engineRun: vi.fn(), testConnection: vi.fn(), toast: vi.fn(), close: vi.fn(),
}));
vi.mock('../context/OSContext', () => ({ useOS: () => ({
    closeApp: mocks.close, addToast: mocks.toast, characters: mocks.char ? [mocks.char] : [], activeCharacterId: 'c1',
    apiConfig: { baseUrl: 'http://api.test' }, realtimeConfig: { xhsMcpConfig: { enabled: true, serverUrl: 'http://mcp.test', loggedInUserId: 'u1' } },
    userProfile: { name: '用户' }, characterGroups: [],
}) }));
vi.mock('../utils/db', () => ({ DB: {
    getXhsActivities: vi.fn(async () => mocks.activities),
    getXhsOwnedPosts: vi.fn(async () => mocks.posts),
    getAllXhsOwnedPosts: vi.fn(async () => []),
    saveXhsOwnedPost: vi.fn(async () => undefined),
    clearXhsActivities: vi.fn(async () => undefined),
    deleteXhsActivity: vi.fn(async () => undefined),
} }));
vi.mock('../utils/xhsFreeRoam', () => ({ XhsFreeRoamEngine: { run: mocks.engineRun } }));
vi.mock('../utils/xhsMcpClient', () => ({
    XhsMcpClient: { testConnection: mocks.testConnection, setCookie: vi.fn(), getUserProfile: vi.fn() },
    extractNotesFromMcpData: vi.fn(() => []), normalizeNote: vi.fn((note: any) => note),
}));
vi.mock('../utils/xhsFreeRoamOwnership', () => ({ collectOwnedPostsFromActivities: vi.fn(() => []) }));
vi.mock('../utils/appShortcutLaunch', () => ({ useAppShortcut: vi.fn() }));
vi.mock('../utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('../components/os/TokenImg', () => ({ default: ({ value, className }: any) => React.createElement('img', { src: value, className, alt: '' }) }));
vi.mock('../components/os/BackButton', () => ({ default: ({ onClick }: any) => React.createElement('button', { type: 'button', 'aria-label': '返回', onClick }, '‹') }));
vi.mock('../components/os/ConfirmDialog', () => ({ default: () => null }));
vi.mock('../components/character/CharacterGroupFilter', () => ({
    CharacterGroupFilterBar: () => null, filterCharactersByGroup: (characters: any[]) => characters, GROUP_FILTER_ALL: 'all',
}));
vi.mock('../components/A10ActivitySettings', () => ({ default: () => React.createElement('div', { 'data-testid': 'a10-settings' }, '后台设置内容') }));
import XhsFreeRoamApp from '../apps/XhsFreeRoamApp';

let root: Root;
let host: HTMLDivElement;
const now = Date.now();
const buttonWithText = (text: string) => Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes(text))!;
const waitFor = async (predicate: () => boolean, timeout = 1500) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        if (predicate()) return;
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    }
    throw new Error('waitFor timeout');
};

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mocks.char = {
        id: 'c1', name: '枕书', avatar: 'avatar.png', description: '一个很安静的人。',
        socialProfile: { handle: 'zhenshu', bio: '记录日常和偶尔的胡思乱想。' },
    };
    mocks.activities = [
        { id: 'a1', characterId: 'c1', timestamp: now - 2 * 3600_000, actionType: 'comment', thinking: '这张拍得真好。', result: 'success', content: { commentText: '好好看', commentTarget: { noteId: 'p1', title: '窗台的猫' } } },
        { id: 'a2', characterId: 'c1', timestamp: now - 4 * 3600_000, actionType: 'save_topic', thinking: '先收藏起来。', result: 'success', content: { savedTopics: [{ title: '周末去哪儿', desc: '适合一个人走走的地方', noteId: 'topic-1' }] } },
    ];
    mocks.posts = [
        { id: 'c1:p1', characterId: 'c1', noteId: 'p1', title: '窗台的猫', body: '今天下午，猫在窗台上晒太阳。', tags: ['猫', '日常'], publishedAt: now - 86400_000, updatedAt: now, likes: 12, collects: 5, commentCount: 1 },
        { id: 'c1:p2', characterId: 'c1', noteId: 'p2', title: '夜里的一杯热茶', body: '睡不着的时候，给自己泡了杯茶。', tags: ['生活'], publishedAt: now - 2 * 86400_000, updatedAt: now, likes: 8, collects: 3, commentCount: 0 },
    ];
    mocks.testConnection.mockResolvedValue({ connected: true });
    mocks.engineRun.mockResolvedValue(undefined);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(React.createElement(XhsFreeRoamApp)));
    await waitFor(() => !!host.textContent?.includes('窗台的猫'));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('默认打开角色的小红书个人主页，展示资料、真实统计和笔记', async () => {
    expect(host.textContent).toContain('枕书');
    expect(host.textContent).toContain('小红书号：zhenshu');
    expect(host.textContent).toContain('记录日常和偶尔的胡思乱想。');
    expect(host.textContent).toContain('笔记');
    expect(host.textContent).toContain('收藏');
    expect(host.textContent).toContain('活动');
    expect(host.textContent).toContain('获赞与收藏');
    expect(host.textContent).toContain('被评论');
    expect(host.textContent).toContain('去自由活动');
    expect(host.textContent).toContain('窗台的猫');
    expect(host.textContent).not.toContain('关注');
    expect(host.textContent).not.toContain('粉丝');
    await waitFor(() => !!host.textContent?.includes('小红书已连接'));
});

it('笔记详情展示正文、标签、点赞收藏和真实评论', async () => {
    await act(async () => buttonWithText('窗台的猫').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.textContent).toContain('今天下午，猫在窗台上晒太阳。');
    expect(host.textContent).toContain('好好看');
    expect(host.textContent).toContain('评论');
    expect(host.querySelector('button[aria-label="关闭笔记详情"]')).not.toBeNull();
});

it('更多菜单可以进入后台，收藏和活动内容可以切换', async () => {
    await act(async () => host.querySelector('button[aria-label="更多"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.textContent).toContain('后台设置');
    expect(host.textContent).toContain('从真实账号认领旧帖');
    await act(async () => buttonWithText('后台设置').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.querySelector('[data-testid="a10-settings"]')).not.toBeNull();
    await act(async () => host.querySelector('button[aria-label="返回"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await act(async () => host.querySelector('button[aria-label="收藏"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.textContent).toContain('周末去哪儿');
    await act(async () => host.querySelector('button[aria-label="更多"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await act(async () => host.querySelector('button[aria-label="关闭更多菜单"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await act(async () => host.querySelector('button[aria-label="活动"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(host.textContent).toContain('这张拍得真好。');
});
