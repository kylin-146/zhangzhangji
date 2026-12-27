import type { CharacterProfile, MemoryFragment } from '../../types';
import { openDB } from '../db';
import { getLocalDateKey } from '../localDate';
import { ECONOMY_MEMORY_COMMITTED, type EconomyMemoryCommitted } from '../xiaoshoujiEconomy/memoryBridge';

async function appendMedicalMemoryOnce(charId: string, memory: MemoryFragment): Promise<boolean> {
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
            resolve(inserted);
        };
        tx.onerror = () => reject(tx.error ?? new Error('角色医院记忆保存失败'));
        tx.onabort = () => reject(tx.error ?? new Error('角色医院记忆保存中断'));
    }));
}

export async function recordHospitalMemory(charId: string, summary: string, eventId: string, at = Date.now()): Promise<void> {
    if (!charId || charId === 'player') return;
    await appendMedicalMemoryOnce(charId, { id: `hospital:${eventId}:${charId}`, date: getLocalDateKey(new Date(at)), summary });
}
