import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import type { AppConfig, AppID } from '../../types';
import { AppIconView, type IconAppearance } from '../os/AppIcon';
import { MAX_DOCK_APPS } from '../../utils/launcherDock';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { useModalOpenMarker } from '../../utils/modalOpenMarker';

/** 整理模式下从全部可用应用中挑选一款加入底栏。已放入底栏的应用不会重复列出。 */
export default function DockAppPicker({ apps, dockIds, appearance, customIcons, customAppIcons, onPick, onClose }: {
  apps: readonly AppConfig[];
  dockIds: readonly string[];
  appearance: IconAppearance;
  customIcons: Record<string, string>;
  customAppIcons: ReadonlyMap<string, string>;
  onPick: (appId: AppID) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useModalOpenMarker(true);
  useLocalBackHandler(() => { onClose(); return true; }, 32);
  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const docked = new Set(dockIds);
  const candidates = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return apps.filter(app => !docked.has(app.id) && (!keyword || `${app.name} ${app.id}`.toLowerCase().includes(keyword)));
  }, [apps, dockIds, query]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div data-launcher-control className="fixed inset-0 z-[12000] flex items-end justify-center bg-slate-900/35 p-3 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="dock-app-picker-title"
        className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-[2rem] border border-white/80 bg-[#fffaf4] text-slate-700 shadow-2xl"
        style={{ paddingBottom: 'var(--safe-bottom, 0px)' }} onClick={event => event.stopPropagation()}>
        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div>
            <h2 id="dock-app-picker-title" className="text-base font-bold text-slate-700">添加到底栏</h2>
            <p className="mt-1 text-[11px] text-slate-400">已放置 {dockIds.length} / {MAX_DOCK_APPS} · 选中的应用会从桌面移到固定栏</p>
          </div>
          <button type="button" aria-label="关闭底栏应用选择" onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-slate-500 shadow-sm active:scale-95">
            <X size={18} weight="bold" />
          </button>
        </header>
        <div className="shrink-0 px-4 pb-3">
          <div className="flex min-h-11 items-center gap-2 rounded-full bg-white px-4 shadow-sm ring-1 ring-black/5">
            <MagnifyingGlass size={17} className="shrink-0 text-slate-400" />
            <input ref={inputRef} aria-label="搜索要加入底栏的应用" value={query} onChange={event => setQuery(event.target.value)}
              placeholder="搜索应用" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400" />
            {query && <button type="button" aria-label="清空搜索" onClick={() => setQuery('')} className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500"><X size={13} weight="bold" /></button>}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5" data-dock-app-options>
          {candidates.length ? (
            <div className="grid grid-cols-3 gap-x-2 gap-y-4 rounded-3xl bg-white/80 p-4 shadow-sm">
              {candidates.map(app => (
                <div key={app.id} className="flex min-w-0 flex-col items-center gap-1.5" data-dock-app-option={app.id}>
                  <AppIconView app={app} appearance={appearance} customIcon={customIcons[app.id]} customAppIcon={customAppIcons.get(app.id)}
                    contentColorOverride="#1f2937" onClick={onPick} ariaLabel={`把「${app.name}」加入底栏`} />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl bg-white/80 px-4 py-10 text-center text-sm text-slate-400">
              {query.trim() ? `没有找到“${query.trim()}”` : '所有可用应用都已在底栏里'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
