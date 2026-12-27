import type { CharacterProfile } from '../types';

type SearchableCharacter = Pick<CharacterProfile, 'name' | 'description'>;

function normalizeSearchText(value: string | undefined): string {
    return (value || '').normalize('NFKC').toLocaleLowerCase();
}

/**
 * 神经链接搜索同时覆盖角色和 NPC，匹配名字与备注/简介。
 * 多个空格分隔的词需要全部命中；空查询由调用方解释为「未开始搜索」。
 */
export function filterCharactersBySearch<T extends SearchableCharacter>(characters: T[], query: string): T[] {
    const terms = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return characters;
    return characters.filter(character => {
        const haystack = normalizeSearchText(`${character.name || ''}\n${character.description || ''}`);
        return terms.every(term => haystack.includes(term));
    });
}
