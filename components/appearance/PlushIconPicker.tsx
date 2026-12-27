import React, { useEffect } from 'react';
import { X } from '@phosphor-icons/react';
import { PLUSH_ICON_IDS, plushIconUrl } from '../../utils/plushIconPack';

/** 内置毛绒图标库：每款 App 都可以从全部 105 张里任选一张，立即预览并随主题保存。 */
export default function PlushIconPicker({ appName, selectedId, onSelect, onClose }: {
  appName: string;
  selectedId: number;
  onSelect: (iconId: number) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[12000] flex items-end justify-center bg-slate-900/35 p-3 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={`为「${appName}」选择毛绒图标`}
        className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-[2rem] border border-white/80 bg-[#fffaf4] shadow-2xl"
        style={{ paddingBottom: 'var(--safe-bottom, 0px)' }} onClick={event => event.stopPropagation()}>
        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div>
            <h2 className="text-base font-bold text-slate-700">为「{appName}」选一张毛绒图标</h2>
            <p className="mt-1 text-[11px] text-slate-400">内置图标库 · 共 {PLUSH_ICON_IDS.length} 张 · 点选立即替换</p>
          </div>
          <button type="button" aria-label="关闭毛绒图标库" onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-slate-500 shadow-sm active:scale-95">
            <X size={18} weight="bold" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5" data-plush-icon-gallery>
          <div className="grid grid-cols-4 gap-3">
            {PLUSH_ICON_IDS.map(iconId => {
              const selected = iconId === selectedId;
              return (
                <button key={iconId} type="button" aria-label={`毛绒图标 ${iconId}${selected ? '（已选）' : ''}`} aria-pressed={selected}
                  onClick={() => onSelect(iconId)}
                  className={`relative aspect-square rounded-[1.3rem] transition-transform active:scale-95 ${selected ? 'ring-[3px] ring-[#6d9b7a] ring-offset-2 ring-offset-[#fffaf4]' : 'hover:-translate-y-0.5'}`}>
                  <img src={plushIconUrl(iconId)} alt="" loading="lazy" decoding="async" draggable={false}
                    className="h-full w-full rounded-[1.3rem] object-cover shadow-[0_4px_10px_rgba(65,82,61,.16)]" />
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

