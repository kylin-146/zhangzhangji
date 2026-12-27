import React, { lazy, Suspense, useEffect, useId, useRef } from 'react';
import { CaretRight, LinkSimple, X } from '@phosphor-icons/react';
import type { CharacterProfile } from '../../types';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import './ChatCharacterSettingsDialog.css';

const CharacterEditor = lazy(() => import('../../apps/Character'));

/** 从聊天窗口右上角的齿轮打开；独立承载完整角色设置，不再塞进角色名片的小抽屉。 */
export default function ChatCharacterSettingsDialog({ character, onClose, onMemory }: {
    character: CharacterProfile;
    onClose: () => void;
    onMemory?: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useLocalBackHandler(() => { onClose(); return true; }, 30);
    useEffect(() => {
        const element = dialog.current;
        if (!element) return;
        if (!element.open) element.showModal();
        return () => { if (element.open) element.close(); };
    }, []);

    return <dialog ref={dialog} className="chat-character-settings-dialog" aria-labelledby={titleId} data-character-settings-dialog
        onCancel={event => { event.preventDefault(); onClose(); }}
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        <div className="chat-character-settings-sheet">
            <header className="chat-character-settings-head">
                <div>
                    <p>{character.name}</p>
                    <h2 id={titleId}>角色设置</h2>
                </div>
                <button type="button" className="chat-character-settings-close" aria-label="关闭角色设置" onClick={onClose}><X size={19} /></button>
            </header>
            <div className="chat-character-settings-scroll" tabIndex={0}>
                <Suspense fallback={<p role="status" className="chat-character-settings-loading">正在打开角色设置…</p>}>
                    <CharacterEditor key={character.id} profileCharacterId={character.id} />
                </Suspense>
            </div>
            {onMemory && <footer className="chat-character-settings-foot">
                <button type="button" onClick={onMemory}><LinkSimple size={16} aria-hidden="true" />对话校准<CaretRight size={12} aria-hidden="true" /></button>
            </footer>}
        </div>
    </dialog>;
}
