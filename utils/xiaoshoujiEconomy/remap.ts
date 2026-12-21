import type { EconomyRecord } from './store.ts';
import type { EconomyAccountRef } from './types.ts';

const accountKey = (account: EconomyAccountRef) => JSON.stringify(account.owner.kind === 'player'
    ? ['player', account.channel] : ['character', account.owner.characterId, account.channel]);

/** A new user space gets new character IDs while keeping ledger sequences and command IDs stable. */
export function remapEconomyRecord(row: EconomyRecord, remapCharacter: (id: string) => string): EconomyRecord {
    const copy = structuredClone(row);
    const visit = (value: unknown): void => {
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) { value.forEach(visit); return; }
        const object = value as Record<string, unknown>;
        if (object.kind === 'character' && typeof object.characterId === 'string') {
            object.characterId = remapCharacter(object.characterId);
        }
        Object.values(object).forEach(visit);
    };
    visit(copy.data);
    if (copy.kind === 'balance') copy.id = `balance:${accountKey(copy.data.account)}`;
    if (copy.kind === 'ledger') copy.id = `ledger:${accountKey(copy.data.account)}:${String(copy.data.sequence).padStart(16, '0')}`;
    return copy;
}
