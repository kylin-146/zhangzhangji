import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    DEFAULT_ROLE_ACTIVITY_SETTINGS,
    isRoleActivityQuietNow,
    loadRoleActivitySettings,
    minutesToTimeInput,
    normalizeRoleActivitySettings,
    roleActivityDateKey,
    ROLE_ACTIVITY_SETTINGS_KEY,
    saveRoleActivitySettings,
    timeInputToMinutes,
} from './roleActivitySettings';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('role activity settings', () => {
    it('normalizes defaults, clamps values and dedupes excluded ids', () => {
        expect(normalizeRoleActivitySettings(null)).toEqual(DEFAULT_ROLE_ACTIVITY_SETTINGS);
        const value = normalizeRoleActivitySettings({
            enabled: false, checkIntervalMinutes: 9999, awayThresholdMinutes: 1,
            quietStartMinutes: -5, quietEndMinutes: 9999, randomPickPerDay: 99,
            randomPickExcludedIds: ['a', 'a', 'b', 3],
        });
        expect(value).toMatchObject({
            enabled: false, checkIntervalMinutes: 720, awayThresholdMinutes: 10,
            quietStartMinutes: 0, quietEndMinutes: 1439, randomPickPerDay: 10,
            randomPickExcludedIds: ['a', 'b'],
        });
        expect(normalizeRoleActivitySettings({ enabled: undefined })).toMatchObject({ enabled: true });
    });

    it('persists and falls back for broken storage', () => {
        saveRoleActivitySettings({ ...DEFAULT_ROLE_ACTIVITY_SETTINGS, enabled: false, randomPickPerDay: 4 });
        expect(loadRoleActivitySettings()).toMatchObject({ enabled: false, randomPickPerDay: 4 });
        localStorage.setItem(ROLE_ACTIVITY_SETTINGS_KEY, '{bad');
        expect(loadRoleActivitySettings()).toEqual(DEFAULT_ROLE_ACTIVITY_SETTINGS);
    });

    it('handles quiet hours across midnight in local time', () => {
        const at = (hour: number, minute = 0) => new Date(2026, 11, 28, hour, minute).getTime();
        const quiet = { ...DEFAULT_ROLE_ACTIVITY_SETTINGS, quietHoursEnabled: true, quietStartMinutes: 23 * 60, quietEndMinutes: 7 * 60 };
        expect(isRoleActivityQuietNow(quiet, at(23))).toBe(true);
        expect(isRoleActivityQuietNow(quiet, at(3))).toBe(true);
        expect(isRoleActivityQuietNow(quiet, at(7))).toBe(false);
        expect(isRoleActivityQuietNow({ ...quiet, quietStartMinutes: 9 * 60, quietEndMinutes: 17 * 60 }, at(10))).toBe(true);
        expect(isRoleActivityQuietNow({ ...quiet, quietHoursEnabled: false }, at(3))).toBe(false);
    });

    it('converts minutes to the time input format and builds a local date key', () => {
        expect(minutesToTimeInput(1380)).toBe('23:00');
        expect(minutesToTimeInput(420)).toBe('07:00');
        expect(timeInputToMinutes('09:05', 0)).toBe(545);
        expect(timeInputToMinutes('bad', 42)).toBe(42);
        expect(roleActivityDateKey(new Date(2026, 0, 5, 12).getTime())).toBe('2026-01-05');
    });
});
