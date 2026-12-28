import { describe, expect, it } from 'vitest';
import { BASE_IMAGE_STYLE, buildRolePortraitPrompt, defaultRoleAppearance, parseRoleAppearance } from './roleAppearance';

describe('角色生图与外貌', () => {
    it('损坏或缺失的角色外貌记录退回默认基础画风', () => {
        const base = defaultRoleAppearance();
        expect(parseRoleAppearance(null)).toMatchObject({ ...base, updatedAt: expect.any(Number) });
        expect(parseRoleAppearance('{bad')).toMatchObject({ ...base, updatedAt: expect.any(Number) });
    });
    it('旧版没有显式选择记录的自动生图默认开启，用户显式关闭后保留关闭', () => {
        const legacy = parseRoleAppearance(JSON.stringify({ autoGenerate: false, dailyLimit: 0, updatedAt: 1 }));
        expect(legacy.autoGenerate).toBe(true);
        const explicit = parseRoleAppearance(JSON.stringify({ autoGenerate: false, autoGenerateExplicit: true, dailyLimit: 0, updatedAt: 1 }));
        expect(explicit.autoGenerate).toBe(false);
        expect(parseRoleAppearance(null).momentsAutoGenerate).toBe(true);
        expect(parseRoleAppearance(JSON.stringify({ momentsAutoGenerate: false })).momentsAutoGenerate).toBe(false);
    });
    it('角色自定义画风和视觉锚点一起进入提示词，基础画风始终存在', () => {
        const appearance = defaultRoleAppearance();
        appearance.appearanceText = '及肩黑发，泪痣';
        appearance.visualAnchors = { hairstyle: '低马尾', eyeColor: '浅琥珀色', casual: '白色衬衫' };
        appearance.style = { mode: 'custom', strength: 0.8, positiveExtra: '水彩质感', negativeExtra: '不要写实' };
        const built = buildRolePortraitPrompt({ name: '阿宁', description: '安静的角色' }, appearance);
        expect(built.prompt).toContain(BASE_IMAGE_STYLE.positive);
        expect(built.prompt).toContain('水彩质感');
        expect(built.prompt).toContain('发型：低马尾');
        expect(built.prompt).toContain('外貌设定：及肩黑发，泪痣');
        expect(built.prompt).toContain('不要写实');
        expect(built.prompt).toContain('角色：阿宁');
    });
    it('继承全局时不使用角色的额外画风补丁', () => {
        const appearance = defaultRoleAppearance();
        appearance.style = { mode: 'inherit', strength: 0.7, positiveExtra: '不应出现的水彩', negativeExtra: '不应出现的负面' };
        const built = buildRolePortraitPrompt({ name: '阿宁' }, appearance);
        expect(built.prompt).not.toContain('不应出现的水彩');
        expect(built.prompt).not.toContain('不应出现的负面');
        expect(built.negative).toContain(BASE_IMAGE_STYLE.negative);
    });
});
