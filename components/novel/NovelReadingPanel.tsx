import React, { useMemo, useRef, useState } from 'react';
import { BookOpen, DownloadSimple, GearSix, Plus, ShareNetwork, Trash } from '@phosphor-icons/react';
import TokenImg from '../os/TokenImg';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import {
    buildReadingReviewPrompt, exportReadingBook, parseBookFile,
    type NovelAppSettings, type ReadingBook, type ReadingChapter, type ReadingReview,
} from '../../utils/novelReading';

interface Props {
    books: ReadingBook[];
    settings: NovelAppSettings;
    apiConfig: any;
    characters: any[];
    worldbooks: any[];
    userProfile: any;
    addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
    onBooksChange: (books: ReadingBook[]) => void;
    onSettingsChange: (patch: Partial<NovelAppSettings>) => void;
    onOpenSettings: () => void;
    onShareToChat: (book: ReadingBook) => void;
}

const ReadingBookList = ({ books, settings, categories, onOpen, onImport, onDelete, onExport, onShare, onAssignCategory, onToggleView }: {
    books: ReadingBook[]; settings: NovelAppSettings; categories: NovelAppSettings['categories']; onOpen: (book: ReadingBook) => void;
    onImport: () => void; onDelete: (book: ReadingBook) => void; onExport: (book: ReadingBook) => void;
    onShare: (book: ReadingBook) => void; onAssignCategory: (book: ReadingBook, categoryId: string) => void;
    onToggleView: () => void;
}) => {
    const [categoryId, setCategoryId] = useState('all');
    const visible = books.filter(book => categoryId === 'all' || settings.bookCategories[`reading:${book.id}`] === categoryId);
    return <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div><h2 className="text-xl font-black text-slate-800">读书</h2><p className="mt-0.5 text-xs text-slate-400">导入一本书，挑一个角色陪你慢慢读。</p></div>
            <div className="flex gap-2">
                <button type="button" onClick={onToggleView} className="min-h-11 rounded-2xl bg-slate-100 px-3 text-xs text-slate-600">{settings.viewMode === 'grid' ? '列表' : '网格'}</button>
                <button type="button" onClick={onImport} className="min-h-11 rounded-2xl bg-slate-900 px-4 text-sm font-medium text-white"><Plus size={16} className="mr-1 inline" />导入书籍</button>
            </div>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
            <button type="button" onClick={() => setCategoryId('all')} className={`min-h-10 shrink-0 rounded-full px-3 text-xs ${categoryId === 'all' ? 'bg-slate-900 text-white' : 'bg-white text-slate-500'}`}>全部</button>
            {categories.map(category => <button key={category.id} type="button" onClick={() => setCategoryId(category.id)} className={`min-h-10 shrink-0 rounded-full px-3 text-xs ${categoryId === category.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-500'}`}>{category.name}</button>)}
            <span className="flex items-center gap-1 text-[11px] text-slate-400">无需分类的书籍会显示在全部里。</span>
        </div>
        {visible.length === 0 ? <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-5 py-16 text-center text-sm text-slate-400">还没有书。导入 TXT、Markdown、EPUB 或 PDF 开始阅读。</div> : <div className={settings.viewMode === 'list' ? 'space-y-2' : 'grid grid-cols-2 gap-4'}>
            {visible.map(book => <article key={book.id} className={`rounded-2xl border border-slate-100 bg-white p-3 shadow-sm ${settings.viewMode === 'list' ? 'flex items-center gap-3' : ''}`}>
                <button type="button" onClick={() => onOpen(book)} className={`min-w-0 flex-1 text-left ${settings.viewMode === 'grid' ? 'block w-full' : 'flex items-center gap-3'}`}>
                    <div className={settings.viewMode === 'grid' ? 'mb-3 flex h-24 items-center justify-center rounded-xl bg-gradient-to-br from-amber-50 to-orange-100 text-amber-700' : 'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700'}>{book.cover ? <TokenImg value={book.cover} className="h-full w-full rounded-xl object-cover" alt="" /> : <BookOpen size={26} />}</div>
                    <div className="min-w-0 flex-1"><h3 className="truncate font-serif text-base font-bold text-slate-800">{book.title}</h3><p className="mt-0.5 truncate text-xs text-slate-400">{book.author || '未知作者'} · {book.chapters.length} 章</p></div>
                </button>
                <div className="mt-2 flex items-center gap-2">
                    <select aria-label={`${book.title}分类`} value={settings.bookCategories[`reading:${book.id}`] || ''} onChange={event => onAssignCategory(book, event.target.value)} className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-600"><option value="">未分类</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
                    <button type="button" aria-label={`导出《${book.title}》`} title="导出到手机" onClick={() => onExport(book)} className="grid h-9 w-9 place-items-center rounded-lg bg-slate-50 text-slate-500"><DownloadSimple size={16} /></button>
                    <button type="button" aria-label={`把《${book.title}》分享到聊天`} title="分享到角色聊天" onClick={() => onShare(book)} className="grid h-9 w-9 place-items-center rounded-lg bg-slate-50 text-slate-500"><ShareNetwork size={16} /></button>
                    <button type="button" aria-label={`删除《${book.title}》`} title="删除" onClick={() => onDelete(book)} className="grid h-9 w-9 place-items-center rounded-lg bg-rose-50 text-rose-500"><Trash size={16} /></button>
                </div>
            </article>)}
        </div>}
    </div>;
};

const ReadingView = ({ book, apiConfig, characters, worldbooks, settings, addToast, onBack, onUpdateBook, onShareToChat }: {
    book: ReadingBook; apiConfig: any; characters: any[]; worldbooks: any[]; settings: NovelAppSettings;
    addToast: Props['addToast']; onBack: () => void; onUpdateBook: (book: ReadingBook) => void; onShareToChat: (book: ReadingBook) => void;
}) => {
    const [chapterIndex, setChapterIndex] = useState(Math.min(book.lastChapter, Math.max(0, book.chapters.length - 1)));
    const [characterId, setCharacterId] = useState(book.collaboratorIds[0] || characters[0]?.id || '');
    const [busy, setBusy] = useState(false);
    const chapter = book.chapters[chapterIndex];
    const character = characters.find(item => item.id === characterId) || characters[0];
    const read = () => {
        if (!apiConfig?.baseUrl || !apiConfig?.apiKey || !apiConfig?.model) throw new Error('还没有可用的读书 API，请先在设置里选择或填写');
        const worldSetting = worldbooks.filter(wb => settings.worldbookIds.includes(wb.id)).map(wb => `${wb.title}\n${wb.content}`).join('\n\n');
        return buildReadingReviewPrompt(book, chapter, character?.name || '角色', worldSetting);
    };
    const review = async () => {
        if (busy || !chapter) return;
        if (!character) { addToast('先创建角色，再请角色写书评', 'error'); return; }
        setBusy(true);
        try {
            const prompt = read();
            const response = await fetch(`${String(apiConfig.baseUrl).replace(/\/+$/, '')}/chat/completions`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiConfig.apiKey}` },
                body: JSON.stringify({ model: apiConfig.model, messages: [{ role: 'system', content: `你是${character.name}，正在和用户一起读书。` }, { role: 'user', content: prompt }], temperature: 0.85 }),
            });
            if (!response.ok) throw new Error(`API Error: ${response.status}`);
            const data = await response.json();
            const text = String(data?.choices?.[0]?.message?.content || '').trim();
            if (!text) throw new Error('角色没有返回书评');
            const nextReview: ReadingReview = { id: `review-${Date.now()}`, charId: character.id, chapterId: chapter.id, excerpt: chapter.text.slice(0, 120), text, createdAt: Date.now() };
            onUpdateBook({ ...book, collaboratorIds: [character.id], reviews: [...book.reviews, nextReview] });
            addToast('角色已写下书评', 'success');
        } catch (error) { addToast(error instanceof Error ? error.message : '书评生成失败', 'error'); }
        finally { setBusy(false); }
    };
    const changeChapter = (index: number) => {
        setChapterIndex(index);
        onUpdateBook({ ...book, lastChapter: index, lastReadAt: Date.now() });
    };
    const chapterReviews = book.reviews.filter(item => item.chapterId === chapter?.id);
    return <div className="space-y-4 pb-24">
        <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={onBack} className="min-h-11 rounded-xl bg-white px-3 text-sm text-slate-600">返回书架</button>
            <button type="button" onClick={() => onShareToChat(book)} className="min-h-11 rounded-xl bg-white px-3 text-sm text-slate-600">分享到聊天</button>
        </div>
        <section className="rounded-3xl bg-white p-4 shadow-sm">
            <h2 className="font-serif text-2xl font-black text-slate-800">{book.title}</h2>
            <p className="mt-1 text-xs text-slate-400">{book.author || '未知作者'} · {book.chapters.length} 章</p>
            <div className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {book.chapters.map((item, index) => <button key={item.id} type="button" onClick={() => changeChapter(index)} className={`min-h-10 shrink-0 rounded-full px-3 text-xs ${index === chapterIndex ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}>{item.title}</button>)}
            </div>
        </section>
        <article data-reading-chapter className="rounded-3xl bg-white p-5 shadow-sm">
            <h3 className="mb-4 border-b border-amber-100 pb-3 font-serif text-xl font-bold text-slate-800">{chapter?.title}</h3>
            <div className="whitespace-pre-wrap font-serif text-[16px] leading-8 text-slate-700">{chapter?.text}</div>
        </article>
        <section className="rounded-3xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex flex-wrap items-center gap-2">
                <select aria-label="一起读书的角色" value={characterId} onChange={event => setCharacterId(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-xl border border-amber-200 bg-white px-3 text-sm text-slate-700">
                    {characters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <button type="button" disabled={busy || !chapter} onClick={() => void review()} className="min-h-11 rounded-xl bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? '正在读…' : '让角色发表书评'}</button>
            </div>
            {chapterReviews.length > 0 ? <div className="mt-4 space-y-3">{chapterReviews.map(item => { const author = characters.find(char => char.id === item.charId); return <div key={item.id} className="rounded-2xl bg-white p-3"><div className="text-xs font-semibold text-amber-800">{author?.name || '角色'}的书评</div><p className="mt-2 whitespace-pre-wrap font-serif text-sm leading-7 text-slate-700">{item.text}</p></div>; })}</div> : <p className="mt-3 text-xs text-slate-500">角色还没有对这一章发表书评。</p>}
        </section>
    </div>;
};

export default function NovelReadingPanel(props: Props) {
    const { books, settings, apiConfig, characters, worldbooks, addToast, onBooksChange, onSettingsChange, onOpenSettings, onShareToChat } = props;
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const { requestConfirm, confirmDialog } = useConfirmDialog();
    const selectedBook = books.find(book => book.id === selectedId) || null;
    const categories = settings.categories;
    const importBook = async (file?: File) => {
        if (!file) return;
        try {
            const parsed = await parseBookFile(file);
            if (!parsed.chapters.length) { addToast('没有从文件里读到正文', 'error'); return; }
            const book: ReadingBook = { id: `reading-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: parsed.title, author: parsed.author, description: '', cover: '', format: parsed.format, fileName: file.name, chapters: parsed.chapters, createdAt: Date.now(), lastReadAt: 0, lastChapter: 0, collaboratorIds: [], reviews: [] };
            onBooksChange([book, ...books]);
            addToast(`已导入《${book.title}》`, 'success');
        } catch (error) { addToast(error instanceof Error ? error.message : '书籍导入失败', 'error'); }
    };
    const updateBook = (book: ReadingBook) => onBooksChange(books.map(item => item.id === book.id ? book : item));
    const deleteBook = async (book: ReadingBook) => {
        if (!await requestConfirm({ title: `删除《${book.title}》？`, message: '只会删除这本书和它的书评，不会删除角色或其他书稿。', confirmText: '删除', variant: 'danger' })) return;
        onBooksChange(books.filter(item => item.id !== book.id));
        if (selectedId === book.id) setSelectedId(null);
    };
    return <div className="font-sans">
        {confirmDialog}
        <input ref={fileInputRef} type="file" accept=".txt,.md,.epub,.pdf,text/plain,text/markdown,application/pdf,application/epub+zip" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void importBook(file); }} />
        {selectedBook ? <ReadingView {...props} book={selectedBook} settings={settings} onBack={() => setSelectedId(null)} onUpdateBook={updateBook} onShareToChat={onShareToChat} /> : <ReadingBookList books={books} settings={settings} categories={categories} onOpen={book => setSelectedId(book.id)} onImport={() => fileInputRef.current?.click()} onDelete={book => void deleteBook(book)} onExport={async book => { try { const result = await exportReadingBook(book); addToast(result === 'cancelled' ? '已取消导出' : '书籍已导出到本机', result === 'cancelled' ? 'info' : 'success'); } catch (error) { addToast(error instanceof Error ? error.message : '导出失败', 'error'); } }} onShare={onShareToChat} onAssignCategory={(book, categoryId) => onSettingsChange({ bookCategories: { ...settings.bookCategories, [`reading:${book.id}`]: categoryId } })} onToggleView={() => onSettingsChange({ viewMode: settings.viewMode === 'grid' ? 'list' : 'grid' })} />}
    </div>;
}
