// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CardPoolModelSettingsSection from '../components/settings/CardPoolModelSettingsSection';

const api = vi.hoisted(() => ({
    empty: () => ({ image: { endpoint: '', apiKey: '', model: '' }, video: { endpoint: '', apiKey: '', model: '' } }),
    read: vi.fn(),
    save: vi.fn(),
    test: vi.fn(),
}));
vi.mock('./characterCardPool', () => ({
    emptyCardPoolModelSettings: api.empty,
    readCardPoolModelSettings: api.read,
    saveCardPoolModelSettings: api.save,
    testCardPoolModelConnection: api.test,
}));

const saved = {
    image: { endpoint: 'https://image.test/v1', apiKey: 'image-key', model: 'image-model' },
    video: { endpoint: 'https://video.test/v1', apiKey: 'video-key', model: 'video-model' },
};
let host: HTMLDivElement;
let root: Root;
const button = (name: string) => [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === name)!;
const input = (label: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
async function edit(target: HTMLInputElement, value: string) {
    await act(async () => {
        target.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(target, value);
        target.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    api.read.mockResolvedValue(saved);
    api.save.mockResolvedValue(undefined);
    api.test.mockResolvedValue({ modelIds: ['image-model', 'extra-model'] });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root.render(React.createElement(CardPoolModelSettingsSection)); await Promise.resolve(); });
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.clearAllMocks();
});

describe('角色卡池模型设置（系统设置）', () => {
    it('打开时读取已保存的地址、密钥和模型，不用每次重填', () => {
        expect(input('卡面模型地址').value).toBe('https://image.test/v1');
        expect(input('卡面模型密钥').value).toBe('image-key');
        expect(input('视频模型 ID').value).toBe('video-model');
    });
    it('保存会把修改后的卡面/视频配置原样写入持久化资产', async () => {
        await edit(input('卡面模型地址'), 'https://changed.test/v1');
        await act(async () => { button('保存模型设置').click(); await Promise.resolve(); });
        expect(api.save).toHaveBeenCalledWith({
            image: { endpoint: 'https://changed.test/v1', apiKey: 'image-key', model: 'image-model' },
            video: saved.video,
        });
        expect(host.textContent).toContain('模型设置已保存');
    });
    it('测试连接使用当前填写内容，走模型列表接口而不是生成接口', async () => {
        await edit(input('卡面模型 ID'), 'new-model');
        await act(async () => {
            (host.querySelector('button[aria-label="测试卡面模型连接"]') as HTMLButtonElement).click();
            await Promise.resolve();
        });
        expect(api.test).toHaveBeenCalledWith({ endpoint: 'https://image.test/v1', apiKey: 'image-key', model: 'new-model' });
        expect(host.textContent).toContain('卡面模型地址和密钥可用');
    });
});

describe('模型设置入口归属', () => {
    it('放在系统设置的角色卡池模型区块，卡池主界面不再有配置入口', () => {
        const settings = readFileSync('apps/Settings.tsx', 'utf8');
        const cardPool = readFileSync('apps/CharacterCardPoolApp.tsx', 'utf8');
        expect(settings).toContain('CardPoolModelSettingsSection');
        expect(settings).toContain('title="角色卡池模型"');
        expect(cardPool).not.toContain('Gear');
        expect(cardPool).not.toContain('settingsOpen');
        expect(cardPool).not.toContain('测试连接');
        expect(cardPool).not.toContain('保存模型设置');
        expect(cardPool).toContain('设置 → 角色卡池模型');
    });
});
