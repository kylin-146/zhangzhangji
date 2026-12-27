import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(path.resolve(__dirname, '../apps/Character.tsx'), 'utf8');

describe('神经链接设置与搜索入口', () => {
    it('顶栏保留人物关系，并把导入/关闭改成搜索/设置', () => {
        const labels = Array.from(source.matchAll(/<ToolButton label="([^"]+)"/g), match => match[1]);
        expect(labels).toEqual(['人物关系', '搜索', '设置']);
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
