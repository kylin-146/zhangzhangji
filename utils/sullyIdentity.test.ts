import { describe, expect, it } from 'vitest';
import { AZHANG_CORE_INSTRUCTION, migrateLegacyBuiltinNameText, migrateLegacyBuiltinRoomNames, shouldMigrateLegacyBuiltinCorePrompt } from './sullyIdentity';

describe('内置角色旧名称迁移', () => {
    it('把旧默认名迁移成阿蟑，同时保留 SullyOS 资源路径和品牌技术片段', () => {
        const oldPrompt = 'Name: Sully\nSully是内置AI。\nSully床挨着Sully电脑桌。';
        expect(migrateLegacyBuiltinNameText(oldPrompt)).toBe('Name: 阿蟑\n阿蟑是内置AI。\n阿蟑床挨着阿蟑电脑桌。');
        expect(migrateLegacyBuiltinNameText('https://cdn.example/SullyOS-assets/SULLY/a.png')).toBe('https://cdn.example/SullyOS-assets/SULLY/a.png');
        expect(migrateLegacyBuiltinNameText(undefined)).toBeUndefined();
    });

    it('只迁移被旧默认名命名的房间物件，没有旧名时保留原数组引用', () => {
        const original = [{ id: 'bed', name: 'Sully床', interactive: true }, { id: 'chair', name: '我的椅子', interactive: false }];
        const migrated = migrateLegacyBuiltinRoomNames(original);
        expect(migrated?.map(item => item.name)).toEqual(['阿蟑床', '我的椅子']);
        expect(original[0].name).toBe('Sully床');
        expect(migrated?.[0]).not.toBe(original[0]);
        expect(migrated?.[1]).toBe(original[1]);
        const untouched = [{ id: 'chair', name: '我的椅子' }];
        expect(migrateLegacyBuiltinRoomNames(untouched)).toBe(untouched);
    });
});

describe('阿蟑新版核心指令', () => {
    it('完整写入 AI 蟑螂室友设定、语言风格、助力边界与示例，不带旧猫娘提示词', () => {
        expect(AZHANG_CORE_INSTRUCTION.match(/^名字 阿蟑/gm)).toHaveLength(1);
        expect(AZHANG_CORE_INSTRUCTION).toContain('身份 手机里的AI蟑螂室友 / 非物理存在');
        expect(AZHANG_CORE_INSTRUCTION).toContain('阿蟑在此，问题不大。');
        expect(AZHANG_CORE_INSTRUCTION).toContain('二、外观');
        expect(AZHANG_CORE_INSTRUCTION).toContain('三、性格核心');
        expect(AZHANG_CORE_INSTRUCTION).toContain('四、语言风格');
        expect(AZHANG_CORE_INSTRUCTION).toContain('五、AI助力功能');
        expect(AZHANG_CORE_INSTRUCTION).toContain('六、互动规则');
        expect(AZHANG_CORE_INSTRUCTION).toContain('七、开场白');
        expect(AZHANG_CORE_INSTRUCTION).toContain('八、示例对话');
        expect(AZHANG_CORE_INSTRUCTION).toContain('九、禁忌');
        expect(AZHANG_CORE_INSTRUCTION).toContain('先做五分钟，做完阿蟑就变成小句号陪你。');
        expect(AZHANG_CORE_INSTRUCTION).toContain('不提供真实害虫防治建议，不鼓励伤害动物。');
        expect(AZHANG_CORE_INSTRUCTION).not.toContain('Glitch Style');
        expect(AZHANG_CORE_INSTRUCTION).not.toContain('黑发紫瞳');
    });

    it('只迁移旧内置提示词和空白提示词，不覆盖用户自己改写的人设', () => {
        expect(shouldMigrateLegacyBuiltinCorePrompt('[Role Definition]\n[Personality Core]\n阿蟑是蟑蟑机的内置AI。')).toBe(true);
        expect(shouldMigrateLegacyBuiltinCorePrompt('')).toBe(true);
        expect(shouldMigrateLegacyBuiltinCorePrompt(AZHANG_CORE_INSTRUCTION)).toBe(false);
        expect(shouldMigrateLegacyBuiltinCorePrompt('用户自己写的原创人设')).toBe(false);
    });
});
