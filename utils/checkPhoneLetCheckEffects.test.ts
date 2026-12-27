// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CheckPhoneLetCheck from '../apps/CheckPhoneLetCheck';
import { DB } from './db';
import { ensurePublicFriendFeed, publishFriendPost, PUBLIC_FRIEND_FEED, readFriendFeed } from './friendFeed';

let root: Root;
let host: HTMLDivElement;
const wait = async (ms = 0) => { await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); }); };
const waitFor = async (predicate: () => boolean, timeout = 5000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        if (predicate()) return;
        await wait(50);
    }
    throw new Error('waitFor timeout');
};

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('让 TA 查我的评论动作会写入玩家的真实动态并显示已写入', async () => {
    const actor: any = { id: `c-let-write-${Date.now()}`, name: '陆砚辞', avatar: '' };
    const postId = `cp-let-post-${Date.now()}`;
    await ensurePublicFriendFeed();
    await publishFriendPost(PUBLIC_FRIEND_FEED, '用户', '晚上去江边走了走。', postId);
    const callLLM = vi.fn().mockResolvedValue(JSON.stringify([
        {
            ref: `social:${postId}`, action: '看到了你的动态', thought: '想让 TA 知道我在看。',
            effect: { type: 'comment', content: '江边冷不冷？' },
        },
    ]));
    await act(async () => root.render(React.createElement(CheckPhoneLetCheck, {
        targetChar: actor, characters: [actor], userProfile: { name: '用户', avatar: '' },
        callLLM, apiConfigured: true, onOpenApiSettings: vi.fn(), onBack: vi.fn(),
    } as any)));
    await waitFor(() => !!host.textContent?.includes('已写入你的手机'), 6000);
    const saved = (await readFriendFeed()).posts.find(post => post.id === postId);
    expect(saved?.comments.some(comment => comment.authorId === actor.id && comment.text === '江边冷不冷？')).toBe(true);
    expect(host.querySelector('[data-letcheck-effect="committed"]')).not.toBeNull();
});

it('点击阻止查手机后，后续还没执行的写入不会发生', async () => {
    const actor: any = { id: `c-let-stop-${Date.now()}`, name: '陆砚辞', avatar: '' };
    const firstId = `cp-stop-post1-${Date.now()}`;
    const secondId = `cp-stop-post2-${Date.now()}`;
    await ensurePublicFriendFeed();
    await publishFriendPost(PUBLIC_FRIEND_FEED, '用户', '第一条朋友圈', firstId);
    await publishFriendPost(PUBLIC_FRIEND_FEED, '用户', '第二条朋友圈', secondId);
    const callLLM = vi.fn().mockResolvedValue(JSON.stringify([
        { ref: `social:${firstId}`, action: '看到了第一条动态', thought: '', effect: { type: 'comment', content: '第一条评论' } },
        { ref: `social:${secondId}`, action: '看到了第二条动态', thought: '', effect: { type: 'comment', content: '这条不该被写进去' } },
    ]));
    await act(async () => root.render(React.createElement(CheckPhoneLetCheck, {
        targetChar: actor, characters: [actor], userProfile: { name: '用户', avatar: '' },
        callLLM, apiConfigured: true, onOpenApiSettings: vi.fn(), onBack: vi.fn(),
    } as any)));
    await waitFor(() => host.querySelectorAll('[data-letcheck-step="true"]').length === 1, 4000);
    await act(async () => (host.querySelector('button[aria-label="阻止查手机"]') as HTMLButtonElement).click());
    await wait(1500);
    expect(host.textContent).toContain('你阻止了 TA');
    const saved = (await readFriendFeed()).posts.find(post => post.id === secondId);
    expect(saved?.comments.some(comment => comment.text === '这条不该被写进去')).toBe(false);
});
