import { describe, expect, it } from 'vitest';
import {
    buildProactiveMessageInstruction,
    countProactiveMessageStats,
    isProactiveSilentReply,
    PROACTIVE_MESSAGE_DEFAULTS,
    proactiveMessageDue,
    proactiveMessageGapMs,
    realPersonCheckGapMs,
    resolveProactiveMessageSettings,
} from './proactiveMessage';
import type { Message } from '../types';

const message = (patch: Partial<Message>): Pick<Message, 'role' | 'timestamp' | 'metadata'> => ({
    role: 'assistant', timestamp: 0, metadata: undefined, ...patch,
});

describe('proactive message settings', () => {
    it('resolves defaults and normalizes initiative / daily limit', () => {
        expect(resolveProactiveMessageSettings(undefined)).toEqual(PROACTIVE_MESSAGE_DEFAULTS);
        expect(resolveProactiveMessageSettings({
            level: 'high', realPersonMode: true, backoff: 'low', initiative: 33, limitEnabled: true, limitPerDay: 99,
        })).toEqual({ level: 'high', realPersonMode: true, backoff: 'low', initiative: 40, limitEnabled: true, limitPerDay: 20 });
        expect(resolveProactiveMessageSettings({ level: 'wat' as any, backoff: 'wat' as any, initiative: -999, limitPerDay: -2 }))
            .toMatchObject({ level: 'normal', backoff: 'normal', initiative: -40, limitPerDay: 1 });
    });

    it('shortens the wait for higher frequency, more initiative and an outgoing backoff', () => {
        const normal = proactiveMessageGapMs({ level: 'normal' });
        expect(proactiveMessageGapMs({ level: 'high' })).toBeLessThan(normal);
        expect(proactiveMessageGapMs({ level: 'low' })).toBeGreaterThan(normal);
        expect(proactiveMessageGapMs({ initiative: 40 })).toBeLessThan(normal);
        expect(proactiveMessageGapMs({ initiative: -40 })).toBeGreaterThan(normal);
        expect(proactiveMessageGapMs({ backoff: 'low' }, 2)).toBeGreaterThan(proactiveMessageGapMs({ backoff: 'high' }, 2));
        expect(proactiveMessageGapMs({ level: 'high', initiative: 40 })).toBeGreaterThanOrEqual(15 * 60_000);
    });

    it('counts consecutive proactive messages after the last user message and today only', () => {
        const now = new Date(2026, 11, 28, 12).getTime();
        const yesterday = now - 26 * 60 * 60_000;
        const messages = [
            message({ role: 'user', timestamp: now - 3 * 60 * 60_000 }),
            message({ timestamp: now - 2 * 60 * 60_000, metadata: { proactiveMessage: true } }),
            message({ timestamp: now - 60 * 60_000, metadata: { proactiveMessage: true } }),
            message({ timestamp: yesterday, metadata: { proactiveMessage: true } }),
            message({ timestamp: now - 30 * 60_000, metadata: { awayMessage: true } }),
        ];
        expect(countProactiveMessageStats(messages, now)).toEqual({ unanswered: 2, today: 2 });
        expect(countProactiveMessageStats([...messages.slice(0, 2), message({ role: 'user', timestamp: now - 10 * 60_000 })], now).unanswered).toBe(0);
    });

    it('gates fixed-frequency replies, daily limits and real-person checks', () => {
        const now = 10_000_000;
        expect(proactiveMessageDue({ settings: { level: 'normal' }, now, lastMessageAt: now - 2 * 60 * 60_000 }).due).toBe(true);
        expect(proactiveMessageDue({ settings: { level: 'normal' }, now, lastMessageAt: now - 60 * 60_000 }).due).toBe(false);
        expect(proactiveMessageDue({
            settings: { realPersonMode: true, level: 'low' }, now, lastMessageAt: now - 10 * 60_000, lastCheckAt: 0,
        }).due).toBe(true);
        expect(proactiveMessageDue({
            settings: { realPersonMode: true }, now, lastMessageAt: now - 10 * 60_000, lastCheckAt: now - 10 * 60_000,
        }).due).toBe(false);
        expect(proactiveMessageDue({ settings: { realPersonMode: true }, now, lastMessageAt: now - 60_000, lastCheckAt: 0 }).due).toBe(false);
        expect(proactiveMessageDue({
            settings: { limitEnabled: true, limitPerDay: 2 }, now, lastMessageAt: now - 5 * 60 * 60_000, todayCount: 2,
        }).due).toBe(false);
        expect(realPersonCheckGapMs({ initiative: 40 })).toBeLessThan(realPersonCheckGapMs({ initiative: -40 }));
    });

    it('recognizes [[SILENT]] and tells the model about real-person mode', () => {
        expect(isProactiveSilentReply('  [[SILENT]]\n')).toBe(true);
        expect(isProactiveSilentReply('[[SILENT]] 但是我还是想说')).toBe(false);
        const real = buildProactiveMessageInstruction({ userName: '小黎', settings: { realPersonMode: true }, now: 1 });
        expect(real).toContain('小黎');
        expect(real).toContain('[[SILENT]]');
        const fixed = buildProactiveMessageInstruction({ userName: '小黎', settings: {}, now: 1 });
        expect(fixed).not.toContain('[[SILENT]]');
    });
});
