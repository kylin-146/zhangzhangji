import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGAL_CONSENT_KEY, legalDocFromSearch } from './legalConsent';
import { isSharedSpaceKey } from './userSpaces';
import { privateLocalExcluded } from './userSpaceBackup';

describe('首次启动许可界面已移除', () => {
    it('启动入口不再挂载许可确认页，也没有需要确认的前置状态', () => {
        const entry = readFileSync('appEntry.tsx', 'utf8');
        expect(entry).not.toContain('LegalConsentGate');
        expect(entry).not.toContain('needsLegalConsent');
        expect(entry).not.toContain('legalConsentNeeded');
    });

    it('历史确认记录键仍按设备状态排除在备份和用户空间继承之外', () => {
        expect(LEGAL_CONSENT_KEY).toBe('sullyos_notice_legal_consent_v1');
        expect(isSharedSpaceKey(LEGAL_CONSENT_KEY)).toBe(true);
        expect(privateLocalExcluded(LEGAL_CONSENT_KEY)).toBe(true);
    });
});

describe('协议网址直达仍保留', () => {
    it('只认 privacy 和 terms', () => {
        expect(legalDocFromSearch('?legal=privacy')).toBe('privacy');
        expect(legalDocFromSearch('?x=1&legal=terms')).toBe('terms');
        expect(legalDocFromSearch('?legal=other')).toBeNull();
        expect(legalDocFromSearch('')).toBeNull();
    });
});
