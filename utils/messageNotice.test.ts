import { afterEach, describe, expect, it, vi } from 'vitest';
import { dismissMessageNotice, getMessageNotice, pushMessageNotice, resetMessageNoticeForTests, subscribeMessageNotice } from './messageNotice';

afterEach(() => {
    resetMessageNoticeForTests();
    vi.useRealTimers();
});

describe('角色消息单槽位通知', () => {
    it('同一角色连续消息只更新一个通知并累加数量', () => {
        const listener = vi.fn();
        const stop = subscribeMessageNotice(listener);
        pushMessageNotice({ charId: 'a', charName: 'A', preview: '第一条' });
        pushMessageNotice({ charId: 'a', charName: 'A', preview: '第二条' });
        expect(getMessageNotice()).toMatchObject({ charId: 'a', count: 2, preview: '第二条' });
        expect(listener).toHaveBeenCalledTimes(2);
        stop();
    });

    it('另一个角色发消息会替换上一个，而不是叠加', () => {
        pushMessageNotice({ charId: 'a', charName: 'A', preview: 'A' });
        pushMessageNotice({ charId: 'b', charName: 'B', preview: 'B' });
        expect(getMessageNotice()).toMatchObject({ charId: 'b', charName: 'B', count: 1 });
    });

    it('自动消失后清空，但不会误删同角色新通知', () => {
        vi.useFakeTimers();
        pushMessageNotice({ charId: 'a', charName: 'A', preview: '第一条' });
        vi.advanceTimersByTime(3000);
        pushMessageNotice({ charId: 'a', charName: 'A', preview: '第二条' });
        vi.advanceTimersByTime(3000);
        expect(getMessageNotice()?.preview).toBe('第二条');
        vi.advanceTimersByTime(1500);
        expect(getMessageNotice()).toBeNull();
        dismissMessageNotice();
    });
});
