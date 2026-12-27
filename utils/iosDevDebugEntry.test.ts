// @vitest-environment jsdom
/** 设置里的「关于」已移除；iOS 包既不认连点手势，也不再有旧的调试工具入口。 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./iosPackage', () => ({ IS_IOS_PACKAGE: true, packageHas: () => false }));
// 版本信息下面那几块诊断要 OSProvider，跟这里无关
vi.mock('../components/SystemErrorDiagnosticDetails', () => ({ default: () => null }));
vi.mock('../components/DatabaseDiagnosticDetails', () => ({ default: () => null }));
vi.mock('../components/StartupDiagnosticDetails', () => ({ default: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mount = async (component: React.FC) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(component)); });
    return { host, unmount: () => act(() => root.unmount()) };
};

describe('iOS 安装包的调试面板入口', () => {
    it('iOS 包连点版本号不解锁，设置也不再挂载关于/调试工具入口，并保留底部落款', async () => {
        const { isDevDebugAvailable } = await import('./devDebug');
        const { default: VersionInfo } = await import('../components/settings/VersionInfo');
        expect(isDevDebugAvailable()).toBe(false);

        const version = await mount(VersionInfo);
        const versionButton = version.host.querySelector('button')!;
        await act(async () => { for (let i = 0; i < 6; i++) versionButton.click(); });
        expect(isDevDebugAvailable()).toBe(false);
        await version.unmount();
        const source = readFileSync('apps/Settings.tsx', 'utf8');
        expect(source).not.toContain('LegalAboutLinks');
        expect(source).not.toContain('DevDebugAboutRow');
        expect(source).not.toContain('title="关于"');
        expect(source).toContain('蟑蟑机-原作糯米机');
    }, 15000);
});
