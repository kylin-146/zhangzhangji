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

    it('确认使用说明时会调用版本公告已读标记，不再为月度信保留弹窗', () => {
        const accept = phoneShell.slice(phoneShell.indexOf('const handleAcceptDisclaimer'), phoneShell.indexOf('const [importRecoveryMarker'));
        expect(accept).toContain('markUpdateNotificationsSeen()');
        expect(accept).not.toContain('updateNoticeAsked.current = true');
    });

    it('过期的活动弹窗不再挂在启动链上', () => {
        for (const gone of ['AnniversaryGiftPopup', 'QixiLaunchPopup', 'Like520Controller', 'showAuthorLetter']) {
            expect(phoneShell).not.toContain(gone);
        }
    });
});
