import { expect, it } from 'vitest';
import { buildGroupCheckinNote, buildGroupPollNote, closeGroupPoll, createGroupPoll, isGroupCheckedIn, setGroupCheckIn, toggleGroupPollVote } from './groupActivities';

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
