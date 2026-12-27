import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

describe('启动时的版本来源提醒已移除', () => {
    it('PhoneShell 不再等待或渲染来源提醒，也不因此拦截返回和原生初始化', () => {
        const shell = read('../components/PhoneShell.tsx');
        expect(shell).not.toContain('DeploymentNotice');
        expect(shell).not.toContain('useDeploymentNotice');
        expect(shell).not.toContain('deploymentNotice');
        expect(shell).not.toContain('正在确认版本来源');
        expect(shell).toContain('const startupNoticesBlocked = showAnalyticsNotice;');
        expect(shell).not.toContain('DisclaimerPopup');
    });

    it('提醒组件、样式、确认记录和来源提醒说明已删除，来源识别仍保留给使用统计', () => {
        for (const relative of [
            '../components/os/DeploymentNotice.tsx',
            '../components/os/deployment-notice.css',
            '../hooks/useDeploymentNotice.ts',
            '../utils/deploymentNotice.ts',
            '../docs/deployment-notice.md',
        ]) {
            expect(existsSync(path.resolve(__dirname, relative))).toBe(false);
        }
        expect(existsSync(path.resolve(__dirname, './deploymentSource.ts'))).toBe(true);
        expect(read('./analytics.ts')).toContain('getDeploymentSource()');
    });
});
