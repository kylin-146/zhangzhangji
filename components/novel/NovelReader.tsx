import React, { useMemo, useState } from 'react';
import type { NovelBook } from '../../types';
import BackButton from '../os/BackButton';
import OverflowRow from '../os/OverflowRow';
import { NOVEL_THEMES } from '../../utils/novelUtils';
import { getNovelChapters, novelAsText } from '../../utils/novel/book';
import { shareOrDownloadBlob } from '../../utils/shareExport';
import { useOS } from '../../context/OSContext';

interface NovelReaderProps {
    book: NovelBook;
    onBack: () => void;
    onWrite: () => void;
    onEdit: () => void;
}

const NovelReader: React.FC<NovelReaderProps> = ({ book, onBack, onWrite, onEdit }) => {
    const { addToast } = useOS();
    const chapters = useMemo(() => getNovelChapters(book), [book]);
    const [chapterIndex, setChapterIndex] = useState<number | null>(null);
    const [sharing, setSharing] = useState(false);
    const theme = NOVEL_THEMES.find(item => item.id === book.coverStyle) || NOVEL_THEMES[0];
    const currentIndex = chapterIndex === null ? chapters.length - 1 : Math.min(chapterIndex, chapters.length - 1);
    const chapter = chapters[currentIndex];
    const share = async () => {
        const text = novelAsText(book);
        if (!book.segments?.some(segment => segment.type === 'story' && segment.content.trim())) {
            addToast('先写下正文，再分享作品', 'info');
            return;
        }
        setSharing(true);
        try {
            const safeTitle = book.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0, 60) || '书稿';
            const outcome = await shareOrDownloadBlob({
                blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
                fileName: `${safeTitle}.txt`, shareTitle: book.title, nativeChunked: true,
            });
            if (outcome !== 'cancelled') addToast(outcome === 'downloaded' ? '作品已保存' : '作品已分享', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : '分享失败，请重试', 'error');
        } finally {
            setSharing(false);
        }
    };

    return <div className={`h-full w-full flex flex-col font-serif ${theme.bg} ${theme.text}`}>
        <header className={`shrink-0 border-b border-current/10 ${theme.bg}`} style={{ paddingTop: 'var(--chrome-top)' }} data-statusbar-tone={theme.id === 'midnight' ? 'light' : undefined}>
            <div className="h-16 flex items-center justify-between gap-2 px-4">
                <BackButton onClick={onBack} className={theme.text} />
                <h1 className="min-w-0 flex-1 truncate text-center text-base font-bold">{book.title}</h1>
                <button type="button" onClick={onEdit} className="min-h-11 px-2 text-sm font-sans">编辑</button>
            </div>
            <OverflowRow className="flex gap-2 px-4 pb-3 overflow-x-auto no-scrollbar" arrowClassName={theme.id === 'midnight' ? 'text-white/70' : undefined}>
                {chapters.map((item, index) => <button type="button" key={index} onClick={() => setChapterIndex(index)} aria-current={index === currentIndex ? 'page' : undefined} className={`shrink-0 min-h-10 rounded-full px-4 text-sm font-sans ${index === currentIndex ? theme.activeTab : 'bg-white/60 text-slate-800'}`}>{item.title}{item.isCurrent ? ' · 当前' : ''}</button>)}
            </OverflowRow>
        </header>
        <main key={currentIndex} className="flex-1 overflow-y-auto px-5 py-6 pb-10">
            <article className={`mx-auto max-w-2xl min-h-full p-6 shadow-sm ${theme.paper} ${theme.text}`}>
                <h2 className="mb-6 text-xl font-bold">{chapter.title}</h2>
                {chapter.segments.filter(segment => segment.type === 'story').map(segment => <p key={segment.id} className="mb-5 whitespace-pre-wrap text-base leading-loose">{segment.content}</p>)}
                {!chapter.segments.some(segment => segment.type === 'story') && <p className="text-sm opacity-70">本章还没有正文</p>}
                {chapter.summary?.content && <aside className="mt-8 border-t border-current/20 pt-4"><h3 className="mb-2 text-sm font-bold">章节总结</h3><p className="whitespace-pre-wrap text-sm leading-relaxed">{chapter.summary.content}</p></aside>}
            </article>
        </main>
        <footer className={`shrink-0 flex gap-2 border-t border-current/10 p-3 pb-safe font-sans ${theme.bg}`}>
            <button type="button" onClick={() => setChapterIndex(Math.max(0, currentIndex - 1))} disabled={currentIndex === 0} className="min-h-11 rounded-xl bg-white/70 px-3 text-sm text-slate-800 disabled:opacity-40">上一章</button>
            <button type="button" onClick={() => setChapterIndex(Math.min(chapters.length - 1, currentIndex + 1))} disabled={currentIndex === chapters.length - 1} className="min-h-11 rounded-xl bg-white/70 px-3 text-sm text-slate-800 disabled:opacity-40">下一章</button>
            <button type="button" onClick={share} disabled={sharing} className="min-h-11 rounded-xl bg-white/70 px-3 text-sm text-slate-800 disabled:opacity-40">{sharing ? '分享中' : '分享'}</button>
            <button type="button" onClick={onWrite} className={`min-h-11 flex-1 rounded-xl px-3 text-sm font-bold text-white ${theme.button}`}>写作</button>
        </footer>
    </div>;
};

export default NovelReader;
