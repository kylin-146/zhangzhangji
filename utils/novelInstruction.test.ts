import { describe, expect, it } from 'vitest';
import type { CharacterProfile, NovelBook, NovelSegment, UserProfile } from '../types';
import { novelAsText } from './novel/book';
import { buildPrompt, novelWordRange } from './novelUtils';

const user = { name: '用户', bio: '' } as UserProfile;
const character = {
    id: 'writer', name: '作者', avatar: '', description: '', systemPrompt: '', worldview: '', memories: [],
} as unknown as CharacterProfile;

describe('novel directives and per-book length', () => {
    it('keeps directives as meta instructions outside story text and applies the book word range', () => {
        const book = {
            id: 'book', title: '雨夜', subtitle: '', summary: '', coverStyle: 'sakura', worldSetting: '', collaboratorIds: [],
            protagonists: [], segments: [], generationWordRange: { min: 600, max: 900 }, createdAt: 1, lastActiveAt: 1,
        } as NovelBook;
        const directive: NovelSegment = {
            id: 'directive', role: 'director', type: 'directive', authorId: 'user',
            content: '下一章快进到雨夜，不准结尾抒情', timestamp: 1,
        };
        const prompt = buildPrompt(character, user, book, '', '上文正文', { write: true, comment: false, analyze: false }, [directive], [character]);
        expect(prompt).toContain('下一章快进到雨夜，不准结尾抒情');
        expect(prompt).toContain('作者创作指令');
        expect(prompt).toContain('不得在正文中复述');
        expect(prompt).toContain('600-900字');
    });

    it('clamps invalid or reversed word ranges and never exports directives as story text', () => {
        expect(novelWordRange({ generationWordRange: { min: 20, max: 99999 } })).toEqual({ min: 50, max: 3000 });
        expect(novelWordRange({ generationWordRange: { min: 1500, max: 600 } })).toEqual({ min: 600, max: 1500 });
        const directive: NovelSegment = { id: 'd', role: 'director', type: 'directive', authorId: 'user', content: '指令不应被分享', timestamp: 1 };
        const story: NovelSegment = { id: 's', role: 'writer', type: 'story', authorId: 'writer', content: '这是正文', timestamp: 2 };
        const book = { title: '雨夜', segments: [directive, story] } as NovelBook;
        expect(novelAsText(book)).toContain('这是正文');
        expect(novelAsText(book)).not.toContain('指令不应被分享');
    });
});
