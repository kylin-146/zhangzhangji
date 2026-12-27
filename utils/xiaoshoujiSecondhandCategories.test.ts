import { describe, expect, it } from 'vitest';
import {
    SECONDHAND_CATEGORY_OPTIONS,
    inferSecondhandCategory,
    isSecondhandCategory,
} from './xiaoshoujiSecondhandCategories';

describe('二手商品分类', () => {
    it('提供 8 个可选分类并校验取值', () => {
        expect(SECONDHAND_CATEGORY_OPTIONS).toHaveLength(8);
        expect(isSecondhandCategory('camera')).toBe(true);
        expect(isSecondhandCategory('not-a-category')).toBe(false);
        expect(isSecondhandCategory(undefined)).toBe(false);
    });

    it('旧商品按标题和描述推断图标分类', () => {
        expect(inferSecondhandCategory('QA二手相机', '九成新，附充电线')).toBe('camera');
        expect(inferSecondhandCategory('QA高价台灯', '')).toBe('lamp');
        expect(inferSecondhandCategory('随便卖卖', '')).toBe('other');
    });
});
