import { expect, it } from 'vitest';
import { buildGroupCheckinNote, isGroupCheckedIn, setGroupCheckIn } from './groupActivities';

it('按群成员和日期去重，可以撤销并保留打卡时间', () => {
    const first = setGroupCheckIn(undefined, { date: '2026-12-21', actorId: 'user', at: 10, checked: true });
    const again = setGroupCheckIn(first, { date: '2026-12-21', actorId: 'user', at: 20, checked: true });
    expect(again).toEqual([{ date: '2026-12-21', actorId: 'user', at: 20 }]);
    expect(isGroupCheckedIn(again, '2026-12-21', 'user')).toBe(true);
    expect(isGroupCheckedIn(again, '2026-12-22', 'user')).toBe(false);
    expect(setGroupCheckIn(again, { date: '2026-12-21', actorId: 'user', at: 30, checked: false })).toEqual([]);
});

it('清理超过 30 天的旧记录并忽略损坏记录', () => {
    const old = [{ date: '2026-10-01', actorId: 'user', at: 1 }, { date: 'bad', actorId: 'user', at: 2 }];
    const next = setGroupCheckIn(old, { date: '2026-12-21', actorId: 'char', at: 3, checked: true });
    expect(next).toEqual([{ date: '2026-12-21', actorId: 'char', at: 3 }]);
});

it('生成当日群打卡提示，无记录时不插入提示', () => {
    const entries = setGroupCheckIn(undefined, { date: '2026-12-21', actorId: 'char', at: 3, checked: true });
    const note = buildGroupCheckinNote(entries, [{ id: 'user', name: '我' }, { id: 'char', name: '小林' }], '2026-12-21');
    expect(note).toContain('我未打卡');
    expect(note).toContain('小林已打卡');
    expect(buildGroupCheckinNote([], [{ id: 'user', name: '我' }], '2026-12-21')).toBe('');
});
