import type { WorldNPC } from '../../types';

/** 旧世界的 NPC 没有关联字段，仍是所有成员都能遇见的公共配角。 */
export type LinkedWorldNPC = WorldNPC & { linkedCharIds?: string[] };

export function linkedNpcCharacterIds(npc: WorldNPC, memberIds: readonly string[]): string[] {
    const ids = (npc as LinkedWorldNPC).linkedCharIds;
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.filter((id): id is string => typeof id === 'string' && memberIds.includes(id)))];
}

export function describeWorldNpc(npc: WorldNPC, members: readonly { id: string; name: string }[]): string {
    const ids = linkedNpcCharacterIds(npc, members.map(member => member.id));
    const names = ids.map(id => members.find(member => member.id === id)?.name).filter(Boolean);
    return `- ${npc.name}：${npc.persona}${names.length ? `（与 ${names.join('、')} 的生活有关；其他人也可能遇见 TA）` : ''}`;
}

export function associateWorldNpcs(
    npcs: readonly { name: string; persona: string; emoji: string }[],
    linkedCharIds: readonly string[],
    makeId: () => string,
): LinkedWorldNPC[] {
    const ids = [...new Set(linkedCharIds)];
    return npcs.map(npc => ({ ...npc, id: makeId(), ...(ids.length ? { linkedCharIds: ids } : {}) }));
}
