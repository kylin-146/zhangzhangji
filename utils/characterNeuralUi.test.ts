import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('神经链接 · 夜间星图列表', () => {
    const source = readFileSync('apps/Character.tsx', 'utf8');
    const stage = readFileSync('components/character/CharacterNeuralStage.tsx', 'utf8');
    const css = readFileSync('components/character/characterNeuralDark.css', 'utf8');

    it('列表页使用深色星图底、夜间顶栏和独立轮播/网格偏好', () => {
        expect(source).toContain('character-neu-screen');
        expect(source).toContain('data-character-neural-theme="night"');
        expect(source).toContain('character-neu-relation');
        expect(source).toContain('aria-label="打开人物关系"');
        expect(source).toContain('const [neuralLayout, setNeuralLayout]');
        expect(source).toContain("localStorage.getItem('os_character_neural_layout')");
        expect(css).toContain('.character-neu-screen');
        expect(css).toContain('#08090e');
        expect(css).toContain('radial-gradient');
    });

    it('轮播有中央当前卡、两侧残影卡、左右切换、当前角色标和删除入口', () => {
        expect(stage).toContain('data-character-neural-card={isCurrent ? \'current\' : side}');
        expect(stage).toContain('aria-label="上一个角色"');
        expect(stage).toContain('aria-label="下一个角色"');
        expect(stage).toContain('左右切换');
        expect(stage).toContain('当前角色');
        expect(stage).toContain('已连接');
        expect(stage).toContain('onDelete(character, event)');
    });

    it('保留搜索、分组、分页、NPC 栏目、创建/导入和从其他用户载入入口', () => {
        expect(source).toContain('role="tablist" aria-label="神经链接栏目"');
        expect(source).toContain('aria-label="搜索角色和 NPC"');
        expect(source).toContain('aria-label={`${section.label}搜索结果`}');
        expect(source).toContain('没有找到匹配的角色或 NPC');
        expect(source).toContain('const pageChars = listCharacters.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);');
        expect(source).toContain('const groupsForList = listTab === \'npc\'');
        expect(source).toContain('onClick={openCreateMenu}');
        expect(source).toContain('导入角色');
        expect(source).toContain('onClick={() => cardImportRef.current?.click()}');
        expect(source).toContain('<CharacterLinkActions />');
        expect(source).toContain('character-neu-primary');
    });
});
