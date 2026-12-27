import { describe, expect, it } from 'vitest';
import { migrateLegacyBuiltinNameText, migrateLegacyBuiltinRoomNames } from './sullyIdentity';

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
