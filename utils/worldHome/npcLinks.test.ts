import { describe, expect, it } from 'vitest';
import type { WorldNPC } from '../../types';
import { associateWorldNpcs, describeWorldNpc, linkedNpcCharacterIds } from './npcLinks';
import { buildNpcRollPrompt, buildNpcTurn } from './prompts';

const members = [{ id: 'a', name: '小满' }, { id: 'b', name: '阿澈' }] as unknown as Parameters<typeof buildNpcTurn>[0]['members'];

describe('家园 NPC 的角色关联', () => {
    it('一批 NPC 均关联选定的多个角色，具有独立 ID', () => {
        let serial = 0;
        const npcs = associateWorldNpcs([
            { name: '阿福', persona: '门卫', emoji: '🚪' },
            { name: '小花', persona: '花店老板', emoji: '🌷' },
        ], ['a', 'b', 'a'], () => `npc-${++serial}`);
        expect(npcs.map(n => n.id)).toEqual(['npc-1', 'npc-2']);
        expect(npcs.map(n => n.linkedCharIds)).toEqual([['a', 'b'], ['a', 'b']]);
        expect(describeWorldNpc(npcs[0], members)).toContain('小满、阿澈');
    });

    it('旧 NPC 没有关联字段仍是公共配角，非法/已移走的角色被忽略', () => {
        const oldNpc: WorldNPC = { id: 'old', name: '老板娘', persona: '面包店', emoji: '🥖' };
        expect(linkedNpcCharacterIds(oldNpc, ['a', 'b'])).toEqual([]);
        expect(describeWorldNpc(oldNpc, members)).toBe('- 老板娘：面包店');
        expect(linkedNpcCharacterIds({ ...oldNpc, linkedCharIds: ['a', 'gone', 'a', 2] } as WorldNPC, ['a', 'b'])).toEqual(['a']);
    });

    it('批量生成提示词包含自定义方向，演绎时关联关系进入 NPC 世界引擎', () => {
        const prompt = buildNpcRollPrompt({ worldName: '栗子镇', worldview: '海边', members: [{ name: '小满', persona: '画师' }, { name: '阿澈', persona: '厨师' }], count: 2, existingNames: [], customPrompt: '让其中一位是旧友' });
        expect(prompt).toContain('让其中一位是旧友');
        expect(prompt).toContain('小满：画师');
        expect(prompt).toContain('阿澈：厨师');
        const world = { id: 'w', name: '栗子镇', worldview: '海边', npcs: associateWorldNpcs([{ name: '阿福', persona: '门卫', emoji: '🚪' }], ['a'], () => 'npc-1') } as Parameters<typeof buildNpcTurn>[0]['world'];
        const turn = buildNpcTurn({ world, members, storyTime: '早晨' });
        expect(turn).toContain('阿福：门卫（与 小满 的生活有关');
    });
});
