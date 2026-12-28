import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppID } from '../types';
import { HIDDEN_APP_NAMES, INSTALLED_APPS } from '../constants';
import { SELF_SAFE_AREA_APPS } from './safeAreaApps';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

describe('人物关系入口归入神经链接', () => {
    it('人物关系不再作为独立 App 出现在桌面，但仍可打开且保留统计名称', () => {
        expect(INSTALLED_APPS.some(app => app.id === AppID.Relationships)).toBe(false);
        expect(HIDDEN_APP_NAMES[AppID.Relationships]).toBe('人物关系');
        expect(SELF_SAFE_AREA_APPS.has(AppID.Relationships)).toBe(true);
    });

    it('神经链接列表页右上角提供人物关系入口，并由 PhoneShell 继续渲染', () => {
        const character = read('../apps/Character.tsx');
        expect(character).toContain('onClick={() => openApp(AppID.Relationships)}');
        expect(character).toContain('aria-label="打开人物关系"');
        expect(character).toContain('character-neu-relation');
        const shell = read('../components/PhoneShell.tsx');
        expect(shell).toContain("const RelationshipsApp = lazyApp(() => import('../apps/RelationshipsApp'))");
        expect(shell).toContain('case AppID.Relationships: return <RelationshipsApp />');
    });

    it('帮助手册和关系系统文档指向神经链接里的新入口', () => {
        expect(read('../docs/sully-11-handbook.md')).toContain('打开「神经链接」，点列表页右上角的「人物关系」图标进入');
        expect(read('../docs/relationship-system.md')).toContain('「神经链接」列表页右上角的「人物关系」入口');
    });
});
