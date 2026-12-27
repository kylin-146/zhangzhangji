import type { CharacterProfile } from '../types';

export type CharacterListTab = 'characters' | 'npc';

/** 神经链接主界面的栏目顺序：先角色，后 NPC。 */
export const CHARACTER_LIST_TABS = [
    { id: 'characters', label: '角色' },
    { id: 'npc', label: 'NPC' },
] as const satisfies readonly { id: CharacterListTab; label: string }[];

type CharacterKind = Pick<CharacterProfile, 'isNpc'>;

/** 新的归类字段是可选字段：旧角色和普通新建角色都没有它，一律算「角色」。 */
export function isNpcCharacter(character: CharacterKind): boolean {
    return character.isNpc === true;
}

/** 按神经链接的「角色 / NPC」栏目筛选，保持原有顺序且不修改原数组。 */
export function charactersForListTab<T extends CharacterKind>(characters: T[], tab: CharacterListTab): T[] {
    return characters.filter(character => isNpcCharacter(character) === (tab === 'npc'));
}
