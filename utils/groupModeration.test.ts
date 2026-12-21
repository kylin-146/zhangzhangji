import { expect, it } from 'vitest';
import type { GroupProfile } from '../types';
import {
    applyGroupModerationCommand, buildGroupModerationNote, groupOwnerId, isGroupAdmin, isGroupMemberMuted,
    removeGroupMember, setGroupAdmin, setGroupMemberMute, setGroupMemberTitle, transferGroupOwner,
} from './groupModeration';
import { groupSenderName } from './groupChat/npc';

const group = (overrides: Partial<GroupProfile> = {}): GroupProfile => ({
    id: 'g', name: '测试群', members: ['a', 'b', 'c'], createdAt: 1, ...overrides,
});

it('旧群默认由用户担任群主，群主转让后管理员身份会从新群主身上移除', () => {
    const source = group({ adminIds: ['b'] });
    expect(groupOwnerId(source)).toBe('user');
    expect(isGroupAdmin(source, 'user')).toBe(true);
    const changes = transferGroupOwner(source, 'a');
    expect(changes).toMatchObject({ ownerId: 'a', adminIds: ['b'] });
    expect(isGroupAdmin({ ...source, ...changes }, 'a')).toBe(true);
    expect(isGroupAdmin({ ...source, ...changes }, 'user')).toBe(false);
});

it('可以设置、取消管理员和成员头衔，群主不能设为管理员', () => {
    const source = group();
    expect(setGroupAdmin(source, 'a', true)).toMatchObject({ adminIds: ['a'] });
    expect(setGroupAdmin({ ...source, adminIds: ['a'] }, 'a', false)).toMatchObject({ adminIds: [] });
    expect(() => setGroupAdmin(source, 'user', true)).toThrow('群主不需要');
    expect(setGroupMemberTitle(source, 'a', '  气氛组  ')).toMatchObject({ memberTitles: { a: '气氛组' } });
    expect(setGroupMemberTitle({ ...source, memberTitles: { a: '气氛组' } }, 'a', ' ')).toMatchObject({ memberTitles: {} });
});

it('禁言有截止时间，到期自动失效，群主不能被禁言', () => {
    const source = group({ ownerId: 'a' });
    const changes = setGroupMemberMute(source, 'b', 5000);
    const muted = { ...source, ...changes };
    expect(isGroupMemberMuted(muted, 'b', 4999)).toBe(true);
    expect(isGroupMemberMuted(muted, 'b', 5000)).toBe(false);
    expect(setGroupMemberMute(muted, 'b', 0)).toMatchObject({ mutedUntil: {} });
    expect(() => setGroupMemberMute(source, 'a', 5000)).toThrow('不能禁言群主');
});

it('移出成员会清理管理员、头衔和禁言，并保留旧名字供历史消息使用', () => {
    const source = group({ ownerId: 'a', adminIds: ['b'], memberTitles: { b: '群花' }, mutedUntil: { b: 999999 } });
    const changes = removeGroupMember(source, 'b', '小 B');
    expect(changes).toMatchObject({ members: ['a', 'c'], adminIds: [], memberTitles: {}, mutedUntil: {}, formerMemberNames: { b: '小 B' } });
    expect(groupSenderName({ ...source, ...changes } as GroupProfile, [], 'b', '成员')).toBe('小 B');
    expect(() => removeGroupMember(source, 'a', '群主')).toThrow('请先转让群主');
    expect(() => removeGroupMember({ ...source, members: ['c'] }, 'c', '最后一人')).toThrow('至少要保留');
});

it('只有管理员或群主能执行群管理动作，普通成员和违规目标会被拒绝', () => {
    const people = [{ id: 'user', name: '我' }, { id: 'a', name: '甲' }, { id: 'b', name: '乙' }];
    const source = group({ ownerId: 'a', adminIds: ['b'] });
    const allowed = applyGroupModerationCommand(source, 'b', { type: 'mute', target: '甲', minutes: 60 }, people, 1000);
    expect(allowed.changed).toBe(false);
    expect(allowed.message).toContain('不能禁言群主');
    const kick = applyGroupModerationCommand(source, 'b', { type: 'kick', target: '甲' }, people, 1000);
    expect(kick.changed).toBe(false);
    const muted = applyGroupModerationCommand(source, 'b', { type: 'mute', target: 'a', minutes: 60 }, people, 1000);
    expect(muted.changed).toBe(false);
    const member = applyGroupModerationCommand(source, 'c', { type: 'mute', target: '乙', minutes: 60 }, people, 1000);
    expect(member.changed).toBe(false);
    expect(member.message).toContain('只有群主或管理员');
    const actual = applyGroupModerationCommand(source, 'b', { type: 'kick', target: '甲' }, people, 1000);
    expect(actual.changed).toBe(false);
});

it('管理员可以禁言普通成员或移出群聊，目标按名字解析', () => {
    const people = [{ id: 'user', name: '我' }, { id: 'a', name: '甲' }, { id: 'b', name: '乙' }, { id: 'c', name: '丙' }];
    const source = group({ ownerId: 'a', adminIds: ['b'] });
    const mute = applyGroupModerationCommand(source, 'b', { type: 'mute', target: '丙', minutes: 120 }, people, 1000);
    expect(mute.changed).toBe(true);
    expect(isGroupMemberMuted(mute.group, 'c', 1000 + 119 * 60000)).toBe(true);
    expect(isGroupMemberMuted(mute.group, 'c', 1000 + 120 * 60000)).toBe(false);
    const kick = applyGroupModerationCommand(mute.group, 'b', { type: 'kick', target: '丙' }, people, 2000);
    expect(kick.changed).toBe(true);
    expect(kick.group.members).not.toContain('c');
});

it('群管理提示包含群主、管理员、头衔和当前禁言状态', () => {
    const source = group({ ownerId: 'a', adminIds: ['b'], memberTitles: { b: '管理员' }, mutedUntil: { c: 9999 } });
    const note = buildGroupModerationNote(source, [{ id: 'user', name: '我' }, { id: 'a', name: '甲' }, { id: 'b', name: '乙' }, { id: 'c', name: '丙' }], 1000);
    expect(note).toContain('群主：甲');
    expect(note).toContain('管理员：乙');
    expect(note).toContain('乙「管理员」');
    expect(note).toContain('禁言中：丙');
});
