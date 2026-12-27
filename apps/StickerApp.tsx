import React, { useCallback, useEffect, useState } from 'react';
import { useOS } from '../context/OSContext';
import { DB } from '../utils/db';
import type { Emoji, EmojiCategory } from '../types';
import StickerLibrary from '../components/chat/StickerLibrary';

/**
 * 表情包 App：独立入口，直接复用聊天里的表情库/导入/角色分配。
 * 数据源仍是同一个 emojis / emoji_categories + assets 仓库，聊天里立刻生效。
 */
export default function StickerApp() {
    const { closeApp, characters, activeCharacterId, apiConfig, characterGroups, updateCharacter } = useOS();
    const [emojis, setEmojis] = useState<Emoji[]>([]);
    const [categories, setCategories] = useState<EmojiCategory[]>([]);
    const [loaded, setLoaded] = useState(false);

    const reload = useCallback(async () => {
        await DB.initializeEmojiData();
        const [es, cats] = await Promise.all([DB.getEmojis(), DB.getEmojiCategories()]);
        setEmojis(es);
        setCategories(cats);
        setLoaded(true);
    }, []);

    useEffect(() => {
        void reload().catch(() => setLoaded(true));
    }, [reload]);

    const character = characters.find(item => item.id === activeCharacterId) || characters[0];

    if (!loaded) {
        return <main className="grid h-full place-items-center bg-[#fbfcf9] text-sm text-slate-500" data-sticker-app="true">正在读取表情包…</main>;
    }
    if (!character) {
        return (
            <main className="flex h-full flex-col items-center justify-center gap-3 bg-[#fbfcf9] px-8 text-center text-slate-600" data-sticker-app="true">
                <div className="text-4xl">🙂</div>
                <p className="text-sm">还没有角色，先创建或连接一个角色再使用表情包。</p>
                <button type="button" onClick={closeApp} className="rounded-xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white">返回</button>
            </main>
        );
    }

    return (
        <div data-sticker-app="true">
            <StickerLibrary
                emojis={emojis}
                groups={categories}
                characters={characters}
                characterGroups={characterGroups}
                characterId={character.id}
                api={apiConfig}
                onClose={closeApp}
                onChange={reload}
                onVision={async (id, enabled) => { updateCharacter(id, { stickerVision: enabled }); }}
                onFixedGroup={async (id, groupId) => { updateCharacter(id, { fixedStickerGroupId: groupId || undefined }); }}
            />
        </div>
    );
}
