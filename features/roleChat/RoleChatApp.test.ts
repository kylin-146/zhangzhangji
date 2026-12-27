// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import RoleChatApp from '../../apps/RoleChatApp';
import { OSPreviewProvider } from '../../context/OSContext';
import { DB } from '../../utils/db';

const characters = [
    { id: 'a', name: '小青', description: '', systemPrompt: '你是小青。', avatar: '', memories: [] },
    { id: 'b', name: '小雨', description: '', systemPrompt: '你是小雨。', avatar: '', memories: [] },
] as any[];
const contextValue = {
    characters,
    userProfile: { name: '旁观者' },
    apiConfig: { baseUrl: 'https://role-chat-test.invalid', apiKey: 'fake-key', model: 'fake-model' },
    closeApp: vi.fn(),
} as any;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
const originalScrollIntoView = Element.prototype.scrollIntoView;

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(async () => {
    Element.prototype.scrollIntoView = vi.fn();
    await DB.deleteDB();
    vi.spyOn(DB, 'getCharacter').mockImplementation(async id =>
        characters.find(character => character.id === id));
});

afterEach(async () => {
    if (root) await act(async () => { root!.unmount(); });
    root = undefined;
    container?.remove();
    container = undefined;
    Element.prototype.scrollIntoView = originalScrollIntoView;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function changeValue(element: HTMLSelectElement | HTMLTextAreaElement, value: string) {
    const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLTextAreaElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')!.set!;
    act(() => {
        setter.call(element, value);
        element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    });
}

function click(element: Element) {
    act(() => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
}

async function waitFor(check: () => boolean, timeout = 5000) {
    const deadline = Date.now() + timeout;
    while (!check()) {
        if (Date.now() > deadline) throw new Error('等待界面状态超时');
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    }
}

async function render(props: Record<string, unknown> = {}) {
    const host = document.createElement('div');
    document.body.append(host);
    container = host;
    root = createRoot(host);
    await act(async () => {
        root!.render(React.createElement(OSPreviewProvider as any, { value: contextValue },
            React.createElement(RoleChatApp, props)));
    });
    return host;
}

function button(host: HTMLElement, text: string) {
    return [...host.querySelectorAll('button')].find(item => item.textContent?.includes(text));
}

describe('A11 角色私聊界面', () => {
    it('点一次只生成一轮，大纲可编辑/留空，自动续聊可多轮，暂停后不再请求，重启恢复同一记录', async () => {
        const requests: any[] = [];
        let firstCount = 0;
        let secondCount = 0;
        const fetchMock = vi.fn(async (_input: any, init?: RequestInit) => {
            const body = JSON.parse(String(init?.body));
            requests.push(body);
            const system = body.messages
                .filter((message: any) => message.role === 'system')
                .map((message: any) => message.content)
                .join('\n');
            const isSecond = system.includes('正在用手机私聊你');
            const count = isSecond ? ++secondCount : ++firstCount;
            const content = isSecond
                ? `好，第${count}轮回应。\n[[Δ:0]]`
                : `走吧，第${count}轮主动。\n[[Δ:0]]`;
            return new Response(JSON.stringify({ choices: [{ message: { content } }] }),
                { status: 200, headers: { 'content-type': 'application/json' } });
        });
        vi.stubGlobal('fetch', fetchMock);

        let host = await render();
        const selects = host.querySelectorAll('select');
        changeValue(selects[0], 'a');
        changeValue(selects[1], 'b');
        click(button(host, '打开私聊')!);
        await waitFor(() => !!host.querySelector('[role="switch"]'));
        expect(host.querySelector('[data-role-chat-banner="true"]')?.textContent).toContain('你只是旁观者');
        expect(host.querySelector('[data-role-chat]')?.textContent).toContain('角色私聊');
        await waitFor(() => {
            const continueButton = button(host, 'AI 继续');
            return !!continueButton && !continueButton.disabled;
        });

        click(host.querySelector('[aria-label="聊天方向"]')!);
        await waitFor(() => !!host.querySelector('textarea'));
        let textarea = host.querySelector('textarea')!;
        changeValue(textarea, '讨论周末徒步');
        await waitFor(() => textarea.value === '讨论周末徒步');

        // 默认只点一次「AI 继续」：只请求模型两次（甲、乙各一次），不发送玩家消息。
        click(button(host, 'AI 继续')!);
        await waitFor(() => requests.length === 2 && host.querySelectorAll('article').length === 2);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        for (const body of requests) {
            const system = body.messages.filter((message: any) => message.role === 'system')
                .map((message: any) => message.content).join('\n');
            expect(system).toContain('"讨论周末徒步"');
            expect(body.messages.filter((message: any) => message.role !== 'system')
                .every((message: any) => !String(message.content).includes('讨论周末徒步'))).toBe(true);
            expect(body.messages.filter((message: any) => message.role !== 'system')
                .every((message: any) => !String(message.content).includes('旁观者'))).toBe(true);
        }
        const instruction = '请按上述要求继续。';
        const historyOf = (body: any) => body.messages
            .filter((message: any) => message.role !== 'system' && message.content !== instruction)
            .map((message: any) => String(message.content));
        expect(historyOf(requests[0])).toEqual([]);
        expect(historyOf(requests[1])).toEqual(['走吧，第1轮主动。']);
        expect(host.textContent).toContain('走吧，第1轮主动。');
        expect(host.textContent).toContain('好，第1轮回应。');
        const articleText = [...host.querySelectorAll('article')].map(item => item.textContent).join('');
        expect(articleText).not.toContain('讨论周末徒步');

        // 清空大纲不影响下一轮，也不会把旧的提示带给模型。
        textarea = host.querySelector('textarea')!;
        changeValue(textarea, '');
        click(button(host, 'AI 继续')!);
        await waitFor(() => requests.length === 4 && host.querySelectorAll('article').length === 4);
        expect(JSON.stringify(requests.slice(2))).not.toContain('玩家提供的聊天方向');
        expect(host.textContent).toContain('走吧，第2轮主动。');

        // 换一份新大纲并开启自动续聊：无需再点「AI 继续」也会连续生成下一轮。
        changeValue(host.querySelector('textarea')!, '下一轮去海边');
        click(host.querySelector('[role="switch"]')!);
        await waitFor(() => host.querySelectorAll('article').length >= 8, 8000);
        expect(requests.length).toBeGreaterThanOrEqual(8);
        expect(JSON.stringify(requests[4])).toContain('下一轮去海边');

        // 关闭自动续聊后，不再发起下一轮（即便等待超过一个续聊间隔）。
        click(host.querySelector('[role="switch"]')!);
        await waitFor(() => host.querySelector('[role="switch"]')?.getAttribute('aria-checked') === 'false');
        const pausedAt = fetchMock.mock.calls.length;
        const articlesAtPause = host.querySelectorAll('article').length;
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 3300)); });
        expect(fetchMock).toHaveBeenCalledTimes(pausedAt);
        expect(host.querySelectorAll('article')).toHaveLength(articlesAtPause);

        // 模拟退出后重新打开，并用相反的顺序选择同一对角色：记录一致，内存状态重新开始。
        const savedText = [...host.querySelectorAll('article')].map(item => item.textContent);
        const savedCount = host.querySelectorAll('article').length;
        await act(async () => { root!.unmount(); });
        root = undefined;
        host.remove();
        container = undefined;

        host = await render();
        const restartedSelects = host.querySelectorAll('select');
        changeValue(restartedSelects[0], 'b');
        changeValue(restartedSelects[1], 'a');
        click(button(host, '打开私聊')!);
        await waitFor(() => host.querySelectorAll('article').length === savedCount);
        expect([...host.querySelectorAll('article')].map(item => item.textContent)).toEqual(savedText);
        expect(host.querySelector('h1')?.textContent).toBe('小雨与小青');
        expect(fetchMock).toHaveBeenCalledTimes(pausedAt);
        expect(host.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
        click(host.querySelector('[aria-label="聊天方向"]')!);
        await waitFor(() => !!host.querySelector('textarea'));
        expect(host.querySelector('textarea')!.value).toBe('');
    }, 30000);

    it('从微信加号发起时自动生成第一轮，返回交给微信外壳', async () => {
        const fetchMock = vi.fn(async (_input: any, init?: RequestInit) => {
            const body = JSON.parse(String(init?.body));
            const system = body.messages
                .filter((message: any) => message.role === 'system')
                .map((message: any) => message.content)
                .join('\n');
            const isSecond = system.includes('正在用手机私聊你');
            return new Response(JSON.stringify({ choices: [{ message: {
                content: isSecond ? '好，第一轮回应。\n[[Δ:0]]' : '走吧，第一轮主动。\n[[Δ:0]]',
            } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
        });
        vi.stubGlobal('fetch', fetchMock);
        const onBack = vi.fn();
        const host = await render({ autoStartNew: true, onBack });
        const selects = host.querySelectorAll('select');
        changeValue(selects[0], 'a');
        changeValue(selects[1], 'b');
        click(button(host, '打开私聊')!);
        await waitFor(() => host.querySelectorAll('article').length >= 2, 8000);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(host.querySelector('[data-role-chat-banner="true"]')?.textContent).toContain('你只是旁观者');
        await act(async () => {
            host.querySelector<HTMLButtonElement>('button[data-back-button="true"]')?.click();
        });
        expect(onBack).toHaveBeenCalled();
    }, 20000);

    it('新生成的角色私聊消息逐条出现，不会一轮全部弹出', async () => {
        const fetchMock = vi.fn(async (_input: any, init?: RequestInit) => {
            const body = JSON.parse(String(init?.body));
            const system = body.messages
                .filter((message: any) => message.role === 'system')
                .map((message: any) => message.content)
                .join('\n');
            const isSecond = system.includes('正在用手机私聊你');
            return new Response(JSON.stringify({ choices: [{ message: {
                content: isSecond ? '好，第二条逐条显示。\n[[Δ:0]]' : '第一条先出现在屏幕上。\n[[Δ:0]]',
            } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
        });
        vi.stubGlobal('fetch', fetchMock);
        const host = await render();
        const selects = host.querySelectorAll('select');
        changeValue(selects[0], 'a');
        changeValue(selects[1], 'b');
        click(button(host, '打开私聊')!);
        await waitFor(() => {
            const next = button(host, 'AI 继续');
            return !!next && !next.disabled;
        });
        click(button(host, 'AI 继续')!);
        await waitFor(() => host.querySelectorAll('article').length === 1, 8000);
        expect(host.querySelectorAll('article')).toHaveLength(1);
        expect(host.querySelector('[data-role-chat]')?.getAttribute('data-role-chat-revealing')).toBe('true');
        await waitFor(() => host.querySelectorAll('article').length === 2, 8000);
        expect(host.querySelectorAll('article')).toHaveLength(2);
        expect(host.querySelector('[data-role-chat]')?.getAttribute('data-role-chat-revealing')).toBe('false');
    }, 15000);
});
