import { expect, it } from 'vitest';
import { addGroupRelayEntry, buildGroupCheckinNote, buildGroupFortuneNote, buildGroupPollNote, buildGroupRelayNote, closeGroupPoll, closeGroupRelay, createGroupPoll, createGroupRelay, drawGroupDailyFortune, getGroupDailyFortune, isGroupCheckedIn, setGroupCheckIn, toggleGroupPollVote } from './groupActivities';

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

it('群投票只能选择一项，重复点击撤销，换选项会转移票', () => {
    let polls = createGroupPoll(undefined, { id: 'poll-1', question: '周末去哪里？', options: ['公园', '咖啡店'], createdAt: 1 });
    expect(polls[0].options.map(option => option.text)).toEqual(['公园', '咖啡店']);
    polls = toggleGroupPollVote(polls, 'poll-1', 'option-1', 'char');
    expect(polls[0].options[0].voterIds).toEqual(['char']);
    polls = toggleGroupPollVote(polls, 'poll-1', 'option-2', 'char');
    expect(polls[0].options.map(option => option.voterIds)).toEqual([[], ['char']]);
    polls = toggleGroupPollVote(polls, 'poll-1', 'option-2', 'char');
    expect(polls[0].options[1].voterIds).toEqual([]);
});

it('群投票结束后不能再投票，提示词只带进行中的投票', () => {
    let polls = createGroupPoll(undefined, { id: 'poll-1', question: '周末去哪里？', options: ['公园', '咖啡店'], createdAt: 1 });
    polls = toggleGroupPollVote(polls, 'poll-1', 'option-1', 'user');
    const note = buildGroupPollNote(polls, [{ id: 'user', name: '我' }]);
    expect(note).toContain('当前群投票');
    expect(note).toContain('公园');
    expect(note).toContain('1 票');
    polls = closeGroupPoll(polls, 'poll-1', 2);
    expect(toggleGroupPollVote(polls, 'poll-1', 'option-2', 'char')[0].options[1].voterIds).toEqual([]);
    expect(buildGroupPollNote(polls, [{ id: 'user', name: '我' }])).toBe('');
});

it('没有问题的投票不会被创建', () => {
    expect(() => createGroupPoll(undefined, { id: 'poll-1', question: '', options: ['A', 'B'], createdAt: 1 })).toThrow('请填写');
    expect(() => createGroupPoll(undefined, { id: 'poll-1', question: 'Q', options: ['A'], createdAt: 1 })).toThrow('请填写');
});

it('群接龙按顺序追加条目，结束之后只保留记录', () => {
    let relays = createGroupRelay(undefined, { id: 'relay-1', title: ' 周末看电影 ', createdAt: 1 });
    expect(relays[0].title).toBe('周末看电影');
    relays = addGroupRelayEntry(relays, 'relay-1', { id: 'e1', actorId: 'user', text: '周六下午', at: 2 });
    relays = addGroupRelayEntry(relays, 'relay-1', { id: 'e2', actorId: 'char', text: '我带饮料', at: 3 });
    expect(relays[0].entries.map(entry => entry.text)).toEqual(['周六下午', '我带饮料']);
    const note = buildGroupRelayNote(relays, [{ id: 'user', name: '我' }, { id: 'char', name: '小林' }]);
    expect(note).toContain('当前群接龙');
    expect(note).toContain('小林：我带饮料');
    relays = closeGroupRelay(relays, 'relay-1', 4);
    expect(addGroupRelayEntry(relays, 'relay-1', { id: 'e3', actorId: 'user', text: '迟到', at: 5 })[0].entries).toHaveLength(2);
    expect(buildGroupRelayNote(relays, [{ id: 'user', name: '我' }])).toBe('');
});

it('空接龙标题和空内容不会被保存', () => {
    expect(() => createGroupRelay(undefined, { id: 'r', title: ' ', createdAt: 1 })).toThrow('请填写');
    const relays = createGroupRelay(undefined, { id: 'r', title: '接龙', createdAt: 1 });
    expect(() => addGroupRelayEntry(relays, 'r', { id: 'e', actorId: 'user', text: ' ', at: 2 })).toThrow('请填写');
});

it('群抽签和幸运字符每天每人只生成一次，结果可稳定读取', () => {
    const input = { groupId: 'group-a', date: '2026-12-21', actorId: 'user', at: 1 };
    const first = drawGroupDailyFortune(undefined, input);
    expect(first).toHaveLength(1);
    expect(getGroupDailyFortune(first, '2026-12-21', 'user')).toMatchObject({ lot: first[0].lot, luckyChar: first[0].luckyChar });
    const again = drawGroupDailyFortune(first, { ...input, at: 2 });
    expect(again).toHaveLength(1);
    expect(again[0].at).toBe(1);
    const another = drawGroupDailyFortune(again, { ...input, actorId: 'char', at: 3 });
    expect(another).toHaveLength(2);
    expect(another.filter(entry => entry.date === '2026-12-21')).toHaveLength(2);
});

it('群抽签提示包含当天结果，丢弃过期提示', () => {
    const entries = drawGroupDailyFortune(undefined, { groupId: 'group-a', date: '2026-12-21', actorId: 'char', at: 1 });
    const note = buildGroupFortuneNote(entries, [{ id: 'char', name: '小林' }], '2026-12-21');
    expect(note).toContain('今日群抽签');
    expect(note).toContain('小林');
    expect(buildGroupFortuneNote(entries, [{ id: 'char', name: '小林' }], '2026-12-22')).toBe('');
});

