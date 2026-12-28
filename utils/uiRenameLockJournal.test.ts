import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INSTALLED_APPS } from '../constants';
import { AppID } from '../types';

const read = (path: string) => readFileSync(path, 'utf8');

describe('二〇二六年十二月应用改名', () => {
    it('只在显示名改名，内部 AppID 不变', () => {
        const names = Object.fromEntries(INSTALLED_APPS.map(app => [app.id, app.name]));
        expect(names[AppID.Character]).toBe('塑灵');
        expect(names[AppID.MemoryPalace]).toBe('思链');
        expect(names[AppID.CheckPhone]).toBe('信号寻回');
        expect(names[AppID.Novel]).toBe('晋江文学城');
        expect(names[AppID.Cooking]).toBe('-伴餐链路');
    });

    it('应用内主标题也使用新名', () => {
        expect(read('apps/Character.tsx')).toContain('>塑灵</h1>');
        expect(read('apps/MemoryPalaceApp.tsx')).toContain('THOUGHT LINK');
        expect(read('apps/MemoryPalaceApp.tsx')).toContain('的思链');
        expect(read('apps/CheckPhone.tsx')).toContain("appName: '信号寻回'");
        expect(read('apps/NovelApp.tsx')).toContain('>晋江文学城</span>');
        expect(read('apps/A04CookingApp.tsx')).toContain("'-伴餐链路'");
    });
});

describe('锁屏上滑解锁动画', () => {
    const shell = read('components/PhoneShell.tsx');
    const css = read('components/os/lockScreenTransition.css');

    it('拖动跟随手指，松手达到阈值后用 View Transition 把旧锁屏画面向上滑走', () => {
        expect(shell).toContain('onPointerMove={(event) => {');
        expect(shell).toContain('setLockDragY(Math.min(0, event.clientY - start.y));');
        expect(shell).toContain('transform: lockDragY ? `translate3d(0, ${lockDragY}px, 0)` : undefined');
        expect(shell).toContain('startViewTransition');
        expect(shell).toContain('flushSync(() => unlockFromLockScreen())');
        expect(shell).toContain('transition.skipTransition');
        expect(css).toContain('::view-transition-old(root)');
        expect(css).toContain('translate3d(0, -100%, 0)');
        expect(css).toContain('prefers-reduced-motion');
    });

    it('短滑未过阈值会弹回，减少动态效果与不支持时直接解锁', () => {
        expect(shell).toContain('dy <= -64 && Math.abs(dy) > Math.abs(dx) * 1.15');
        expect(shell).toContain('setLockDragY(0);');
        expect(shell).toContain('prefers-reduced-motion: reduce');
        expect(shell).toContain("typeof screen?.animate === 'function'");
    });
});

describe('交换日记入口', () => {
    const source = read('apps/JournalApp.tsx');

    it('默认进入选择日记本，而不是激活角色的日记列表', () => {
        expect(source).toContain("useState<'select' | 'calendar' | 'write'>('select')");
        const effectStart = source.indexOf('// 进入交换日记先落在日记本选择页');
        const effectEnd = source.indexOf('const loadDiaries', effectStart);
        expect(effectStart).toBeGreaterThan(-1);
        expect(source.slice(effectStart, effectEnd)).not.toContain("setMode('calendar')");
        expect(source).not.toContain('setSelectedChar(initial);');
        expect(source).toContain("const handleCharSelect = (char: CharacterProfile) => {");
        expect(source).toContain("setMode('calendar');");
    });
});
