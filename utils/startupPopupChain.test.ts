// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../context/OSContext', () => ({ useOS: () => ({}) }));
const { markUpdateNotificationsSeen, shouldShowUpdateNotification } = await import('../components/UpdateNotificationEvent');
const { AMSG_RECENT_UPDATE_KEY, HELP_STICKERS_UPDATE_KEY } = await import('./novemberNotices');

const phoneShell = readFileSync(path.resolve(__dirname, '../components/PhoneShell.tsx'), 'utf8');

describe('启动弹窗链', () => {
    beforeEach(() => localStorage.clear());

    it('新设备确认使用说明后，所有版本公告记为已读，首次启动不再追加打赏报告', () => {
        markUpdateNotificationsSeen();
        expect(localStorage.getItem(HELP_STICKERS_UPDATE_KEY)).toBe('1');
        expect(localStorage.getItem(AMSG_RECENT_UPDATE_KEY)).toBe('1');
        expect(shouldShowUpdateNotification()).toBe(false);
        expect(localStorage.getItem('sullyos_update_20261201_receipts_seen')).toBeNull();
    });

    it('首启不再渲染授权弹窗，并在静默记录首次使用时把版本公告记为已读', () => {
        const boot = phoneShell.slice(phoneShell.indexOf('const DISCLAIMER_KEY'), phoneShell.indexOf('const startupNoticesBlocked'));
        expect(boot).not.toContain('DisclaimerPopup');
        expect(boot).toContain('markUpdateNotificationsSeen()');
        expect(boot).toContain("localStorage.setItem(DISCLAIMER_KEY, Date.now().toString())");
    });

    it('过期的活动弹窗不再挂在启动链上', () => {
        for (const gone of ['AnniversaryGiftPopup', 'QixiLaunchPopup', 'Like520Controller', 'showAuthorLetter']) {
            expect(phoneShell).not.toContain(gone);
        }
    });
});
