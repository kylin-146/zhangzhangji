import type { NovelBook, NovelSegment } from '../../types';

/** 可选字段保持旧书稿可直接加载，且不需要迁移共享 NovelBook 表。 */
export type CategorizedNovelBook = NovelBook & { category?: string };

export type NovelChapter = {
    title: string;
    segments: NovelSegment[];
    summary?: NovelSegment;
    isCurrent: boolean;
};

export const novelCategory = (book: NovelBook): string =>
    (book as CategorizedNovelBook).category?.trim() || '未分类';

/** 总结段落是章节边界；最后一章无论是否归档都可阅读。 */
export const getNovelChapters = (book: NovelBook): NovelChapter[] => {
    const chapters: NovelChapter[] = [];
    let current: NovelSegment[] = [];
    for (const segment of book.segments || []) {
        if (segment.focus === 'chapter_summary') {
            chapters.push({ title: `第 ${chapters.length + 1} 章`, segments: current, summary: segment, isCurrent: false });
            current = [];
        } else {
            current.push(segment);
        }
    }
    if (current.length || !chapters.length) {
        chapters.push({ title: `第 ${chapters.length + 1} 章`, segments: current, isCurrent: true });
    }
    return chapters;
};

/** 分享的是用户可读的正文和已确认的章节总结，不带分析/讨论或私有接口配置。 */
export const novelAsText = (book: NovelBook, chapterIndices?: number[]): string => {
    const selected = chapterIndices ? new Set(chapterIndices) : null;
    const chapters = getNovelChapters(book);
    const header = [book.title, book.subtitle, book.summary].filter(Boolean).join('\n');
    const body = chapters.flatMap((chapter, index) => {
        if (selected && !selected.has(index)) return [];
        const content = chapter.segments.filter(segment => segment.type === 'story').map(segment => segment.content.trim()).filter(Boolean);
        if (chapter.summary?.content.trim()) content.push(`章节总结\n${chapter.summary.content.trim()}`);
        return content.length ? [`${chapter.title}\n\n${content.join('\n\n')}`] : [];
    }).join('\n\n');
    return [header, body].filter(Boolean).join('\n\n');
};
