
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useOS } from '../context/OSContext';
import { NovelBook, NovelProtagonist, CharacterProfile } from '../types';
import Modal from '../components/os/Modal';
import BackButton from '../components/os/BackButton';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { processImage } from '../utils/file';
import { NOVEL_THEMES, analyzeWriterPersonaSimple, parsePersonaMarkdown, novelWordRange, DEFAULT_NOVEL_WORD_RANGE } from '../utils/novelUtils';
import NovelWriter, { PersonaSections } from '../components/novel/NovelWriter';
import NovelReader from '../components/novel/NovelReader';
import { CharacterGroupFilterBar, filterCharactersByGroup, GROUP_FILTER_ALL } from '../components/character/CharacterGroupFilter';
import { Robot, MaskHappy, PenNib, Books, FolderOpen, GearSix, List, GridFour, ArrowLeft, Plus, ShareNetwork } from '@phosphor-icons/react';
import { trackEvent } from '../utils/analytics';
import TokenImg from '../components/os/TokenImg';
import NovelReadingPanel from '../components/novel/NovelReadingPanel';
import { DEFAULT_NOVEL_APP_SETTINGS, loadNovelAppSettings, saveNovelAppSettings, loadReadingBooks, saveReadingBooks, readingBookAsNovelCard, type NovelAppSettings, type ReadingBook } from '../utils/novelReading';
import { DB } from '../utils/db';

const NovelApp: React.FC = () => {
    const { closeApp, novels, addNovel, updateNovel, deleteNovel, characters, updateCharacter, apiConfig, apiPresets, addToast, userProfile, worldbooks, characterGroups } = useOS();
    
    // Navigation State
    const [view, setView] = useState<'shelf' | 'create' | 'write' | 'read' | 'settings' | 'library' | 'app-settings'>('shelf');
    const [shelfTab, setShelfTab] = useState<'write' | 'read'>('write');
    const [shelfViewMode, setShelfViewMode] = useState<'grid' | 'list'>('grid');
    const [shelfCategory, setShelfCategory] = useState('all');
    const [readingBooks, setReadingBooks] = useState<ReadingBook[]>([]);
    const [novelSettings, setNovelSettings] = useState<NovelAppSettings | null>(null);
    const [categoryNameDraft, setCategoryNameDraft] = useState('');
    const [activeBook, setActiveBook] = useState<NovelBook | null>(null);
    const [activeTheme, setActiveTheme] = useState(NOVEL_THEMES[0]);

    // Create / Settings Form
    const [tempTitle, setTempTitle] = useState('');
    const [tempSubtitle, setTempSubtitle] = useState('');
    const [tempSummary, setTempSummary] = useState('');
    const [tempWorld, setTempWorld] = useState('');
    const [selectedCollaborators, setSelectedCollaborators] = useState<Set<string>>(new Set());
    const [collabGroupId, setCollabGroupId] = useState(GROUP_FILTER_ALL); // 共创者选择的分组筛选
    const [tempProtagonists, setTempProtagonists] = useState<NovelProtagonist[]>([]);
    const [tempWordMin, setTempWordMin] = useState(String(DEFAULT_NOVEL_WORD_RANGE.min));
    const [tempWordMax, setTempWordMax] = useState(String(DEFAULT_NOVEL_WORD_RANGE.max));
    
    // Cover Image State
    const [coverInputUrl, setCoverInputUrl] = useState('');
    const [tempCoverImage, setTempCoverImage] = useState('');
    const fileInputRef = useRef<HTMLInputElement>(null);
    
    // Protagonist Modal State
    const [editingProtagonist, setEditingProtagonist] = useState<NovelProtagonist | null>(null);
    const [isProtagonistModalOpen, setIsProtagonistModalOpen] = useState(false);
    
    // Protagonist Import State
    const [isProtoImportOpen, setIsProtoImportOpen] = useState(false);
    const [importTab, setImportTab] = useState<'system' | 'history'>('system');

    // Worldbook Import Modal State
    const [isWorldbookModalOpen, setIsWorldbookModalOpen] = useState(false);

    // Persona View Modal State
    const [showPersonaModal, setShowPersonaModal] = useState(false);
    const [libraryPersonaChar, setLibraryPersonaChar] = useState<CharacterProfile | null>(null);
    const [libraryGroupId, setLibraryGroupId] = useState(GROUP_FILTER_ALL); // 角色库的分组筛选
    const [isEditingPersona, setIsEditingPersona] = useState(false);
    const [personaDraft, setPersonaDraft] = useState('');

    // 弹窗展示期间角色可能被 updateCharacter 更新（如保存档案后），始终从 characters 取最新数据
    const libraryChar = useMemo(() => libraryPersonaChar ? (characters.find(c => c.id === libraryPersonaChar.id) || libraryPersonaChar) : null, [libraryPersonaChar, characters]);

    const closePersonaModal = () => { setShowPersonaModal(false); setIsEditingPersona(false); };

    const startEditPersona = () => {
        if (!libraryChar) return;
        setPersonaDraft(libraryChar.writerPersona || analyzeWriterPersonaSimple(libraryChar));
        setIsEditingPersona(true);
    };

    const savePersonaDraft = () => {
        if (!libraryChar) return;
        if (!personaDraft.trim()) { addToast('档案内容不能为空', 'error'); return; }
        updateCharacter(libraryChar.id, { writerPersona: personaDraft.trim(), writerPersonaGeneratedAt: Date.now() });
        setIsEditingPersona(false);
        addToast('创作档案已保存', 'success');
        trackEvent('保存角色创作档案');
    };

    // Dialog
    const { requestConfirm, confirmDialog } = useConfirmDialog();

    // Writer State (Lifted slightly for init)
    const [targetCharId, setTargetCharId] = useState<string | null>(null);
    useAppShortcut(ShortcutAppID.Novel, intent => {
        setShowPersonaModal(false); setIsEditingPersona(false);
        if (intent.entryId === 'library') {
            const target = characters.find(c => c.id === intent.characterId);
            setView('library'); setLibraryPersonaChar(target || null); setShowPersonaModal(!!target);
        } else if (intent.entryId === 'create') setView('create');
        else {
            const target = novels.find(book => book.id === intent.resourceId);
            setActiveBook(target || null); setTargetCharId(null); setView(target ? 'write' : 'shelf');
            if (intent.resourceId && !target) addToast('这份书稿已不存在，请重新设置槽位', 'error');
        }
    });

    // Helpers
    const getTheme = (styleId: string) => NOVEL_THEMES.find(t => t.id === styleId) || NOVEL_THEMES[0];

    const collaborators = useMemo(() => {
        if (!activeBook) return [];
        return characters.filter(c => activeBook.collaboratorIds.includes(c.id));
    }, [activeBook, characters]);

    const historyProtagonists = useMemo(() => {
        const all: NovelProtagonist[] = [];
        const seen = new Set<string>();
        novels.forEach(n => {
            n.protagonists.forEach(p => {
                const key = `${p.name}-${p.role}`;
                if (!seen.has(key)) { seen.add(key); all.push(p); }
            });
        });
        return all;
    }, [novels]);

    useEffect(() => {
        if (activeBook && collaborators.length > 0 && !targetCharId) {
            setTargetCharId(collaborators[0].id);
        }
    }, [activeBook, collaborators]);

    useEffect(() => {
        if (activeBook) {
            setActiveTheme(getTheme(activeBook.coverStyle));
        }
    }, [activeBook]);

    useEffect(() => {
        let alive = true;
        Promise.all([loadNovelAppSettings(), loadReadingBooks()]).then(([settings, books]) => {
            if (!alive) return;
            setNovelSettings(settings);
            setShelfViewMode(settings.viewMode);
            setReadingBooks(books);
        }).catch(() => { if (alive) { setNovelSettings({ worldbookIds: [], readApiPresetId: '', writeApiPresetId: '', viewMode: 'grid', categories: [], bookCategories: {} }); } });
        return () => { alive = false; };
    }, []);

    const updateNovelSettings = async (patch: Partial<NovelAppSettings>) => {
        setNovelSettings(current => { const next = { ...(current || { worldbookIds: [], readApiPresetId: '', writeApiPresetId: '', viewMode: 'grid', categories: [], bookCategories: {} }), ...patch }; return next; });
        try { const saved = await saveNovelAppSettings(patch); setNovelSettings(saved); setShelfViewMode(saved.viewMode); } catch { addToast('晋江文学城设置保存失败', 'error'); }
    };
    const updateReadingBooks = (next: ReadingBook[]) => {
        setReadingBooks(next);
        void saveReadingBooks(next).catch(() => addToast('书籍保存失败，请检查存储空间', 'error'));
    };
    const resolvePresetApi = (presetId: string) => (presetId ? apiPresets.find(preset => preset.id === presetId)?.config : undefined) || apiConfig;
    const readApi = resolvePresetApi(novelSettings?.readApiPresetId || '');
    const writeApi = resolvePresetApi(novelSettings?.writeApiPresetId || '');
    const selectedWorldbookText = (ids: string[]) => worldbooks.filter(wb => ids.includes(wb.id)).map(wb => `【${wb.title}】\n${wb.content}`).join('\n\n');
    const shareReadingBook = async (book: ReadingBook) => {
        const target = characters.find(char => char.id === book.collaboratorIds[0]) || characters[0];
        if (!target) { addToast('请先创建角色，再分享书籍', 'error'); return; }
        try {
            const card = readingBookAsNovelCard(book);
            await DB.saveMessage({ charId: target.id, role: 'user', type: 'novel_card', content: `[晋江文学城 · 分享的书]《${book.title}》`, metadata: { novel: card } });
            addToast(`已分享给 ${target.name}`, 'success');
        } catch { addToast('书籍分享失败', 'error'); }
    };

    // --- CRUD ---

    const handleCreateBook = () => {
        if (!tempTitle.trim()) { addToast('请输入标题', 'error'); return; }
        const newBook: NovelBook = {
            id: `novel-${Date.now()}`,
            title: tempTitle, subtitle: tempSubtitle, summary: tempSummary,
            coverStyle: activeTheme.id, coverImage: tempCoverImage, worldSetting: tempWorld,
            collaboratorIds: Array.from(selectedCollaborators), protagonists: tempProtagonists,
            segments: [], generationWordRange: novelWordRange({ generationWordRange: { min: Number(tempWordMin), max: Number(tempWordMax) } }), createdAt: Date.now(), lastActiveAt: Date.now()
        };
        addNovel(newBook);
        setActiveBook(newBook);
        setView('write');
        resetTempState();
        trackEvent('新建一本书稿');
    };

    const handleEditBookSettings = () => {
        if (!activeBook) return;
        setTempTitle(activeBook.title);
        setTempSubtitle(activeBook.subtitle || '');
        setTempSummary(activeBook.summary);
        setTempWorld(activeBook.worldSetting);
        setActiveTheme(getTheme(activeBook.coverStyle));
        setTempCoverImage(activeBook.coverImage || '');
        setSelectedCollaborators(new Set(activeBook.collaboratorIds));
        setTempProtagonists(activeBook.protagonists);
        const wordRange = novelWordRange(activeBook);
        setTempWordMin(String(wordRange.min));
        setTempWordMax(String(wordRange.max));
        setView('settings');
        trackEvent('打开小说设定页');
    };

    const handleSaveSettings = async () => {
        if (!activeBook) return;
        const updated = {
            ...activeBook,
            title: tempTitle, subtitle: tempSubtitle, summary: tempSummary,
            worldSetting: tempWorld, coverStyle: activeTheme.id, coverImage: tempCoverImage,
            collaboratorIds: Array.from(selectedCollaborators), protagonists: tempProtagonists,
            segments: activeBook.segments,
            generationWordRange: novelWordRange({ generationWordRange: { min: Number(tempWordMin), max: Number(tempWordMax) } }),
            lastActiveAt: Date.now()
        };
        await updateNovel(activeBook.id, updated);
        setActiveBook(updated);
        setView('write');
        addToast('设定已更新，内容完好', 'success');
    };

    const resetTempState = () => {
        setTempTitle(''); setTempSubtitle(''); setTempSummary(''); setTempWorld(''); setSelectedCollaborators(new Set()); setTempProtagonists([]); setTempCoverImage(''); setCoverInputUrl('');
        setTempWordMin(String(DEFAULT_NOVEL_WORD_RANGE.min)); setTempWordMax(String(DEFAULT_NOVEL_WORD_RANGE.max));
    };

    const handleDeleteBook = async (id: string) => {
        const confirmed = await requestConfirm({
            title: '删除这本书稿？',
            message: '删除后无法恢复。',
            confirmText: '删除',
            variant: 'danger',
        });
        if (!confirmed) return;
        deleteNovel(id);
        if (activeBook?.id === id) setView('shelf');
        addToast('已删除', 'success');
        trackEvent('删除一本书稿');
    };

    // --- Cover Image Logic ---
    const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            try {
                const base64 = await processImage(file, { maxWidth: 800, quality: 0.8 });
                setTempCoverImage(base64);
                trackEvent('上传书稿封面图');
            } catch (e) { addToast('图片处理失败', 'error'); }
        }
    };

    const handleCoverUrlBlur = () => { if (coverInputUrl) setTempCoverImage(coverInputUrl); };

    // --- Protagonist Management ---
    const openProtagonistEdit = (p?: NovelProtagonist) => {
        setEditingProtagonist(p || { id: `proto-${Date.now()}`, name: '', role: '主角', description: '' });
        setIsProtagonistModalOpen(true);
    };

    const saveProtagonist = () => {
        if (!editingProtagonist || !editingProtagonist.name.trim()) { addToast('角色名不能为空', 'error'); return; }
        setTempProtagonists(prev => {
            const exists = prev.find(p => p.id === editingProtagonist.id);
            return exists ? prev.map(p => p.id === editingProtagonist.id ? editingProtagonist : p) : [...prev, editingProtagonist];
        });
        setIsProtagonistModalOpen(false);
        setEditingProtagonist(null);
        trackEvent('保存一个剧中人');
    };

    const handleImportProtagonist = (p: {name: string, role?: string, description: string}) => {
        const newP: NovelProtagonist = { id: `proto-${Date.now()}-${Math.random()}`, name: p.name, role: p.role || '主角', description: p.description || '' };
        setTempProtagonists(prev => [...prev, newP]);
        setIsProtoImportOpen(false);
        addToast(`已导入角色: ${p.name}`, 'success');
        trackEvent('导入一个剧中人', { source: importTab });
    };

    const importWorldbook = (wb: any) => {
        const textToAppend = `\n\n【${wb.title}】\n${wb.content}`;
        setTempWorld(prev => (prev + textToAppend).trim());
        setIsWorldbookModalOpen(false);
        addToast(`已导入设定: ${wb.title}`, 'success');
        trackEvent('导入一条世界书设定');
    };

    const ProtagonistCard = ({ p, onDelete, onClick }: { p: NovelProtagonist, onDelete?: () => void, onClick?: () => void }) => (
        <div onClick={onClick} className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm relative group cursor-pointer hover:border-slate-400 transition-colors">
            <div className="font-bold text-slate-800 text-sm flex justify-between"><span>{p.name}</span><span className="text-[10px] bg-slate-100 px-1.5 rounded text-slate-500 font-normal">{p.role}</span></div>
            <div className="text-xs text-slate-500 mt-1 line-clamp-2">{p.description || "暂无描述"}</div>
            {onDelete && <button onClick={(e) => { e.stopPropagation(); onDelete(); }} aria-label="删除" className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center text-slate-400 hover:text-red-500 transition-colors">×</button>}
        </div>
    );

    // --- Renderers ---

    if (view === 'app-settings') {
        const settings = novelSettings || DEFAULT_NOVEL_APP_SETTINGS;
        const toggleWorldbook = (id: string) => {
            const next = settings.worldbookIds.includes(id) ? settings.worldbookIds.filter(item => item !== id) : [...settings.worldbookIds, id];
            void updateNovelSettings({ worldbookIds: next });
        };
        return <div className="h-full w-full bg-slate-50 flex flex-col font-sans">
            <div className="shrink-0 border-b border-slate-100 bg-white" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex items-center gap-3 px-4 py-3"><button type="button" onClick={() => setView('shelf')} className="grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-600"><ArrowLeft size={19} /></button><h1 className="font-black text-xl text-slate-800">晋江文学城设置</h1></div>
            </div>
            <div className="flex-1 space-y-6 overflow-y-auto p-5 pb-24 no-scrollbar">
                <section className="rounded-3xl bg-white p-4 shadow-sm"><h2 className="text-sm font-bold text-slate-800">世界书选择</h2><p className="mt-1 text-xs leading-relaxed text-slate-500">选中的世界书会作为读书讨论和创作的默认背景；没选时不影响书籍里已有的世界观设定。</p><div className="mt-3 grid grid-cols-1 gap-2">{worldbooks.length ? worldbooks.map(wb => <label key={wb.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 text-sm text-slate-700"><input type="checkbox" checked={settings.worldbookIds.includes(wb.id)} onChange={() => toggleWorldbook(wb.id)} /><span className="min-w-0 flex-1 truncate">{wb.title || '未命名世界书'}</span></label>) : <p className="text-xs text-slate-400">还没有世界书。</p>}</div></section>
                <section className="rounded-3xl bg-white p-4 shadow-sm"><h2 className="text-sm font-bold text-slate-800">读书 / 创作专属 API</h2><p className="mt-1 text-xs leading-relaxed text-slate-500">可以分别选择已有 API 预设；留空时使用全局聊天 API。API 密钥不会随书籍导出。</p>
                    <label className="mt-3 block text-xs font-medium text-slate-600">读书 API<select aria-label="读书 API" value={settings.readApiPresetId} onChange={event => void updateNovelSettings({ readApiPresetId: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"><option value="">使用全局聊天 API</option>{apiPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name} · {preset.config.model}</option>)}</select></label>
                    <label className="mt-3 block text-xs font-medium text-slate-600">创作 API<select aria-label="创作 API" value={settings.writeApiPresetId} onChange={event => void updateNovelSettings({ writeApiPresetId: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"><option value="">使用全局聊天 API</option>{apiPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name} · {preset.config.model}</option>)}</select></label>
                    <p className="mt-2 text-[11px] text-slate-400">当前：读书 {settings.readApiPresetId ? apiPresets.find(p => p.id === settings.readApiPresetId)?.name || '预设已删除（回退全局）' : '全局'}；创作 {settings.writeApiPresetId ? apiPresets.find(p => p.id === settings.writeApiPresetId)?.name || '预设已删除（回退全局）' : '全局'}</p>
                </section>
                <section className="rounded-3xl bg-white p-4 shadow-sm"><h2 className="text-sm font-bold text-slate-800">书架分类</h2><p className="mt-1 text-xs text-slate-500">分类名称可修改；删除分类不会删除书籍。</p><div className="mt-3 space-y-2">{settings.categories.map(category => <div key={category.id} className="flex items-center gap-2"><input aria-label="分类名称" value={category.name} maxLength={20} onChange={event => void updateNovelSettings({ categories: settings.categories.map(item => item.id === category.id ? { ...item, name: event.target.value } : item) })} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm" /><button type="button" aria-label={`删除分类${category.name}`} onClick={() => { const categories = settings.categories.filter(item => item.id !== category.id); const bookCategories = Object.fromEntries(Object.entries(settings.bookCategories).filter(([, value]) => value !== category.id)); void updateNovelSettings({ categories, bookCategories }); }} className="min-h-11 rounded-xl bg-rose-50 px-3 text-xs text-rose-600">删除</button></div>)}{!settings.categories.length && <p className="text-xs text-slate-400">还没有自定义分类，可在书架上添加。</p>}</div></section>
            </div>
        </div>;
    }

    // 4. Character Library View
    if (view === 'library') {
        return (
            <div className="h-full w-full bg-slate-50 flex flex-col font-sans">
                <div className="bg-white/80 backdrop-blur-md border-b border-slate-200 shrink-0 sticky top-0 z-20" style={{ paddingTop: 'var(--chrome-top)' }}>
                    <div className="flex items-center px-6 py-3">
                    <div className="flex justify-between items-center w-full">
                        <BackButton onClick={() => setView('shelf')} className="text-slate-600" />
                        <span className="font-bold text-slate-800 text-lg tracking-wide">角色库</span>
                        <div className="w-8"></div>
                    </div>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-8 no-scrollbar">
                    <section>
                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2"><Robot size={14} /> 系统角色 (AI Collaborators)</h3>
                        {/* 分组筛选（没建分组时不渲染） */}
                        <CharacterGroupFilterBar characters={characters} groups={characterGroups} value={libraryGroupId} onChange={setLibraryGroupId} className="mb-4" />
                        <div className="grid grid-cols-2 gap-4">
                            {filterCharactersByGroup(characters, characterGroups, libraryGroupId).map(c => (
                                <div key={c.id} onClick={() => { setLibraryPersonaChar(c); setShowPersonaModal(true); }} className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-col items-center gap-3 cursor-pointer hover:shadow-md transition-all active:scale-95">
                                    <TokenImg value={c.avatar} className="w-16 h-16 rounded-full object-cover border-2 border-slate-50" />
                                    <div className="text-center"><div className="font-bold text-slate-700 text-sm">{c.name}</div><div className="text-[10px] text-slate-400 mt-1 px-2 py-0.5 bg-slate-50 rounded-full">共创者</div></div>
                                </div>
                            ))}
                        </div>
                    </section>
                    <section>
                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2"><MaskHappy size={14} /> 历史剧中人 (From History)</h3>
                        {historyProtagonists.length === 0 ? <div className="text-center py-8 text-slate-400 text-xs">暂无历史角色数据</div> : <div className="grid grid-cols-1 gap-3">{historyProtagonists.map((p, idx) => (<div key={idx} className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm"><div className="flex justify-between items-start mb-2"><span className="font-bold text-slate-800">{p.name}</span><span className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded border border-indigo-100">{p.role}</span></div><p className="text-xs text-slate-500 leading-relaxed line-clamp-3">{p.description || "暂无描述"}</p></div>))}</div>}
                    </section>
                </div>

                <Modal isOpen={showPersonaModal} title={libraryChar?.name || '角色风格'} onClose={closePersonaModal} footer={
                    isEditingPersona ? (<>
                        <button onClick={() => setIsEditingPersona(false)} className="flex-1 py-3 bg-slate-100 text-slate-500 font-bold rounded-2xl active:scale-95 transition-transform">取消</button>
                        <button onClick={savePersonaDraft} className="flex-1 py-3 bg-slate-800 text-white font-bold rounded-2xl active:scale-95 transition-transform">保存</button>
                    </>) : (<>
                        <button onClick={startEditPersona} className="flex-1 py-3 bg-indigo-50 text-indigo-600 font-bold rounded-2xl active:scale-95 transition-transform">编辑档案</button>
                        <button onClick={closePersonaModal} className="flex-1 py-3 bg-slate-100 text-slate-500 font-bold rounded-2xl active:scale-95 transition-transform">关闭</button>
                    </>)
                }>
                    <div className="max-h-[60vh] overflow-y-auto space-y-4 p-1">
                        {libraryChar ? (
                            isEditingPersona ? (
                                <div className="space-y-2">
                                    <textarea value={personaDraft} onChange={e => setPersonaDraft(e.target.value)} className="w-full h-64 bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm leading-relaxed resize-none outline-none focus:border-slate-400 font-mono" />
                                    <button onClick={() => { setPersonaDraft(analyzeWriterPersonaSimple(libraryChar)); trackEvent('重置创作档案为自动分析'); }} className="text-xs text-slate-400 underline">重置为自动分析</button>
                                </div>
                            ) : (
                                (() => {
                                    const rawPersona = libraryChar.writerPersona || analyzeWriterPersonaSimple(libraryChar);
                                    const sections = parsePersonaMarkdown(rawPersona);
                                    // 手写的档案可能没有「标题: 内容」结构，拆不出分区时照原文显示
                                    return sections.length > 0
                                        ? <div className="space-y-3"><PersonaSections sections={sections} /></div>
                                        : <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">{rawPersona}</div>;
                                })()
                            )
                        ) : null}
                    </div>
                </Modal>
            </div>
        );
    }

    // 1. Shelf View
    if (view === 'shelf') {
        const settings = novelSettings || DEFAULT_NOVEL_APP_SETTINGS;
        const categories = settings.categories;
        const visibleNovels = novels.filter(book => shelfCategory === 'all'
            || (shelfCategory === '__none__' ? !settings.bookCategories[`novel:${book.id}`] : settings.bookCategories[`novel:${book.id}`] === shelfCategory));
        const addCategory = () => {
            const name = categoryNameDraft.trim();
            if (!name) return;
            const id = `category-${Date.now()}`;
            void updateNovelSettings({ categories: [...categories, { id, name: name.slice(0, 20) }] });
            setCategoryNameDraft('');
        };
        return (
            <div className="h-full w-full bg-slate-50 flex flex-col font-sans relative">
                {confirmDialog}
                <div className="bg-white/80 backdrop-blur-md z-20 shrink-0 border-b border-slate-100" style={{ paddingTop: 'var(--chrome-top)' }}>
                    <div className="flex items-center justify-between px-4 py-3">
                        <BackButton onClick={closeApp} className="text-slate-600" />
                        <span className="font-black text-2xl text-slate-800 tracking-tight">晋江文学城</span>
                        <div className="flex gap-1.5">
                            <button aria-label="晋江文学城设置" onClick={() => setView('app-settings')} className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white text-slate-600"><GearSix size={19} /></button>
                            <button aria-label="打开角色库" onClick={() => { setView('library'); trackEvent('打开角色库'); }} className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white text-slate-600"><Robot size={19} /></button>
                            {shelfTab === 'write' && <button aria-label="新建书稿" onClick={() => { setView('create'); resetTempState(); trackEvent('打开新建书稿页'); }} className="grid h-10 w-10 place-items-center rounded-full bg-slate-900 text-white"><Plus size={20} /></button>}
                        </div>
                    </div>
                    <div className="flex gap-2 px-4 pb-3">
                        <button type="button" onClick={() => setShelfTab('write')} className={`min-h-11 flex-1 rounded-xl text-sm font-semibold ${shelfTab === 'write' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}>创作</button>
                        <button type="button" onClick={() => setShelfTab('read')} className={`min-h-11 flex-1 rounded-xl text-sm font-semibold ${shelfTab === 'read' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}>读书</button>
                    </div>
                </div>
                {shelfTab === 'read' ? <div className="flex-1 overflow-y-auto p-5 pb-24 no-scrollbar">
                    <NovelReadingPanel
                        books={readingBooks} settings={settings} apiConfig={readApi} characters={characters} worldbooks={worldbooks} userProfile={userProfile} addToast={addToast}
                        onBooksChange={updateReadingBooks} onSettingsChange={patch => { void updateNovelSettings(patch); }} onOpenSettings={() => setView('app-settings')} onShareToChat={book => { void shareReadingBook(book); }}
                    />
                </div> : <>
                    <div className="border-b border-slate-100 bg-white px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <button type="button" aria-label={settings.viewMode === 'grid' ? '切换列表查看' : '切换网格查看'} onClick={() => { const next = settings.viewMode === 'grid' ? 'list' : 'grid'; setShelfViewMode(next); void updateNovelSettings({ viewMode: next }); }} className="flex min-h-10 items-center gap-1 rounded-xl bg-slate-100 px-3 text-xs text-slate-600">{settings.viewMode === 'grid' ? <List size={15} /> : <GridFour size={15} />}{settings.viewMode === 'grid' ? '列表' : '网格'}</button>
                            <button type="button" onClick={() => setShelfCategory('all')} className={`min-h-10 rounded-xl px-3 text-xs ${shelfCategory === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}>全部</button>
                            {categories.map(category => <button key={category.id} type="button" onClick={() => setShelfCategory(category.id)} className={`min-h-10 rounded-xl px-3 text-xs ${shelfCategory === category.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}>{category.name}</button>)}
                            <button type="button" onClick={() => setShelfCategory('__none__')} className={`min-h-10 rounded-xl px-3 text-xs ${shelfCategory === '__none__' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}>未分类</button>
                        </div>
                        <div className="mt-2 flex gap-2">
                            <input aria-label="新分类名称" value={categoryNameDraft} maxLength={20} onChange={event => setCategoryNameDraft(event.target.value)} placeholder="新分类名称" className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-slate-400" />
                            <button type="button" onClick={addCategory} className="min-h-10 rounded-xl bg-slate-200 px-3 text-xs text-slate-700">添加分类</button>
                        </div>
                    </div>
                    <div className={`flex-1 overflow-y-auto p-5 pb-24 no-scrollbar ${shelfViewMode === 'list' ? 'space-y-3' : 'grid grid-cols-2 gap-5'}`}>
                        {visibleNovels.map(book => {
                            const style = getTheme(book.coverStyle);
                            const wordCount = book.segments.reduce((acc, seg) => acc + (seg.type === 'story' ? seg.content.length : 0), 0);
                            const bgStyle = book.coverImage ? { backgroundImage: `url(${book.coverImage})`, backgroundSize: 'cover', backgroundPosition: 'center' } : {};
                            return (
                                <div key={book.id} onClick={() => { setActiveBook(book); setView('write'); trackEvent('打开书稿写作页'); }} className={`group relative bg-white rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden border border-slate-100 cursor-pointer flex flex-col ${shelfViewMode === 'list' ? 'min-h-0 flex-row' : 'aspect-auto min-h-[14rem]'}`}>
                                    <div className={`${shelfViewMode === 'list' ? 'h-24 w-24 shrink-0' : 'h-28 shrink-0'} ${style.bg} relative p-4 flex flex-col justify-end`} style={bgStyle}>
                                        <div className={`absolute inset-0 ${book.coverImage ? 'bg-black/30' : ''}`}></div>
                                        <div className="relative z-10"><h3 className={`font-bold text-lg leading-tight line-clamp-2 ${book.coverImage ? 'text-white drop-shadow-md' : style.text}`}>{book.title}</h3>{book.subtitle && <p className={`text-[10px] font-bold opacity-80 uppercase tracking-wide truncate ${book.coverImage ? 'text-white' : style.text}`}>{book.subtitle}</p>}</div>
                                    </div>
                                    <div className="p-4 flex-1 flex flex-col justify-between">
                                        <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed mb-3">{book.summary || '暂无简介...'}</p>
                                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-50"><div className="flex -space-x-2">{characters.filter(c => book.collaboratorIds.includes(c.id)).map(c => (<TokenImg key={c.id} value={c.avatar} className="w-6 h-6 rounded-full border-2 border-white object-cover" />))}</div><div className="flex items-center gap-1"><span className="text-[10px] text-slate-400 font-mono">{(wordCount/1000).toFixed(1)}k 字</span><button type="button" onClick={e => { e.stopPropagation(); setActiveBook(book); setView('read'); }} className="min-h-9 rounded-lg bg-slate-800 px-2 text-xs font-bold text-white" aria-label={`阅读《${book.title}》`}>阅读</button></div></div>
                                        <select aria-label={`${book.title}分类`} value={settings.bookCategories[`novel:${book.id}`] || ''} onClick={event => event.stopPropagation()} onChange={event => { void updateNovelSettings({ bookCategories: { ...settings.bookCategories, [`novel:${book.id}`]: event.target.value } }); }} className="mt-2 min-h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-600"><option value="">未分类</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
                                    </div>
                                    <button onClick={(e) => { e.stopPropagation(); handleDeleteBook(book.id); }} aria-label="删除" className="absolute right-2 top-2 h-6 w-6 flex items-center justify-center rounded-full bg-white/70 text-xs text-slate-500 backdrop-blur transition-colors hover:text-red-500">×</button>
                                </div>
                            );
                        })}
                        {visibleNovels.length === 0 && <div className="col-span-2 flex h-64 flex-col items-center justify-center gap-3"><PenNib size={48} className="text-slate-300" /><span className="text-sm text-slate-500">{novels.length ? '这个分类还没有书稿' : '还没有书稿'}</span><span className="text-xs text-slate-400">和角色轮流执笔，一起写一本小说</span></div>}
                    </div>
                </>}
            </div>
        );
    }

    // 2. Create / Settings View
    if (view === 'create' || view === 'settings') {
        return (
            <div className="h-full w-full bg-slate-50 flex flex-col font-sans relative">
                <div className="bg-white border-b border-slate-200 shrink-0 sticky top-0 z-20" style={{ paddingTop: 'var(--chrome-top)' }}>
                    <div className="h-16 flex items-center justify-between px-4">
                    <button onClick={() => setView(view === 'create' ? 'shelf' : 'write')} className="text-slate-500 text-sm">取消</button>
                    <span className="font-bold text-slate-800">{view === 'create' ? '新建书稿' : '小说设定'}</span>
                    <button onClick={view === 'create' ? handleCreateBook : handleSaveSettings} className="bg-slate-800 text-white px-4 py-1.5 rounded-full text-xs font-bold shadow-md active:scale-95 transition-transform">保存</button>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-6 space-y-8 pb-20">
                    <section className="space-y-4">
                        <input value={tempTitle} onChange={e => setTempTitle(e.target.value)} placeholder="书名" className="w-full text-2xl font-bold bg-transparent border-b border-slate-200 py-2 outline-none focus:border-slate-800 font-serif" />
                        <input value={tempSubtitle} onChange={e => setTempSubtitle(e.target.value)} placeholder="卷名/副标题" className="w-full text-sm font-bold bg-transparent border-b border-slate-200 py-2 outline-none focus:border-slate-800 text-slate-600" />
                        <textarea value={tempSummary} onChange={e => setTempSummary(e.target.value)} placeholder="一句话简介..." className="w-full h-20 bg-slate-100 rounded-xl p-3 text-sm resize-none outline-none" />
                        <div>
                            <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">内页风格</label>
                            <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">{NOVEL_THEMES.map(t => (<button key={t.id} onClick={() => setActiveTheme(t)} className={`w-12 h-16 rounded-md shadow-sm border-2 shrink-0 ${t.bg} ${activeTheme.id === t.id ? 'border-slate-800 scale-105' : 'border-transparent'}`}></button>))}</div>
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-400 uppercase mb-2 block">自定义封面</label>
                            <div className="flex gap-3 items-center">
                                <div onClick={() => fileInputRef.current?.click()} className="w-16 h-24 bg-slate-100 rounded-md border-2 border-dashed border-slate-300 flex items-center justify-center cursor-pointer hover:border-slate-500 relative overflow-hidden">{tempCoverImage ? <img src={tempCoverImage} className="w-full h-full object-cover" /> : <span className="text-xs text-slate-400">+</span>}<input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleCoverUpload} /></div>
                                <div className="flex-1 space-y-2"><input value={coverInputUrl} onChange={e => setCoverInputUrl(e.target.value)} onBlur={handleCoverUrlBlur} placeholder="粘贴图片链接..." className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-400" />{tempCoverImage && <button onClick={() => { setTempCoverImage(''); setCoverInputUrl(''); }} className="text-xs text-red-400 underline">清除封面</button>}</div>
                            </div>
                        </div>
                    </section>
                    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                        <div>
                            <label className="text-xs font-bold text-slate-500 block">每次 AI 生成正文的字数范围</label>
                            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">只约束 AI 生成的正文，不包含“仅指令”消息、角色吐槽和深度分析；每本书单独保存。</p>
                        </div>
                        <div className="flex items-end gap-2">
                            <label className="flex-1 text-[10px] font-bold text-slate-400">最少<input aria-label="每次生成的最少字数" type="number" min={50} max={3000} value={tempWordMin} onChange={e => setTempWordMin(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 outline-none focus:border-slate-400" /></label>
                            <span className="pb-2 text-slate-300">–</span>
                            <label className="flex-1 text-[10px] font-bold text-slate-400">最多<input aria-label="每次生成的最多字数" type="number" min={50} max={3000} value={tempWordMax} onChange={e => setTempWordMax(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 outline-none focus:border-slate-400" /></label>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {[[300, 600], [400, 800], [600, 1000], [1000, 1500], [1500, 2500]].map(([min, max]) => (
                                <button key={`${min}-${max}`} type="button" onClick={() => { setTempWordMin(String(min)); setTempWordMax(String(max)); }} className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${Number(tempWordMin) === min && Number(tempWordMax) === max ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-200 bg-white text-slate-500'}`}>{min}–{max}字</button>
                            ))}
                        </div>
                    </section>
                    <section className="space-y-4">
                        <div className="flex justify-between items-center"><label className="text-xs font-bold text-slate-400 uppercase block">世界观设定</label><button onClick={() => { setIsWorldbookModalOpen(true); trackEvent('打开导入世界书弹窗'); }} className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-1 rounded font-bold hover:bg-indigo-100 flex items-center gap-1"><Books size={12} /> 导入世界书</button></div>
                        <textarea value={tempWorld} onChange={e => setTempWorld(e.target.value)} placeholder="世界观设定..." className="w-full h-32 bg-white border border-slate-200 rounded-xl p-3 text-sm resize-none outline-none focus:border-slate-400" />
                    </section>
                    <section className="space-y-4">
                        <label className="text-xs font-bold text-slate-400 uppercase block">共创者</label>
                        {/* 分组筛选（没建分组时不渲染）：只影响可选项的显示，不影响已勾选共创者 */}
                        <CharacterGroupFilterBar characters={characters} groups={characterGroups} value={collabGroupId} onChange={setCollabGroupId} />
                        <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">{filterCharactersByGroup(characters, characterGroups, collabGroupId).map(c => (<div key={c.id} onClick={() => { const s = new Set(selectedCollaborators); if(s.has(c.id)) s.delete(c.id); else s.add(c.id); setSelectedCollaborators(s); }} className={`flex flex-col items-center gap-2 cursor-pointer transition-opacity ${selectedCollaborators.has(c.id) ? 'opacity-100' : 'opacity-50 grayscale'}`}><TokenImg value={c.avatar} className="w-12 h-12 rounded-full object-cover shadow-sm" /><span className="text-[10px] font-bold text-slate-600">{c.name}</span></div>))}</div>
                    </section>
                    <section className="space-y-4">
                        <div className="flex justify-between items-center"><label className="text-xs font-bold text-slate-400 uppercase">剧中人</label><div className="flex gap-2"><button onClick={() => { setIsProtoImportOpen(true); trackEvent('打开导入剧中人弹窗'); }} className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-1 rounded font-bold hover:bg-indigo-100 border border-indigo-100 flex items-center gap-1"><FolderOpen size={12} /> 导入</button><button onClick={() => openProtagonistEdit()} className="text-[10px] bg-slate-100 px-2 py-1 rounded text-slate-600 hover:bg-slate-200 transition-colors">+ 添加</button></div></div>
                        <div className="grid grid-cols-2 gap-3">{tempProtagonists.map((p, idx) => (<ProtagonistCard key={p.id} p={p} onClick={() => openProtagonistEdit(p)} onDelete={() => setTempProtagonists(tempProtagonists.filter((_, i) => i !== idx))} />))}</div>
                    </section>
                </div>
                <Modal isOpen={isProtagonistModalOpen} title="编辑角色" onClose={() => setIsProtagonistModalOpen(false)} footer={<button onClick={saveProtagonist} className="w-full py-3 bg-slate-800 text-white font-bold rounded-2xl">保存</button>}>{editingProtagonist && (<div className="space-y-4"><div><label className="text-xs font-bold text-slate-400 uppercase block mb-1">姓名</label><input value={editingProtagonist.name} onChange={e => setEditingProtagonist({...editingProtagonist, name: e.target.value})} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold" /></div><div><label className="text-xs font-bold text-slate-400 uppercase block mb-1">定位</label><input value={editingProtagonist.role} onChange={e => setEditingProtagonist({...editingProtagonist, role: e.target.value})} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm" placeholder="主角 / 反派" /></div><div><label className="text-xs font-bold text-slate-400 uppercase block mb-1">设定</label><textarea value={editingProtagonist.description} onChange={e => setEditingProtagonist({...editingProtagonist, description: e.target.value})} className="w-full h-32 bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm resize-none leading-relaxed" /></div></div>)}</Modal>
                <Modal isOpen={isProtoImportOpen} title="导入角色" onClose={() => setIsProtoImportOpen(false)}><div className="flex p-1 bg-slate-100 rounded-xl mb-3"><button onClick={() => setImportTab('system')} className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${importTab === 'system' ? 'bg-white shadow text-indigo-600' : 'text-slate-400'}`}>系统角色 (AI)</button><button onClick={() => setImportTab('history')} className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${importTab === 'history' ? 'bg-white shadow text-indigo-600' : 'text-slate-400'}`}>历史角色</button></div><div className="max-h-[50vh] overflow-y-auto no-scrollbar space-y-3 p-1">{importTab === 'system' && characters.map(c => (<button key={c.id} onClick={() => handleImportProtagonist({name: c.name, role: '客串', description: c.description})} className="w-full flex items-center gap-3 p-3 bg-white border border-slate-100 rounded-xl hover:border-indigo-200 shadow-sm active:scale-95 transition-all text-left"><TokenImg value={c.avatar} className="w-8 h-8 rounded-full object-cover" /><div className="flex-1 min-w-0"><div className="font-bold text-sm text-slate-700">{c.name}</div><div className="text-[10px] text-slate-400 truncate">{c.description}</div></div></button>))}{importTab === 'history' && historyProtagonists.map((p, idx) => (<button key={`hist-${idx}`} onClick={() => handleImportProtagonist(p)} className="w-full flex items-center gap-3 p-3 bg-white border border-slate-100 rounded-xl hover:border-indigo-200 shadow-sm active:scale-95 transition-all text-left"><div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-500 border border-slate-200">{p.name[0]}</div><div className="flex-1 min-w-0"><div className="font-bold text-sm text-slate-700">{p.name}</div><div className="text-[10px] text-slate-400 truncate">{p.role} - {p.description || "无描述"}</div></div></button>))}</div></Modal>
                <Modal isOpen={isWorldbookModalOpen} title="导入世界书设定" onClose={() => setIsWorldbookModalOpen(false)}><div className="max-h-[50vh] overflow-y-auto no-scrollbar space-y-2 p-1">{worldbooks.map(wb => (<button key={wb.id} onClick={() => importWorldbook(wb)} className="w-full text-left p-3 rounded-xl border border-slate-100 hover:border-indigo-300 bg-white shadow-sm active:scale-95 transition-all"><div className="font-bold text-slate-700 text-sm">{wb.title}</div><div className="text-[10px] text-slate-400 mt-1">{wb.category || '未分类'}</div></button>))}</div></Modal>
            </div>
        );
    }

    // 阅读使用同一本书稿；从小说返回写作页，旧书稿不需要迁移。
    if (view === 'read' && activeBook) {
        const currentBook = novels.find(book => book.id === activeBook.id) || activeBook;
        return <NovelReader book={currentBook} onBack={() => setView('shelf')} onWrite={() => setView('write')} onEdit={() => { handleEditBookSettings(); }} />;
    }

    // 3. Writing View (Delegated)
    if (view === 'write' && activeBook) {
        return (
            <NovelWriter 
                activeBook={activeBook}
                updateNovel={updateNovel}
                characters={characters}
                userProfile={userProfile}
                apiConfig={writeApi}
                worldbookContext={selectedWorldbookText(novelSettings?.worldbookIds || [])}
                onBack={() => setView('shelf')}
                updateCharacter={updateCharacter}
                collaborators={collaborators}
                targetCharId={targetCharId}
                setTargetCharId={setTargetCharId}
                onOpenSettings={handleEditBookSettings}
            />
        );
    }

    return null;
};

export default NovelApp;
import { useAppShortcut } from '../utils/appShortcutLaunch';
import { AppID as ShortcutAppID } from '../types';
