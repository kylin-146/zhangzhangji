import { describe, expect, it } from 'vitest';
import {
    buildDirectorInstruction,
    buildEmojiContextStr,
    buildRoundRobinInstruction,
    type GroupHistoryBlock,
} from './prompts';
import type { EmojiCategory } from '../../types';

const categories: EmojiCategory[] = [
    { id: 'public', name: '公共' },
    { id: 'onlyA', name: 'A 专属', allowedCharacterIds: ['a'] },
    { id: 'onlyB', name: 'B 专属', allowedCharacterIds: ['b'] },
];

const emojis = [
    { name: '探头', url: 'u1', categoryId: 'public', semanticDescription: '一只橘猫从门后探出半个脑袋' },
    { name: '抱抱', url: 'u2', categoryId: 'onlyA', semanticDescription: '两只小熊张开双臂抱在一起' },
    { name: '只给B', url: 'u3', categoryId: 'onlyB', semanticDescription: 'B 专属画面' },
    { name: '旧表情', url: 'u4', categoryId: 'public' },
];

const history: GroupHistoryBlock = { text: '', attachedImages: [], attachedImagesNote: '' };

describe('群聊表情上下文的画面语义', () => {
    it('按成员可见范围附语义：A 能拿到自己和公共表情的图意，不泄露 B 专属', () => {
        const context = buildEmojiContextStr(emojis, categories, ['a']);
        expect(context).toContain('公共: [探头, 旧表情]');
        expect(context).toContain('A 专属: [抱抱]');
        expect(context).toContain('探头：一只橘猫从门后探出半个脑袋');
        expect(context).toContain('抱抱：两只小熊张开双臂抱在一起');
        expect(context).not.toContain('只给B：');
        expect(context).not.toContain('B 专属画面');
        expect(context).not.toContain('旧表情：');
    });

    it('群友只可见公共分类时拿不到任何成员专属语义', () => {
        const context = buildEmojiContextStr(emojis, categories, []);
        expect(context).toContain('公共: [探头, 旧表情]');
        expect(context).toContain('探头：一只橘猫从门后探出半个脑袋');
        expect(context).not.toContain('抱抱');
        expect(context).not.toContain('A 专属');
        expect(context).not.toContain('B 专属');
    });

    it('旧表情没有描述时回退为纯名称清单，不出现空的语义段', () => {
        const context = buildEmojiContextStr(
            [{ name: '旧表情', url: 'old', categoryId: 'public' }],
            [{ id: 'public', name: '公共' }],
            ['a'],
        );
        expect(context).toBe('公共: [旧表情]');
        expect(context).not.toContain('图意参考');
    });

    it('导演和轮询指令都带上图意上下文，并要求按图片语义选表情', () => {
        const context = buildEmojiContextStr(emojis, categories, ['a']);
        const director = buildDirectorInstruction(history, context);
        const roundRobin = buildRoundRobinInstruction('小A', history, context);
        for (const instruction of [director, roundRobin]) {
            expect(instruction).toContain('探头：一只橘猫从门后探出半个脑袋');
            expect(instruction).toContain('先看图片语义');
            expect(instruction).not.toContain('B 专属画面');
        }
    });
});
