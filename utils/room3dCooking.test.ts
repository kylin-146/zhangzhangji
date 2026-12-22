import { describe, expect, it } from 'vitest';
import { cookingPanel, makeDish } from '../apps/room3d/cooking.js';

describe('小小窝自由搭配做饭', () => {
  it('食材与调料去重，生成与菜品相关的反馈', () => {
    const dish = makeDish(['tomato', 'egg', 'egg'], ['salt', 'salt']);
    expect(dish).toMatchObject({ name: '番茄炒蛋', ingredients: ['tomato', 'egg'], seasonings: ['salt'] });
    expect(dish.description).toContain('盐');
    expect(dish.feedback).toContain('番茄和鸡蛋');
    expect(makeDish(['rice', 'mushroom'], ['soy']).feedback).toContain('炒饭');
    expect(() => makeDish([], ['salt'])).toThrow('先选至少一种食材');
  });

  it('选择、下锅、出锅、上桌按阶段呈现，禁用已完成阶段的食材选择', () => {
    const selection = { ingredients: ['egg'], seasonings: ['salt'] };
    expect(cookingPanel(selection)).toContain('data-action="cooking-start"');
    expect(cookingPanel(selection, 'cooking')).not.toContain('data-action="cooking-plate"');
    expect(cookingPanel(selection, 'cooked')).toContain('data-action="cooking-plate"');
    expect(cookingPanel(selection, 'plated')).toContain('data-action="cooking-serve"');
    expect(cookingPanel(selection, 'served')).toContain('这道菜热乎乎的');
    expect(cookingPanel(selection, 'served')).not.toContain('data-action="cooking-serve"');
    expect(cookingPanel({ ingredients: [], seasonings: [] })).toContain('data-action="cooking-start" disabled');
  });
});
