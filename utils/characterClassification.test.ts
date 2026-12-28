import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHARACTER_LIST_TABS, charactersForListTab, isNpcCharacter } from './characterClassification';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

describe('神经链接 角色 / NPC 归类', () => {
    const characters = [
        { id: 'sully', name: '阿蟑' },
        { id: 'npc-a', name: '路人甲', isNpc: true },
        { id: 'legacy-npc', name: '旧数据', isNpc: false },
        { id: 'npc-b', name: '路人乙', isNpc: true },
    ];

    it('缺省或 false 是角色，只有显式标记 true 的才是 NPC', () => {
        expect(isNpcCharacter(characters[0])).toBe(false);
        expect(isNpcCharacter(characters[1])).toBe(true);
        expect(isNpcCharacter(characters[2])).toBe(false);
    });

    it('两个栏目互斥且都保持原有顺序', () => {
        expect(charactersForListTab(characters, 'characters').map(c => c.id)).toEqual(['sully', 'legacy-npc']);
        expect(charactersForListTab(characters, 'npc').map(c => c.id)).toEqual(['npc-a', 'npc-b']);
        expect(characters.map(c => c.id)).toEqual(['sully', 'npc-a', 'legacy-npc', 'npc-b']);
    });

    it('主界面默认显示角色栏目，顶部并排两个栏目，列表按当前栏目筛选，并有轮播与网格两种排布', () => {
        expect(CHARACTER_LIST_TABS.map(tab => tab.label)).toEqual(['角色', 'NPC']);
        const source = read('../apps/Character.tsx');
        expect(source).toContain("useState<CharacterListTab>('characters')");
        expect(source).toContain('role="tablist" aria-label="神经链接栏目"');
        expect(source).toContain('character-neu-tabs');
        expect(source).toContain('<CharacterNeuralStage');
        expect(source).toContain('const [neuralLayout, setNeuralLayout]');
        expect(source).toContain('const listCharacters = listTab === \'npc\' ? npcCharacters : roleCharacters;');
        expect(source).toContain('const pageChars = listCharacters.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);');
        expect(source).toContain('<CharacterLinkActions />');
        expect(source).toContain('aria-label="角色归类"');
    });

    it('AI 批量创建的 NPC 自动标记，NPC 栏目手动新建的也标记；角色卡分享不携带本机归类', () => {
        const batch = read('../components/character/NpcBatchModal.tsx');
        expect(batch).toContain('updateCharacter(created.id, {\n                    isNpc: true,');
        const source = read('../apps/Character.tsx');
        expect(source).toContain('const handleAddNpc = async () => {');
        expect(source).toContain('await updateCharacter(created.id, { isNpc: true });');
        const card = read('./characterCard.ts');
        expect(card).toContain("'isNpc'");
    });
});
