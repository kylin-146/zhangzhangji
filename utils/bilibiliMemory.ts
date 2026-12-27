import type { CharacterProfile, MemoryFragment } from '../types';
import { openDB } from './db';
import { getLocalDateKey } from './localDate';
import { ECONOMY_MEMORY_COMMITTED, type EconomyMemoryCommitted } from './xiaoshoujiEconomy/memoryBridge';
import type { BilibiliLive, BilibiliVideo } from './bilibili';

/**
 * 把角色在哔哩哔哩主动发布的内容写进角色自己的记忆，和账本事件使用同一类
 * memory 事件通知 OSContext，聊天上下文不必等重启 App 才能看到。
 */
async function appendBilibiliMemoryOnce(charId: string, memory: MemoryFragment): Promise<boolean> {
    return openDB().then(db => new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('characters', 'readwrite');
        const store = tx.objectStore('characters');
        const request = store.get(charId);
        let inserted = false;
        request.onsuccess = () => {
            const character = request.result as CharacterProfile | undefined;
            if (!character) return;
            if ((character.memories || []).some(item => item.id === memory.id)) return;
            store.put({ ...character, memories: [...(character.memories || []), memory] });
            inserted = true;
        };
        tx.oncomplete = () => {
            if (inserted && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent<EconomyMemoryCommitted>(ECONOMY_MEMORY_COMMITTED, { detail: { charId, memory } }));
            }
            resolve(!!request.result);
        };
        tx.onerror = () => reject(tx.error ?? new Error('角色记忆保存失败'));
        tx.onabort = () => reject(tx.error ?? new Error('角色记忆保存中断'));
    }));
}

export async function recordBilibiliVideoMemory(video: BilibiliVideo): Promise<void> {
    if (video.origin !== 'ai' || !video.authorId || video.authorId === 'player') return;
    const summary = `哔哩哔哩：我在自己的视频账号发了一条视频「${video.title}」。${(video.description || '').slice(0, 160)}${(video.slides || []).length ? ` 视频内容：${(video.slides || []).join(' ').slice(0, 220)}` : ''}`;
    await appendBilibiliMemoryOnce(video.authorId, {
        id: `bilibili-video:${video.id}`,
        date: getLocalDateKey(new Date(video.createdAt)),
        summary,
    });
}

export async function recordBilibiliLiveMemory(live: BilibiliLive): Promise<void> {
    if (!live.hostId || live.hostId === 'player') return;
    const summary = `哔哩哔哩：我开了一场直播「${live.title}」。${live.script.length ? `直播里我聊到：${live.script.slice(0, 3).join(' ').slice(0, 260)}` : (live.description || '').slice(0, 160)}`;
    await appendBilibiliMemoryOnce(live.hostId, {
        id: `bilibili-live:${live.id}`,
        date: getLocalDateKey(new Date(live.createdAt)),
        summary,
    });
}
