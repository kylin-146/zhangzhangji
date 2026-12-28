// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
    clearSystemNotifications, formatSystemNotificationTime, getSystemNotifications,
    markSystemNotificationsRead, pushSystemNotification, removeSystemNotification,
    resetSystemNotificationsForTests, subscribeSystemNotifications, SYSTEM_NOTIFICATION_STORAGE_KEY,
} from './systemNotificationCenter';

describe('手机通知中心时间线', () => {
    beforeEach(() => { resetSystemNotificationsForTests(); });

    it('同一角色的连续新消息合并成一条，并保留最新一条的正文和数量', () => {
        pushSystemNotification({ kind: 'message', appId: 'chat', charId: 'c1', title: '阿蟑', body: '第一条' });
        const merged = pushSystemNotification({ kind: 'message', appId: 'chat', charId: 'c1', title: '阿蟑', body: '第二条' });
        expect(merged?.body).toBe('第二条');
        expect(merged?.count).toBe(2);
        expect(getSystemNotifications()).toHaveLength(1);
        // 另一个角色不并入阿蟑，仍是一条独立通知。
        pushSystemNotification({ kind: 'message', appId: 'chat', charId: 'c2', title: '小满', body: '你好', dedupeKey: 'char:c2' });
        expect(getSystemNotifications().map(item => item.title)).toEqual(['小满', '阿蟑']);
    });

    it('系统提醒也按 dedupeKey 合并，并写入本地存储', () => {
        pushSystemNotification({ kind: 'system', appId: 'journal', appName: '交换日记', title: '交换日记', body: '新日记已保存', dedupeKey: 'toast:journal:saved' });
        pushSystemNotification({ kind: 'system', appId: 'journal', appName: '交换日记', title: '交换日记', body: '新日记已保存', dedupeKey: 'toast:journal:saved' });
        const items = getSystemNotifications();
        expect(items[0].count).toBe(2);
        const persisted = JSON.parse(localStorage.getItem(SYSTEM_NOTIFICATION_STORAGE_KEY) || '[]');
        expect(persisted[0]).toMatchObject({ title: '交换日记', count: 2, read: false });
    });

    it('支持订阅、标为已读、单条移除和清空', () => {
        let calls = 0;
        const unsubscribe = subscribeSystemNotifications(() => { calls++; });
        const first = pushSystemNotification({ kind: 'system', title: '甲', body: '一' })!;
        const second = pushSystemNotification({ kind: 'system', title: '乙', body: '二' })!;
        expect(calls).toBeGreaterThanOrEqual(2);
        markSystemNotificationsRead();
        expect(getSystemNotifications().every(item => item.read)).toBe(true);
        removeSystemNotification(first.id);
        expect(getSystemNotifications().map(item => item.id)).toEqual([second.id]);
        clearSystemNotifications();
        expect(getSystemNotifications()).toEqual([]);
        unsubscribe(); calls = 0;
        pushSystemNotification({ kind: 'system', title: '丙', body: '三' });
        expect(calls).toBe(0);
    });

    it('通知时间按刚刚 / N分钟前 / HH:mm / 日期显示', () => {
        const now = new Date(2026, 11, 28, 14, 52, 0).getTime();
        expect(formatSystemNotificationTime(now - 15_000, now)).toBe('刚刚');
        expect(formatSystemNotificationTime(now - 7 * 60_000, now)).toBe('7分钟前');
        expect(formatSystemNotificationTime(new Date(2026, 11, 28, 10, 36, 0).getTime(), now)).toBe('10:36');
        expect(formatSystemNotificationTime(new Date(2026, 11, 27, 22, 0, 0).getTime(), now)).toBe('昨天');
        expect(formatSystemNotificationTime(new Date(2026, 11, 1, 9, 0, 0).getTime(), now)).toBe('12月1日');
    });
});
