import type { GroupProfile } from '../types';

export const GROUP_OWNER_DEFAULT = 'user';

export function groupOwnerId(group: Pick<GroupProfile, 'ownerId'>): string {
    return group.ownerId || GROUP_OWNER_DEFAULT;
}

export function isGroupOwner(group: Pick<GroupProfile, 'ownerId'>, actorId: string): boolean {
    return groupOwnerId(group) === actorId;
}

export function isGroupAdmin(group: Pick<GroupProfile, 'ownerId' | 'adminIds'>, actorId: string): boolean {
    return isGroupOwner(group, actorId) || (group.adminIds ?? []).includes(actorId);
}

export function isGroupMemberMuted(group: Pick<GroupProfile, 'mutedUntil'>, actorId: string, now = Date.now()): boolean {
    return (group.mutedUntil?.[actorId] ?? 0) > now;
}

function assertParticipant(group: Pick<GroupProfile, 'members'>, actorId: string) {
    if (!actorId || (actorId !== 'user' && !group.members.includes(actorId))) throw new Error('该成员不在当前群聊中');
}

export function transferGroupOwner(group: Pick<GroupProfile, 'members' | 'adminIds' | 'mutedUntil'>, actorId: string): Partial<GroupProfile> {
    assertParticipant(group, actorId);
    const mutedUntil = { ...(group.mutedUntil ?? {}) };
    delete mutedUntil[actorId];
    return { ownerId: actorId, adminIds: (group.adminIds ?? []).filter(id => id !== actorId), mutedUntil };
}

export function setGroupAdmin(group: Pick<GroupProfile, 'members' | 'ownerId' | 'adminIds'>, actorId: string, enabled: boolean): Partial<GroupProfile> {
    assertParticipant(group, actorId);
    if (isGroupOwner(group, actorId)) throw new Error('群主不需要设为管理员');
    const current = new Set(group.adminIds ?? []);
    if (enabled) current.add(actorId); else current.delete(actorId);
    return { adminIds: [...current] };
}

export function setGroupMemberTitle(group: Pick<GroupProfile, 'members' | 'memberTitles'>, actorId: string, value: string): Partial<GroupProfile> {
    assertParticipant(group, actorId);
    const title = value.trim().slice(0, 20);
    const memberTitles = { ...(group.memberTitles ?? {}) };
    if (title) memberTitles[actorId] = title; else delete memberTitles[actorId];
    return { memberTitles };
}

export function setGroupMemberMute(
    group: Pick<GroupProfile, 'members' | 'ownerId' | 'mutedUntil'>,
    actorId: string,
    until: number,
): Partial<GroupProfile> {
    assertParticipant(group, actorId);
    if (isGroupOwner(group, actorId)) throw new Error('不能禁言群主');
    if (!Number.isFinite(until)) throw new Error('禁言时间无效');
    const mutedUntil = { ...(group.mutedUntil ?? {}) };
    if (until > 0) mutedUntil[actorId] = until; else delete mutedUntil[actorId];
    return { mutedUntil };
}

export function removeGroupMember(
    group: Pick<GroupProfile, 'members' | 'ownerId' | 'adminIds' | 'memberTitles' | 'mutedUntil' | 'formerMemberNames'>,
    actorId: string,
    name: string,
): Partial<GroupProfile> {
    if (actorId === 'user') throw new Error('不能移出用户');
    if (isGroupOwner(group, actorId)) throw new Error('请先转让群主');
    if (!group.members.includes(actorId)) throw new Error('该成员不在当前群聊中');
    const members = group.members.filter(id => id !== actorId);
    if (!members.length) throw new Error('群里至少要保留一名成员');
    const memberTitles = { ...(group.memberTitles ?? {}) };
    const mutedUntil = { ...(group.mutedUntil ?? {}) };
    delete memberTitles[actorId];
    delete mutedUntil[actorId];
    return {
        members,
        formerMemberNames: { ...(group.formerMemberNames ?? {}), [actorId]: name },
        adminIds: (group.adminIds ?? []).filter(id => id !== actorId),
        memberTitles,
        mutedUntil,
    };
}

export function buildGroupModerationNote(
    group: Pick<GroupProfile, 'ownerId' | 'adminIds' | 'memberTitles' | 'mutedUntil'>,
    people: Array<{ id: string; name: string }>,
    now = Date.now(),
): string {
    const names = new Map(people.map(person => [person.id, person.name]));
    const nameOf = (id: string) => names.get(id) || '成员';
    const owner = groupOwnerId(group);
    const admins = (group.adminIds ?? []).filter(id => id !== owner);
    const muted = Object.entries(group.mutedUntil ?? {}).filter(([, until]) => until > now).map(([id]) => nameOf(id));
    const titles = Object.entries(group.memberTitles ?? {}).filter(([, title]) => title.trim())
        .map(([id, title]) => `${nameOf(id)}「${title.trim()}」`);
    const lines = [`群主：${nameOf(owner)}`, admins.length ? `管理员：${admins.map(nameOf).join('、')}` : '管理员：暂无'];
    if (titles.length) lines.push(`头衔：${titles.join('、')}`);
    if (muted.length) lines.push(`禁言中：${muted.join('、')}`);
    return `\n【群聊管理资料】\n${lines.join('\n')}\n以上是群内公开身份；权限以群主和管理员设置为准。\n`;
}
