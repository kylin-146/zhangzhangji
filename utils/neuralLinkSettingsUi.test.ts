import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(path.resolve(__dirname, '../apps/Character.tsx'), 'utf8');

describe('神经链接设置与搜索入口', () => {
    it('夜间星图顶栏有返回、标题、人物关系；工具行有搜索、网格切换、设置', () => {
        expect(source).toContain('aria-label="返回桌面"');
        expect(source).toContain('aria-label="打开人物关系"');
        expect(source).toContain('aria-label="搜索角色和 NPC"');
        expect(source).toContain('aria-label={neuralLayout === \'grid\' ? \'切换到角色轮播\' : \'切换到网格视图\'}');
        expect(source).toContain('aria-label="神经链接设置"');
        expect(source).toContain('character-neu-primary');
    });

    it('新建菜单集中提供创建角色、创建 NPC、批量创建 NPC，列表底部不再有新建入口', () => {
        expect(source).toContain('<Modal isOpen={showCreateMenu} title="新建"');
        expect(source).toContain("label: '创建角色', hint: '新建普通角色，归入角色栏目'");
        expect(source).toContain("label: '创建 NPC', hint: '新建 NPC，归入 NPC 栏目'");
        expect(source).toContain("label: '批量创建 NPC', hint: '由 AI 批量生成多个 NPC'");
        expect(source).toContain("if (kind === 'character') void handleAddCharacter();");
        expect(source).toContain("else if (kind === 'npc') void handleAddNpc();");
        expect(source).toContain('else setShowNpcModal(true);');
        const linkActions = readFileSync(path.resolve(__dirname, '../components/character/CharacterLinkActions.tsx'), 'utf8');
        expect(linkActions).not.toContain('onCreate');
        expect(linkActions).not.toContain('onBatchNpc');
        expect(linkActions).not.toContain('新建链接');
        expect(linkActions).not.toContain('AI 批量创建 NPC');
        expect(linkActions).toContain('从其他用户载入角色');
    });

    it('设置面板包含分组、删除角色或 NPC、导入角色三个区块', () => {
        expect(source).toContain('<Modal isOpen={showSettingsModal} title="神经链接设置"');
        expect(source).toContain('aria-label="分组管理"');
        expect(source).toContain('aria-label="删除角色或NPC"');
        expect(source).toContain('aria-label="导入角色"');
        expect(source).toContain("onClick={() => cardImportRef.current?.click()}");
        expect(source).toContain('只会解除这个分组，组内的角色和 NPC 不会被删除，其他信息也不会改变。');
        expect(source).toContain('useConfirmDialog({ portal: true })');
    });

    it('搜索同时查两个栏目，分别展示角色和 NPC 结果并可退出恢复列表', () => {
        expect(source).toContain('filterCharactersBySearch(roleCharacters, searchQuery)');
        expect(source).toContain('filterCharactersBySearch(npcCharacters, searchQuery)');
        expect(source).toContain('aria-label={`${section.label}搜索结果`}');
        expect(source).toContain('没有找到匹配的角色或 NPC');
        expect(source).toContain('aria-label="搜索角色和 NPC"');
        expect(source).toContain('aria-label="清空搜索"');
    });
});
