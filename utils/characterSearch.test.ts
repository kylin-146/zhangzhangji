import { describe, expect, it } from 'vitest';
import { filterCharactersBySearch } from './characterSearch';

describe('神经链接搜索', () => {
    const characters = [
        { id: 'sully', name: 'Sully', description: 'AI助理 / 电波系黑客猫猫' },
        { id: 'npc-lin', name: '林同学', description: '文学社社员，Sully 的旧识' },
        { id: 'npc-wang', name: '王老师', description: '严厉但关心学生的班主任' },
    ];

    it('空查询返回全部，交给界面决定是否进入搜索结果态', () => {
        expect(filterCharactersBySearch(characters, '')).toBe(characters);
        expect(filterCharactersBySearch(characters, '   ')).toBe(characters);
    });

    it('按名字搜索，英文不区分大小写', () => {
        expect(filterCharactersBySearch(characters, 'sULLy').map(c => c.id)).toEqual(['sully', 'npc-lin']);
        expect(filterCharactersBySearch(characters, '林同学').map(c => c.id)).toEqual(['npc-lin']);
    });

    it('也匹配备注或简介', () => {
        expect(filterCharactersBySearch(characters, '班主任').map(c => c.id)).toEqual(['npc-wang']);
        expect(filterCharactersBySearch(characters, '文学社').map(c => c.id)).toEqual(['npc-lin']);
    });

    it('多个词需全部命中，兼容全角字符，不修改原数组', () => {
        expect(filterCharactersBySearch(characters, 'ｓｕｌｌｙ 文学社').map(c => c.id)).toEqual(['npc-lin']);
        expect(filterCharactersBySearch(characters, 'sully 班主任')).toEqual([]);
        expect(characters.map(c => c.id)).toEqual(['sully', 'npc-lin', 'npc-wang']);
    });
});
