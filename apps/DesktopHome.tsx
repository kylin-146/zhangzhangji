import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppID } from '../types';
import { INSTALLED_APPS, DOCK_APPS, Icons, DEV_ONLY_APP_IDS, LAUNCHER_HIDDEN_APP_IDS } from '../constants';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { AppIconView, iconAppearance } from '../components/os/AppIcon';
import TokenImg from '../components/os/TokenImg';
import { useReducedBlur } from '../utils/blurPolicy';
import { processImageToBlob } from '../utils/file';
import { putImageBlob } from '../utils/blobRef';
import { resolveCompanionPortrait } from '../utils/companionAvatar';
import {
    createDefaultDesktopHomeConfig,
    createDesktopHomePage,
    desktopHomeId,
    isEmptyDesktopHomePage,
    loadDesktopHomeConfig,
    removeDesktopHomePage,
    saveDesktopHomeConfig,
    type DesktopHomeButton,
    type DesktopHomeConfig,
    type DesktopHomeFolder,
    type DesktopHomePage,
    type DesktopHomeSprite,
} from '../utils/desktopHomeConfig';
import { Check, ImageSquare, MagnifyingGlass, PencilSimple, Plus, Trash, User, X } from '@phosphor-icons/react';

const GAME_HALL_DESKTOP_MIGRATION_KEY = 'desktop_home_game_hall_v1';
const HOSPITAL_BROWSER_DESKTOP_MIGRATION_KEY = 'desktop_home_hospital_browser_v1';
const DESKTOP_HOME_PAGE_KEY = 'desktop_home_last_page_v1';
const readDesktopHomePage = () => {
    try {
        const value = Number(localStorage.getItem(DESKTOP_HOME_PAGE_KEY));
        return Number.isInteger(value) && value >= 0 ? value : 0;
    } catch { return 0; }
};
const writeDesktopHomePage = (index: number) => {
    try { localStorage.setItem(DESKTOP_HOME_PAGE_KEY, String(Math.max(0, index))); } catch { /* 本机状态不可用时只保留内存页号 */ }
};
type PickerKind = 'apps' | 'sprites';
type SelectedItem = { type: 'app' | 'sprite' | 'folder'; id: string } | null;
type MergeTarget = { type: 'app' | 'folder'; id: string; x: number; y: number };
type DragState = {
    type: 'app' | 'sprite' | 'folder';
    id: string;
    appId?: string;
    pageId: string;
    pointerId: number;
    rect: DOMRect;
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    mergeTargets?: MergeTarget[];
};

const MERGE_DISTANCE_PX = 48;

const ButtonIcon: React.FC<{ appId: string; className?: string }> = ({ appId, className = 'h-6 w-6' }) => {
    const app = INSTALLED_APPS.find(item => item.id === appId);
    const Icon = (app && Icons[app.icon]) || Icons.Settings;
    return <Icon className={className} />;
};

const EditToolButton: React.FC<{ label: string; onClick: () => void; disabled?: boolean; children?: React.ReactNode }> = ({ label, onClick, disabled, children }) => (
    <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="flex min-w-[4.25rem] shrink-0 flex-col items-center gap-1 rounded-2xl px-2 py-1.5 text-[10px] font-medium text-slate-600 active:bg-slate-100 disabled:opacity-35"
    >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-slate-700 shadow-sm">{children}</span>
        {label}
    </button>
);

/**
 * 自由首屏：页面、按键、立绘和背景图都由 IndexedDB 里的 desktop_home_config_v1 驱动。
 * 旧的网格桌面仍可从编辑器切回「经典桌面」。
 */
const DesktopHome: React.FC<{ onSwitchClassic?: () => void }> = ({ onSwitchClassic }) => {
    const { openApp, characters, activeCharacterId, isDataLoaded, theme, customIcons, addToast } = useOS();
    const reducedBlur = useReducedBlur();
    const appearance = useMemo(
        () => iconAppearance(theme, reducedBlur),
        [theme.skin, theme.wallpaper, theme.contentColor, theme.preserveCustomIconOutlines, theme.launcherIconStyles, theme.launcherPlushIcons, reducedBlur],
    );

    const [config, setConfig] = useState<DesktopHomeConfig | null>(null);
    const [pageIndex, setPageIndex] = useState(readDesktopHomePage);
    const pageIndexRef = useRef(pageIndex);
    useEffect(() => { pageIndexRef.current = pageIndex; }, [pageIndex]);
    useEffect(() => () => { writeDesktopHomePage(pageIndexRef.current); }, []);
    const [editing, setEditing] = useState(false);
    const [picker, setPicker] = useState<PickerKind | null>(null);
    const [selected, setSelected] = useState<SelectedItem>(null);
    const [openFolderId, setOpenFolderId] = useState<string | null>(null);
    const [renamingFolder, setRenamingFolder] = useState(false);
    const [mergeDropTarget, setMergeDropTarget] = useState<{ type: 'app' | 'folder'; id: string } | null>(null);
    const [appSearchOpen, setAppSearchOpen] = useState(false);
    const [appSearchQuery, setAppSearchQuery] = useState('');
    const loadedRef = useRef(false);
    const pagerRef = useRef<HTMLDivElement>(null);
    const appSearchInputRef = useRef<HTMLInputElement>(null);
    const appSearchSwipeRef = useRef<{ x: number; y: number } | null>(null);
    const appSearchSwipeOpenedRef = useRef(false);
    const pageRefs = useRef<Record<string, HTMLElement | null>>({});
    const dragRef = useRef<DragState | null>(null);
    const mergeDropRef = useRef<{ type: 'app' | 'folder'; id: string } | null>(null);
    const folderDragMovedRef = useRef(false);
    const touchStartRef = useRef<{ x: number; y: number; pageIndex: number; pagesLength: number } | null>(null);
    const backgroundInputRef = useRef<HTMLInputElement>(null);
    const spriteInputRef = useRef<HTMLInputElement>(null);
    const suppressTapUntilRef = useRef(0);
    const blankLongPressRef = useRef<{ timer: number | null; x: number; y: number } | null>(null);
    const ignoreSavedPageUntilRef = useRef(Date.now() + 700);
    const pageRestoredRef = useRef(false);

    const visibleApps = useMemo(
        () => INSTALLED_APPS.filter(app => !DEV_ONLY_APP_IDS.has(app.id) && !LAUNCHER_HIDDEN_APP_IDS.has(app.id)),
        [],
    );
    const appIds = useMemo(() => visibleApps.map(app => app.id), [visibleApps]);
    const appById = useMemo(() => new Map<string, (typeof INSTALLED_APPS)[number]>(INSTALLED_APPS.map(app => [app.id, app])), []);
    const dockApps = useMemo(() => {
        const order = theme.launcherDockOrder?.length
            ? [...new Set([...theme.launcherDockOrder, ...DOCK_APPS])]
            : [...DOCK_APPS];
        return order.map(id => appById.get(id)).filter((app): app is (typeof INSTALLED_APPS)[number] => !!app);
    }, [theme.launcherDockOrder, appById]);
    const appSearchResults = useMemo(() => {
        const query = appSearchQuery.trim().toLowerCase();
        return query ? visibleApps.filter(app => `${app.name} ${app.id}`.toLowerCase().includes(query)) : visibleApps;
    }, [appSearchQuery, visibleApps]);
    const pages = config?.pages ?? [];
    const currentPage = pages[Math.min(pageIndex, Math.max(0, pages.length - 1))] ?? null;
    const currentPageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
    const openFolder = currentPage?.folders.find(folder => folder.id === openFolderId) ?? null;

    const closeAppSearch = () => {
        setAppSearchOpen(false);
        setAppSearchQuery('');
    };
    const openAppSearch = () => {
        if (editing || picker || appSearchOpen) return;
        setAppSearchQuery('');
        setAppSearchOpen(true);
    };
    const openAppFromSearch = (id: AppID) => {
        closeAppSearch();
        openApp(id);
    };
    const handleAppSearchTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
        if (editing || picker || appSearchOpen) return;
        if ((event.target as HTMLElement).closest('[data-launcher-control], [role="dialog"]')) return;
        if (event.touches.length !== 1) return;
        appSearchSwipeRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const handleAppSearchTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
        const start = appSearchSwipeRef.current;
        if (!start) return;
        if (event.touches.length !== 1) { appSearchSwipeRef.current = null; return; }
        const deltaX = event.touches[0].clientX - start.x;
        const deltaY = event.touches[0].clientY - start.y;
        if (deltaY > 72 && Math.abs(deltaY) > Math.abs(deltaX) * 1.4) {
            appSearchSwipeRef.current = null;
            appSearchSwipeOpenedRef.current = true;
            suppressTapUntilRef.current = Date.now() + 400;
            openAppSearch();
        }
    };
    const handleAppSearchTouchEnd = () => {
        if (appSearchSwipeOpenedRef.current) {
            // 弹层是在手指还没抬起时出现的；阻止这次手指抬起被当成点击落到弹层的应用图标上。
            suppressTapUntilRef.current = Date.now() + 400;
            appSearchSwipeOpenedRef.current = false;
        }
        appSearchSwipeRef.current = null;
    };

    useEffect(() => {
        if (!appSearchOpen) return;
        const timer = window.setTimeout(() => appSearchInputRef.current?.focus(), 80);
        return () => window.clearTimeout(timer);
    }, [appSearchOpen]);

    useLocalBackHandler(() => {
        if (appSearchOpen) { closeAppSearch(); return true; }
        return false;
    }, 35, appSearchOpen);

    useEffect(() => {
        if (!isDataLoaded) return;
        let alive = true;
        (async () => {
            try {
                const stored = await loadDesktopHomeConfig();
                if (!alive) return;
                if (stored) {
                    let next = stored;
                    const hasGameHall = next.pages.some(page => page.buttons.some(button => button.appId === AppID.GameHall));
                    let migrate = false;
                    try { migrate = !localStorage.getItem(GAME_HALL_DESKTOP_MIGRATION_KEY); } catch { /* 存储禁用时跳过迁移 */ }
                    if (!hasGameHall && migrate && next.pages[0]) {
                        const button = { id: desktopHomeId('button'), appId: AppID.GameHall, x: 38, y: 70 };
                        next = {
                            ...next,
                            pages: next.pages.map((page, index) => index === 0
                                ? { ...page, buttons: [...page.buttons, button] }
                                : page),
                            updatedAt: Date.now(),
                        };
                        try {
                            await saveDesktopHomeConfig(next);
                            localStorage.setItem(GAME_HALL_DESKTOP_MIGRATION_KEY, '1');
                        } catch { /* 保存失败时仍展示新布局，下次再试迁移 */ }
                    }
                    // 新版本新增的医院 / 浏览器只补一次：已有用户的自定义首屏不会被整体重置，
                    // 但也不会漏掉这两个新 App；用户之后自己移除也不会被反复塞回来。
                    let migrateNewApps = false;
                    try { migrateNewApps = !localStorage.getItem(HOSPITAL_BROWSER_DESKTOP_MIGRATION_KEY); } catch { /* 存储禁用时跳过迁移 */ }
                    if (migrateNewApps) {
                        const newAppIds = [AppID.Hospital, AppID.Browser].filter(id => appIds.includes(id));
                        const presentIds = new Set(next.pages.flatMap(page => page.buttons.map(button => button.appId)));
                        const missing = newAppIds.filter(id => !presentIds.has(id));
                        if (missing.length) {
                            const firstPage = next.pages[0];
                            const used = firstPage ? firstPage.buttons.map(button => ({ x: button.x, y: button.y })) : [];
                            const candidates = [
                                { x: 14, y: 70 }, { x: 38, y: 70 }, { x: 14, y: 86 }, { x: 38, y: 86 },
                                { x: 62, y: 86 }, { x: 86, y: 70 }, { x: 62, y: 70 }, { x: 86, y: 86 },
                            ];
                            const additions: DesktopHomeButton[] = [];
                            for (const appId of missing) {
                                const spot = candidates.find(candidate => !used.some(usedSpot => Math.abs(usedSpot.x - candidate.x) < 11 && Math.abs(usedSpot.y - candidate.y) < 9));
                                if (!spot) break;
                                additions.push({ id: desktopHomeId('button'), appId, x: spot.x, y: spot.y });
                                used.push(spot);
                            }
                            const remaining = missing.slice(additions.length);
                            if (additions.length) {
                                next = {
                                    ...next,
                                    pages: next.pages.map((page, index) => index === 0 ? { ...page, buttons: [...page.buttons, ...additions] } : page),
                                    updatedAt: Date.now(),
                                };
                            }
                            if (remaining.length) {
                                const newPage = createDesktopHomePage(remaining.map((appId, index) => ({
                                    id: desktopHomeId('button'), appId,
                                    x: [14, 38, 62, 86][index % 4],
                                    y: index < 4 ? 22 : 38,
                                })));
                                next = { ...next, pages: [...next.pages, newPage], updatedAt: Date.now() };
                            }
                            try {
                                await saveDesktopHomeConfig(next);
                                localStorage.setItem(HOSPITAL_BROWSER_DESKTOP_MIGRATION_KEY, '1');
                            } catch { /* 保存失败时仍展示新布局，下次再试迁移 */ }
                        } else {
                            try { localStorage.setItem(HOSPITAL_BROWSER_DESKTOP_MIGRATION_KEY, '1'); } catch { /* ignore */ }
                        }
                    }
                    setConfig(next);
                    loadedRef.current = true;
                    return;
                }
                const characterId = activeCharacterId || characters[0]?.id;
                const seeded = createDefaultDesktopHomeConfig(appIds, characterId);
                if (!alive) return;
                setConfig(seeded);
                await saveDesktopHomeConfig(seeded);
                loadedRef.current = true;
            } catch {
                if (!alive) return;
                const fallback = createDefaultDesktopHomeConfig(appIds, activeCharacterId || characters[0]?.id);
                setConfig(fallback);
                loadedRef.current = true;
                addToast('首屏配置读取失败，已先生成默认布局', 'error');
            }
        })();
        return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isDataLoaded]);

    useEffect(() => {
        if (!config || !loadedRef.current) return;
        const timer = window.setTimeout(() => {
            void saveDesktopHomeConfig(config).catch(() => addToast('首屏保存失败，请检查存储空间', 'error'));
        }, 250);
        return () => window.clearTimeout(timer);
    }, [config, addToast]);

    useEffect(() => {
        if (!pages.length) return;
        if (pageIndex > pages.length - 1) setPageIndex(pages.length - 1);
    }, [pages.length, pageIndex]);

    useEffect(() => {
        setSelected(null);
    }, [pageIndex]);

    const scrollToPage = useCallback((index: number) => {
        const element = pagerRef.current;
        if (!element || !element.clientWidth) return;
        element.scrollTo({ left: element.clientWidth * index, behavior: 'smooth' });
    }, []);

    useLayoutEffect(() => {
        if (!config || !pages.length || pageRestoredRef.current) return;
        pageRestoredRef.current = true;
        const next = Math.min(readDesktopHomePage(), pages.length - 1);
        ignoreSavedPageUntilRef.current = Date.now() + 700;
        pageIndexRef.current = next;
        setPageIndex(next);
        // 直接从已保存的页同步恢复，不能先画出第 1 页再用平滑滚动补过去。
        const element = pagerRef.current;
        if (!element) return;
        let observer: ResizeObserver | null = null;
        const restore = () => {
            if (!element.clientWidth) return false;
            element.style.scrollBehavior = 'auto';
            element.scrollLeft = element.clientWidth * next;
            requestAnimationFrame(() => { element.style.scrollBehavior = ''; });
            return true;
        };
        if (!restore()) {
            if (typeof ResizeObserver !== 'undefined') {
                observer = new ResizeObserver(() => { if (restore()) { observer?.disconnect(); observer = null; } });
                observer.observe(element);
            } else {
                window.setTimeout(() => { restore(); }, 0);
            }
        }
        return () => { observer?.disconnect(); };
    }, [config, pages.length]);

    const mutatePage = useCallback((pageId: string, updater: (page: DesktopHomePage) => DesktopHomePage) => {
        setConfig(previous => previous ? {
            ...previous,
            pages: previous.pages.map(page => page.id === pageId ? updater(page) : page),
            updatedAt: Date.now(),
        } : previous);
    }, []);

    const addPage = useCallback(() => {
        if (!config || config.pages.length >= 12) {
            if (config?.pages.length && config.pages.length >= 12) addToast('最多可以添加 12 个页面', 'info');
            return;
        }
        const newPage = createDesktopHomePage();
        const newIndex = config.pages.length;
        setConfig(previous => previous ? { ...previous, pages: [...previous.pages, newPage], updatedAt: Date.now() } : previous);
        setPageIndex(newIndex);
        pageIndexRef.current = newIndex;
        writeDesktopHomePage(newIndex);
        ignoreSavedPageUntilRef.current = Date.now() + 400;
        setSelected(null);
        setPicker(null);
        window.setTimeout(() => scrollToPage(newIndex), 60);
    }, [addToast, config, scrollToPage]);

    const deleteCurrentPage = useCallback(() => {
        if (!config || !currentPage) return;
        if (config.pages.length <= 1) {
            addToast('至少保留一个桌面页', 'info');
            return;
        }
        const next = removeDesktopHomePage(config, currentPage.id);
        if (!next) {
            addToast('只能删除空页；请先删掉或移走这一页的按键、立绘和背景', 'info');
            return;
        }
        const nextIndex = Math.min(currentPageIndex, next.pages.length - 1);
        setConfig(next);
        setPageIndex(nextIndex);
        pageIndexRef.current = nextIndex;
        writeDesktopHomePage(nextIndex);
        ignoreSavedPageUntilRef.current = Date.now() + 400;
        setSelected(null);
        setPicker(null);
        window.setTimeout(() => scrollToPage(nextIndex), 60);
    }, [addToast, config, currentPage, currentPageIndex, scrollToPage]);

    const handleScroll = () => {
        const element = pagerRef.current;
        if (!element || !element.clientWidth) return;
        const index = Math.round(element.scrollLeft / element.clientWidth);
        if (index >= 0 && index < pages.length) {
            pageIndexRef.current = index;
            setPageIndex(index);
            if (Date.now() >= ignoreSavedPageUntilRef.current) writeDesktopHomePage(index);
        }
    };

    const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
        if (editing || event.touches.length !== 1 || picker) return;
        touchStartRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY, pageIndex, pagesLength: pages.length };
    };

    const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (!start || editing || picker || dragRef.current) return;
        const touch = event.changedTouches[0];
        if (!touch) return;
        const deltaX = touch.clientX - start.x;
        const deltaY = touch.clientY - start.y;
        if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
            suppressTapUntilRef.current = Date.now() + 400;
        }
        if (deltaX < -72 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4
            && start.pageIndex >= Math.max(0, start.pagesLength - 1)
            && pages.length === start.pagesLength) {
            addPage();
        }
    };

    const mergeTargetAt = (drag: DragState, clientX: number, clientY: number) => {
        if (!drag.mergeTargets?.length || !drag.rect.width || !drag.rect.height) return null;
        let best: { type: 'app' | 'folder'; id: string } | null = null;
        let bestDistance = MERGE_DISTANCE_PX;
        for (const target of drag.mergeTargets) {
            const cx = drag.rect.left + target.x / 100 * drag.rect.width;
            const cy = drag.rect.top + target.y / 100 * drag.rect.height;
            const distance = Math.hypot(clientX - cx, clientY - cy);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = { type: target.type, id: target.id };
            }
        }
        return best;
    };

    const setMergeTarget = (next: { type: 'app' | 'folder'; id: string } | null) => {
        if (mergeDropRef.current?.type === next?.type && mergeDropRef.current?.id === next?.id) return;
        mergeDropRef.current = next;
        setMergeDropTarget(next);
    };

    const beginDrag = (type: 'app' | 'sprite' | 'folder', id: string, pageId: string, event: React.PointerEvent<HTMLDivElement>) => {
        if (!editing) return;
        const pageElement = pageRefs.current[pageId];
        const page = config?.pages.find(item => item.id === pageId);
        const item = type === 'app'
            ? page?.buttons.find(button => button.id === id)
            : type === 'sprite'
                ? page?.sprites.find(sprite => sprite.id === id)
                : page?.folders.find(folder => folder.id === id);
        if (!pageElement || !item) return;
        const rect = pageElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const mergeTargets = type === 'app' && page
            ? [
                ...page.buttons.filter(button => button.id !== id).map(button => ({ type: 'app' as const, id: button.id, x: button.x, y: button.y })),
                ...page.folders.map(folder => ({ type: 'folder' as const, id: folder.id, x: folder.x, y: folder.y })),
            ]
            : undefined;
        dragRef.current = {
            type, id, appId: type === 'app' ? (item as DesktopHomeButton).appId : undefined,
            pageId, pointerId: event.pointerId, rect,
            offsetX: event.clientX - (rect.left + item.x / 100 * rect.width),
            offsetY: event.clientY - (rect.top + item.y / 100 * rect.height),
            startX: event.clientX, startY: event.clientY,
            mergeTargets,
        };
        if (type === 'folder') folderDragMovedRef.current = false;
        setMergeTarget(null);
        event.currentTarget.setPointerCapture?.(event.pointerId);
        event.stopPropagation();
        event.preventDefault();
        setSelected({ type, id });
    };

    const clearBlankLongPress = () => {
        const press = blankLongPressRef.current;
        if (press?.timer != null) window.clearTimeout(press.timer);
        blankLongPressRef.current = null;
    };

    const handleBlankPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (editing || picker || appSearchOpen) return;
        const target = event.target as HTMLElement;
        if (target.closest('[data-launcher-item], [data-desktop-sprite], [data-desktop-folder], [data-launcher-control], [role="dialog"], button, a, input, textarea, select')) return;
        clearBlankLongPress();
        const press = { timer: null as number | null, x: event.clientX, y: event.clientY };
        press.timer = window.setTimeout(() => {
            if (blankLongPressRef.current !== press) return;
            blankLongPressRef.current = null;
            suppressTapUntilRef.current = Date.now() + 600;
            setSelected(null);
            setEditing(true);
        }, 520);
        blankLongPressRef.current = press;
    };

    const handleBlankPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const press = blankLongPressRef.current;
        if (!press) return;
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) clearBlankLongPress();
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        handleBlankPointerMove(event);
        const drag = dragRef.current;
        if (!drag) return;
        const x = Math.max(3, Math.min(97, ((event.clientX - drag.rect.left - drag.offsetX) / drag.rect.width) * 100));
        const y = Math.max(3, Math.min(97, ((event.clientY - drag.rect.top - drag.offsetY) / drag.rect.height) * 100));
        if (drag.type === 'folder' && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) folderDragMovedRef.current = true;
        mutatePage(drag.pageId, page => drag.type === 'app'
            ? { ...page, buttons: page.buttons.map(button => button.id === drag.id ? { ...button, x, y } : button) }
            : drag.type === 'sprite'
                ? { ...page, sprites: page.sprites.map(sprite => sprite.id === drag.id ? { ...sprite, x, y } : sprite) }
                : { ...page, folders: page.folders.map(folder => folder.id === drag.id ? { ...folder, x, y } : folder) });
        if (drag.type === 'app') setMergeTarget(mergeTargetAt(drag, event.clientX, event.clientY));
    };

    const handlePointerEnd = (event?: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
        const drag = dragRef.current;
        dragRef.current = null;
        const lastTarget = mergeDropRef.current;
        setMergeTarget(null);
        if (cancelled || !drag || drag.type !== 'app' || !event) return;
        const target = (event.clientX || event.clientY
            ? mergeTargetAt(drag, event.clientX, event.clientY)
            : lastTarget) ?? null;
        if (!target) return;

        setConfig(previous => {
            if (!previous) return previous;
            const page = previous.pages.find(item => item.id === drag.pageId);
            if (!page) return previous;
            const source = page.buttons.find(button => button.id === drag.id);
            if (!source) return previous;
            if (target.type === 'app') {
                const other = page.buttons.find(button => button.id === target.id);
                if (!other) return previous;
                const usedNames = new Set(page.folders.map(folder => folder.name));
                let number = page.folders.length + 1;
                while (usedNames.has(`文件夹 ${number}`)) number += 1;
                const folder: DesktopHomeFolder = {
                    id: desktopHomeId('folder'),
                    name: `文件夹 ${number}`,
                    appIds: [other.appId, source.appId],
                    x: other.x,
                    y: other.y,
                };
                return {
                    ...previous,
                    pages: previous.pages.map(item => item.id === page.id ? {
                        ...item,
                        buttons: item.buttons.filter(button => button.id !== source.id && button.id !== other.id),
                        folders: [...item.folders, folder],
                    } : item),
                    updatedAt: Date.now(),
                };
            }
            const folder = page.folders.find(item => item.id === target.id);
            if (!folder) return previous;
            return {
                ...previous,
                pages: previous.pages.map(item => item.id === page.id ? {
                    ...item,
                    buttons: item.buttons.filter(button => button.id !== source.id),
                    folders: item.folders.map(entry => entry.id === folder.id ? { ...entry, appIds: [...entry.appIds, source.appId] } : entry),
                } : item),
                updatedAt: Date.now(),
            };
        });
        setSelected(null);
        addToast(target.type === 'app' ? '已合成文件夹' : '已移入文件夹', 'success');
    };

    const addAppButton = (appId: string) => {
        if (!currentPage) return;
        const index = currentPage.buttons.length;
        const button: DesktopHomeButton = {
            id: desktopHomeId('button'), appId,
            x: 36 + (index % 3) * 14,
            y: 52 + (Math.floor(index / 3) % 3) * 12,
        };
        mutatePage(currentPage.id, page => ({ ...page, buttons: [...page.buttons, button] }));
        setSelected({ type: 'app', id: button.id });
        setPicker(null);
    };

    const addCharacterSprite = (characterId: string) => {
        if (!currentPage) return;
        const index = currentPage.sprites.length;
        const sprite: DesktopHomeSprite = {
            id: desktopHomeId('sprite'), kind: 'character', characterId,
            x: 62 + (index % 3) * 10,
            y: 68 + (Math.floor(index / 3) % 2) * 10,
            scale: 1.1,
        };
        mutatePage(currentPage.id, page => ({ ...page, sprites: [...page.sprites, sprite] }));
        setSelected({ type: 'sprite', id: sprite.id });
        setPicker(null);
    };

    const addImageSprite = async (file: Blob) => {
        if (!currentPage) return;
        try {
            const blob = await processImageToBlob(file, { maxWidth: 1400, quality: 0.9 });
            const imageRef = await putImageBlob(blob);
            const index = currentPage.sprites.length;
            const sprite: DesktopHomeSprite = {
                id: desktopHomeId('sprite'), kind: 'image', imageRef,
                x: 62 + (index % 3) * 10,
                y: 68 + (Math.floor(index / 3) % 2) * 10,
                scale: 1.1,
            };
            mutatePage(currentPage.id, page => ({ ...page, sprites: [...page.sprites, sprite] }));
            setSelected({ type: 'sprite', id: sprite.id });
            setPicker(null);
            addToast('立绘已添加', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : '立绘导入失败', 'error');
        }
    };

    const handleBackgroundFile = async (file: Blob) => {
        if (!currentPage) return;
        try {
            const blob = await processImageToBlob(file, { maxWidth: 1800, quality: 0.88 });
            const background = await putImageBlob(blob);
            mutatePage(currentPage.id, page => ({ ...page, background }));
            addToast('背景图已添加', 'success');
        } catch (error) {
            addToast(error instanceof Error ? error.message : '背景图导入失败', 'error');
        }
    };

    const removeAppFromFolder = (folderId: string, appIndex: number) => {
        if (!currentPage) return;
        mutatePage(currentPage.id, page => {
            const folder = page.folders.find(item => item.id === folderId);
            if (!folder) return page;
            const appId = folder.appIds[appIndex];
            if (appId === undefined) return page;
            const remaining = folder.appIds.filter((_, index) => index !== appIndex);
            const restored = remaining.length <= 1 ? [...remaining, appId] : [appId];
            const added: DesktopHomeButton[] = restored.map((id, index) => ({
                id: desktopHomeId('button'),
                appId: id,
                x: Math.max(5, Math.min(95, folder.x + (restored.length > 1 ? (index === 0 ? -8 : 8) : 8))),
                y: Math.max(5, Math.min(95, folder.y + 10)),
            }));
            return {
                ...page,
                buttons: [...page.buttons, ...added],
                folders: remaining.length <= 1
                    ? page.folders.filter(item => item.id !== folderId)
                    : page.folders.map(item => item.id === folderId ? { ...item, appIds: remaining } : item),
            };
        });
        addToast('已移出文件夹', 'success');
    };

    const closeFolder = () => {
        setOpenFolderId(null);
        setRenamingFolder(false);
    };

    const dissolveFolder = (folderId: string) => {
        if (!currentPage) return;
        mutatePage(currentPage.id, page => {
            const folder = page.folders.find(item => item.id === folderId);
            if (!folder) return page;
            const columns = Math.min(3, Math.max(1, folder.appIds.length));
            const rows = Math.ceil(folder.appIds.length / columns);
            const restored: DesktopHomeButton[] = folder.appIds.map((appId, index) => ({
                id: desktopHomeId('button'),
                appId,
                x: Math.max(5, Math.min(95, folder.x + ((index % columns) - (columns - 1) / 2) * 16)),
                y: Math.max(5, Math.min(95, folder.y + (Math.floor(index / columns) - (rows - 1) / 2) * 16)),
            }));
            return {
                ...page,
                buttons: [...page.buttons, ...restored],
                folders: page.folders.filter(item => item.id !== folderId),
            };
        });
        closeFolder();
        addToast('已解散文件夹', 'info');
    };

    const renameFolder = (folderId: string, name: string) => {
        if (!currentPage) return;
        mutatePage(currentPage.id, page => ({
            ...page,
            folders: page.folders.map(folder => folder.id === folderId ? { ...folder, name: name.slice(0, 24) } : folder),
        }));
    };

    const deleteSelected = () => {
        if (!selected || !currentPage) return;
        if (selected.type === 'folder') {
            dissolveFolder(selected.id);
            return;
        }
        mutatePage(currentPage.id, page => selected.type === 'app'
            ? { ...page, buttons: page.buttons.filter(button => button.id !== selected.id) }
            : { ...page, sprites: page.sprites.filter(sprite => sprite.id !== selected.id) });
        setSelected(null);
    };

    const finishEditing = () => {
        setEditing(false);
        setPicker(null);
        setSelected(null);
        closeFolder();
        setMergeTarget(null);
        dragRef.current = null;
    };

    const resolveSpriteImage = (sprite: DesktopHomeSprite): string | undefined => {
        if (sprite.kind === 'image') return sprite.imageRef;
        const character = characters.find(item => item.id === sprite.characterId);
        if (!character) return undefined;
        return resolveCompanionPortrait(character) || character.avatar;
    };

    return (
        <div
            className={`relative h-full w-full overflow-hidden ${editing ? 'desktop-home-editing' : ''}`}
            data-desktop-home="freeform"
            onClickCapture={event => {
                if (Date.now() < suppressTapUntilRef.current) {
                    event.preventDefault();
                    event.stopPropagation();
                }
            }}
            onPointerDownCapture={handleBlankPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={event => { clearBlankLongPress(); handlePointerEnd(event); }}
            onPointerCancel={() => { clearBlankLongPress(); handlePointerEnd(undefined, true); }}
            onTouchStart={handleAppSearchTouchStart}
            onTouchMove={handleAppSearchTouchMove}
            onTouchEnd={handleAppSearchTouchEnd}
            onTouchCancel={handleAppSearchTouchEnd}
        >
            <style>{`
                body:has(.desktop-home-editing) .sully-statusbar { visibility: hidden; }
            `}</style>

            <div
                ref={pagerRef}
                className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden no-scrollbar"
                style={{ overscrollBehaviorX: 'contain' }}
                onScroll={handleScroll}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={() => { touchStartRef.current = null; }}
                onMouseDown={event => { if (event.target === event.currentTarget) setSelected(null); }}
            >
                {pages.map((page, index) => (
                    <section
                        key={page.id}
                        ref={element => { pageRefs.current[page.id] = element; }}
                        data-desktop-page-index={index}
                        className="relative h-full w-full shrink-0 snap-start overflow-hidden"
                        style={{ flex: '0 0 100%' }}
                        onClick={() => { if (editing) setSelected(null); }}
                    >
                        {page.background && (
                            <TokenImg
                                value={page.background}
                                alt=""
                                draggable={false}
                                className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
                            />
                        )}
                        {page.sprites.map(sprite => {
                            const image = resolveSpriteImage(sprite);
                            if (!image) return null;
                            const isSelected = selected?.type === 'sprite' && selected.id === sprite.id;
                            return (
                                <div
                                    key={sprite.id}
                                    data-desktop-sprite={sprite.id}
                                    className={`absolute z-10 ${editing ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
                                    style={{
                                        left: `${sprite.x}%`,
                                        top: `${sprite.y}%`,
                                        transform: `translate(-50%, -50%) scale(${sprite.scale})${sprite.flip ? ' scaleX(-1)' : ''}`,
                                        touchAction: editing ? 'none' : undefined,
                                    }}
                                    onPointerDown={editing ? event => beginDrag('sprite', sprite.id, page.id, event) : undefined}
                                >
                                    <TokenImg
                                        value={image}
                                        alt=""
                                        draggable={false}
                                        className={`h-auto w-[min(48vw,220px)] select-none object-contain ${isSelected ? 'rounded-2xl ring-2 ring-[#3b82f6] ring-offset-2 ring-offset-white/40' : ''}`}
                                    />
                                </div>
                            );
                        })}
                        {page.buttons.map(button => {
                            const app = appById.get(button.appId);
                            if (!app) return null;
                            const isSelected = selected?.type === 'app' && selected.id === button.id;
                            const isMergeTarget = mergeDropTarget?.type === 'app' && mergeDropTarget.id === button.id;
                            return (
                                <div
                                    key={button.id}
                                    data-launcher-item={button.appId}
                                    data-launcher-kind="app"
                                    data-desktop-button={button.id}
                                    className={`absolute z-20 ${editing ? 'cursor-grab active:cursor-grabbing' : ''}`}
                                    style={{
                                        left: `${button.x}%`,
                                        top: `${button.y}%`,
                                        transform: 'translate(-50%, -50%)',
                                        touchAction: editing ? 'none' : undefined,
                                    }}
                                    onPointerDown={editing ? event => beginDrag('app', button.id, page.id, event) : undefined}
                                >
                                    <div className={`rounded-[1.35rem] p-0.5 ${isSelected || isMergeTarget ? 'ring-2 ring-[#3b82f6] ring-offset-2 ring-offset-white/40' : ''}`}>
                                        <AppIconView
                                            app={app}
                                            appearance={appearance}
                                            customIcon={customIcons[app.id]}
                                            inactive={editing}
                                            onClick={id => openApp(id as AppID)}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                        {page.folders.map(folder => {
                            const isSelected = selected?.type === 'folder' && selected.id === folder.id;
                            const isMergeTarget = mergeDropTarget?.type === 'folder' && mergeDropTarget.id === folder.id;
                            return (
                                <div
                                    key={folder.id}
                                    data-desktop-folder={folder.id}
                                    className={`absolute z-20 ${editing ? 'cursor-grab active:cursor-grabbing' : ''}`}
                                    style={{
                                        left: `${folder.x}%`,
                                        top: `${folder.y}%`,
                                        transform: 'translate(-50%, -50%)',
                                        touchAction: editing ? 'none' : undefined,
                                    }}
                                    onPointerDown={editing ? event => beginDrag('folder', folder.id, page.id, event) : undefined}
                                >
                                    <button
                                        type="button"
                                        aria-label={`打开文件夹 ${folder.name}`}
                                        onClick={() => {
                                            if (editing && folderDragMovedRef.current) return;
                                            setRenamingFolder(false);
                                            setOpenFolderId(folder.id);
                                        }}
                                        className="flex flex-col items-center gap-1 active:scale-95"
                                    >
                                        <span className={`relative grid h-16 w-16 grid-cols-2 place-items-center gap-0.5 rounded-[1.35rem] border border-white/55 bg-white/65 p-2 shadow-sm backdrop-blur ${isSelected || isMergeTarget ? 'ring-2 ring-[#3b82f6] ring-offset-2 ring-offset-white/40' : ''}`}>
                                            {folder.appIds.slice(0, 4).map((appId, index) => (
                                                <span key={`${appId}-${index}`} className="grid h-5 w-5 place-items-center overflow-hidden rounded-md bg-white/85 text-slate-700">
                                                    <ButtonIcon appId={appId} className="h-4 w-4" />
                                                </span>
                                            ))}
                                            {folder.appIds.length > 4 && (
                                                <span className="absolute -bottom-1 -right-1 rounded-full bg-slate-800 px-1.5 text-[9px] font-bold leading-4 text-white">+{folder.appIds.length - 4}</span>
                                            )}
                                        </span>
                                        <span className="max-w-[4.75rem] truncate text-[11px] font-medium text-slate-800 drop-shadow-sm">{folder.name}</span>
                                    </button>
                                </div>
                            );
                        })}
                        {editing && page.buttons.length === 0 && page.sprites.length === 0 && page.folders.length === 0 && (
                            <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[12px] text-slate-400">
                                这一页还是空的，点下方「添加按键」或「添加立绘」
                            </div>
                        )}
                    </section>
                ))}
            </div>

            <div
                data-launcher-control
                className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4"
                style={{ bottom: 'calc(var(--safe-bottom, 0px) + 0.75rem)' }}
            >
                <nav aria-label="固定栏" className="pointer-events-auto flex max-w-full items-center justify-between gap-4 overflow-x-auto rounded-[1.75rem] border border-white/25 bg-white/35 px-4 py-2.5 shadow-[0_8px_40px_rgba(0,0,0,0.18)] backdrop-blur-md no-scrollbar">
                    {dockApps.map(app => (
                        <AppIconView
                            key={app.id}
                            app={app}
                            appearance={appearance}
                            customIcon={customIcons[app.id]}
                            inactive={editing}
                            onClick={id => openApp(id as AppID)}
                            variant="dock"
                        />
                    ))}
                </nav>
            </div>

            {pages.length > 1 && !editing && (
                <div
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center justify-center gap-1.5"
                    style={{ bottom: 'calc(var(--safe-bottom, 0px) + 5.6rem)' }}
                    aria-hidden="true"
                >
                    {pages.map((page, index) => (
                        <span
                            key={page.id}
                            className={`rounded-full transition-all ${index === currentPageIndex ? 'h-1.5 w-4 bg-white shadow-sm' : 'h-1.5 w-1.5 bg-white/55'}`}
                        />
                    ))}
                </div>
            )}

            {editing && (
                <>
                    <div
                        className="absolute inset-x-0 top-0 z-40 flex items-center justify-between px-4"
                        style={{ paddingTop: 'max(0.75rem, var(--chrome-top, 24px))' }}
                    >
                        <span className="rounded-full bg-white/85 px-3 py-1.5 text-[12px] font-medium text-slate-700 shadow-sm backdrop-blur">
                            编辑首屏
                        </span>
                        <button
                            type="button"
                            aria-label="完成首屏编辑"
                            onClick={finishEditing}
                            className="flex items-center gap-1 rounded-full bg-white/90 px-3.5 py-1.5 text-[12px] font-medium text-slate-800 shadow-sm backdrop-blur active:scale-95"
                        >
                            <Check size={14} weight="bold" /> 完成
                        </button>
                    </div>

                    <div
                        className="absolute inset-x-0 z-40 px-3"
                        style={{ bottom: 'calc(var(--safe-bottom, 0px) + 6rem)' }}
                    >
                        <div className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-white/92 p-1.5 shadow-[0_8px_30px_rgba(15,23,42,0.18)] backdrop-blur no-scrollbar">
                            <EditToolButton label="添加按键" onClick={() => setPicker('apps')}><Plus size={17} weight="bold" /></EditToolButton>
                            <EditToolButton label="添加立绘" onClick={() => setPicker('sprites')}><User size={17} /></EditToolButton>
                            <EditToolButton label="背景图（底层）" onClick={() => backgroundInputRef.current?.click()}><ImageSquare size={17} /></EditToolButton>
                            {currentPage?.background && (
                                <EditToolButton label="清除背景" onClick={() => {
                                    if (!currentPage) return;
                                    mutatePage(currentPage.id, page => ({ ...page, background: undefined }));
                                }}><X size={17} /></EditToolButton>
                            )}
                            <EditToolButton label="新页面" onClick={addPage}><Plus size={17} /></EditToolButton>
                            <EditToolButton label="删除空页" onClick={deleteCurrentPage} disabled={!currentPage || pages.length <= 1 || !isEmptyDesktopHomePage(currentPage)}><Trash size={17} /></EditToolButton>
                            <EditToolButton label="删除所选" onClick={deleteSelected} disabled={!selected}><Trash size={17} /></EditToolButton>
                            {onSwitchClassic && (
                                <EditToolButton label="经典桌面" onClick={onSwitchClassic}><PencilSimple size={17} /></EditToolButton>
                            )}
                        </div>
                    </div>
                </>
            )}

            <input
                ref={backgroundInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void handleBackgroundFile(file);
                }}
            />
            <input
                ref={spriteInputRef}
                type="file"
                accept="image/png,image/webp,image/gif"
                className="hidden"
                onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void addImageSprite(file);
                }}
            />

            {picker === 'apps' && (
                <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30" onClick={() => setPicker(null)}>
                    <div
                        className="flex max-h-[78vh] w-full max-w-lg flex-col rounded-t-[28px] bg-white pb-[calc(var(--safe-bottom,0px)+1rem)]"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
                            <div>
                                <h2 className="text-[15px] font-bold text-slate-800">添加按键</h2>
                                <p className="mt-0.5 text-[11px] text-slate-400">选一个 App 放到当前页面</p>
                            </div>
                            <button type="button" aria-label="关闭添加按键" onClick={() => setPicker(null)} className="grid h-9 w-9 place-items-center rounded-full bg-slate-50 text-slate-400">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="grid min-h-0 grid-cols-2 gap-2 overflow-y-auto px-3 pb-3">
                            {visibleApps.map(app => (
                                <button
                                    key={app.id}
                                    type="button"
                                    onClick={() => addAppButton(app.id)}
                                    className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-white px-3 py-2 text-left active:bg-slate-50"
                                >
                                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-slate-50 text-slate-700">
                                        <ButtonIcon appId={app.id} />
                                    </span>
                                    <span className="min-w-0 truncate text-[12px] font-medium text-slate-700">{app.name}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {picker === 'sprites' && (
                <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30" onClick={() => setPicker(null)}>
                    <div
                        className="flex max-h-[78vh] w-full max-w-lg flex-col rounded-t-[28px] bg-white pb-[calc(var(--safe-bottom,0px)+1rem)]"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
                            <div>
                                <h2 className="text-[15px] font-bold text-slate-800">添加立绘</h2>
                                <p className="mt-0.5 text-[11px] text-slate-400">选一个角色，或上传一张立绘图片</p>
                            </div>
                            <button type="button" aria-label="关闭添加立绘" onClick={() => setPicker(null)} className="grid h-9 w-9 place-items-center rounded-full bg-slate-50 text-slate-400">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="min-h-0 overflow-y-auto px-3 pb-3">
                            <button
                                type="button"
                                onClick={() => { setPicker(null); spriteInputRef.current?.click(); }}
                                className="mb-2 flex w-full items-center gap-2.5 rounded-2xl border border-dashed border-slate-200 px-3 py-3 text-left text-[12px] font-medium text-slate-600 active:bg-slate-50"
                            >
                                <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-50"><ImageSquare size={18} /></span>
                                上传立绘图片（PNG / WebP / GIF）
                            </button>
                            {characters.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-400">还没有角色，先创建一个角色</p>}
                            {characters.map(character => (
                                <button
                                    key={character.id}
                                    type="button"
                                    onClick={() => addCharacterSprite(character.id)}
                                    className="flex w-full items-center gap-3 border-b border-slate-50 px-3 py-3 text-left active:bg-slate-50"
                                >
                                    {character.avatar ? (
                                        <TokenImg value={character.avatar} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                                    ) : (
                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-bold text-slate-500">{character.name[0]}</span>
                                    )}
                                    <span className="min-w-0">
                                        <span className="block truncate text-[13px] font-medium text-slate-800">{character.name}</span>
                                        <span className="mt-0.5 block text-[10px] text-slate-400">使用桌面立绘</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {appSearchOpen && (
                <div
                    className="absolute inset-0 z-[80] flex flex-col overflow-hidden bg-[#f5f1e8]/95 backdrop-blur-2xl"
                    data-home-control
                    data-app-search="true"
                    role="dialog"
                    aria-modal="true"
                    aria-label="搜索应用"
                >
                    <div className="shrink-0 px-4 pb-3" style={{ paddingTop: 'max(0.75rem, var(--chrome-top, 0px))' }}>
                        <div className="flex items-center gap-2">
                            <div className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-full bg-white px-4 shadow-sm ring-1 ring-black/5">
                                <MagnifyingGlass size={19} className="shrink-0 text-slate-400" />
                                <input
                                    ref={appSearchInputRef}
                                    aria-label="搜索应用"
                                    value={appSearchQuery}
                                    onChange={event => setAppSearchQuery(event.target.value)}
                                    onKeyDown={event => { if (event.key === 'Escape') closeAppSearch(); }}
                                    placeholder="搜索应用"
                                    enterKeyHint="search"
                                    className="min-w-0 flex-1 bg-transparent py-3 text-base text-slate-800 outline-none placeholder:text-slate-400"
                                />
                                {appSearchQuery && (
                                    <button type="button" aria-label="清空搜索" onClick={() => setAppSearchQuery('')} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                                        <X size={15} weight="bold" />
                                    </button>
                                )}
                            </div>
                            <button type="button" aria-label="关闭搜索" onClick={closeAppSearch} className="min-h-11 shrink-0 px-1 text-sm font-medium text-slate-600">取消</button>
                        </div>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 no-scrollbar">
                        <div className="mb-2 px-1 text-[11px] font-medium text-slate-400">{appSearchQuery.trim() ? '搜索结果' : '全部应用'}</div>
                        {appSearchResults.length ? (
                            <div className="grid grid-cols-4 gap-x-3 gap-y-5 rounded-3xl bg-white/80 p-4 shadow-sm">
                                {appSearchResults.map(app => (
                                    <div key={app.id} className="flex min-w-0 justify-center" data-app-search-result={app.id}>
                                        <AppIconView
                                            app={app}
                                            appearance={appearance}
                                            customIcon={customIcons[app.id]}
                                            contentColorOverride="#1f2937"
                                            onClick={openAppFromSearch}
                                        />
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="rounded-3xl bg-white/80 px-4 py-12 text-center text-sm text-slate-400">没有找到“{appSearchQuery.trim()}”</div>
                        )}
                    </div>
                </div>
            )}

            {openFolder && (
                <div
                    className="absolute inset-0 z-[90] flex items-center justify-center bg-black/35 px-4 backdrop-blur-sm"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`文件夹 ${openFolder.name}`}
                    onClick={closeFolder}
                >
                    <div
                        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-[28px] border border-white/60 bg-[#f8f5ef]/95 p-5 shadow-2xl backdrop-blur-xl no-scrollbar"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-3">
                            {editing || renamingFolder ? (
                                <input
                                    aria-label="文件夹名称"
                                    autoFocus={renamingFolder}
                                    value={openFolder.name}
                                    maxLength={24}
                                    onChange={event => renameFolder(openFolder.id, event.target.value)}
                                    onFocus={event => { if (renamingFolder) event.currentTarget.select(); }}
                                    onBlur={() => {
                                        if (!openFolder.name.trim()) renameFolder(openFolder.id, '文件夹');
                                        setRenamingFolder(false);
                                    }}
                                    onKeyDown={event => {
                                        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
                                    }}
                                    className="min-w-0 flex-1 rounded-xl bg-white/85 px-3 py-2 text-base font-semibold text-slate-800 outline-none ring-1 ring-black/5 focus:ring-2 focus:ring-[#3b82f6]"
                                />
                            ) : (
                                <button
                                    type="button"
                                    aria-label={`重命名${openFolder.name}`}
                                    onClick={() => setRenamingFolder(true)}
                                    className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-1 py-1 text-left active:bg-black/5"
                                >
                                    <h2 className="min-w-0 truncate text-lg font-semibold text-slate-800">{openFolder.name}</h2>
                                    <PencilSimple size={14} className="shrink-0 text-slate-400" />
                                </button>
                            )}
                            <button type="button" aria-label="关闭文件夹" onClick={closeFolder} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-slate-500 shadow-sm">
                                <X size={16} weight="bold" />
                            </button>
                        </div>
                        <div className="mt-4 grid grid-cols-4 gap-x-2 gap-y-4">
                            {openFolder.appIds.map((appId, index) => {
                                const app = appById.get(appId);
                                if (!app) return null;
                                return (
                                    <div key={`${appId}-${index}`} className="relative flex min-w-0 justify-center">
                                        <AppIconView
                                            app={app}
                                            appearance={appearance}
                                            customIcon={customIcons[app.id]}
                                            inactive={editing}
                                            onClick={id => {
                                                if (editing) return;
                                                openApp(id as AppID);
                                                closeFolder();
                                            }}
                                        />
                                        {editing && (
                                            <button
                                                type="button"
                                                aria-label={`移出${app.name}`}
                                                onClick={() => removeAppFromFolder(openFolder.id, index)}
                                                className="absolute -right-1 -top-1 z-10 grid h-6 w-6 place-items-center rounded-full bg-white text-slate-600 shadow ring-1 ring-black/5"
                                            >
                                                <X size={12} weight="bold" />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        {editing && (
                            <div className="mt-4 flex items-center justify-between gap-3">
                                <button type="button" onClick={() => dissolveFolder(openFolder.id)} className="rounded-full bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600">
                                    解散文件夹
                                </button>
                                <span className="text-right text-[10px] text-slate-400">也可把桌面图标拖到文件夹上继续添加</span>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default DesktopHome;
