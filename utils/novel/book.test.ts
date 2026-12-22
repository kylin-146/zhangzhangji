import { expect, it } from 'vitest';
import type { NovelBook, NovelSegment } from '../../types';
import { getNovelChapters, novelAsText } from './book';

const segment = (id: string, type: NovelSegment['type'], content: string, focus?: string): NovelSegment => ({ id, type, content, focus, authorId: 'author', timestamp: 1 });
const book = { title: '晚星', subtitle: '第一卷', summary: '简介', segments: [
    segment('a', 'story', '开场'), segment('b', 'discussion', '内部讨论'), segment('c', 'analysis', '收尾', 'chapter_summary'), segment('d', 'story', '第二章正文'),
] } as NovelBook;

it('旧书稿按章节总结切分，保留未归档的当前章节', () => {
    const chapters = getNovelChapters(book);
    expect(chapters).toHaveLength(2);
    expect(chapters[0].summary?.content).toBe('收尾');
    expect(chapters[1].isCurrent).toBe(true);
    expect(chapters[1].segments.map(s => s.content)).toEqual(['第二章正文']);
});

it('分享只包含正文和已确认的总结，不带内部讨论', () => {
    const text = novelAsText(book);
    expect(text).toContain('开场');
    expect(text).toContain('第二章正文');
    expect(text).toContain('章节总结\n收尾');
    expect(text).not.toContain('内部讨论');
    expect(novelAsText(book, [1])).not.toContain('开场');
});
