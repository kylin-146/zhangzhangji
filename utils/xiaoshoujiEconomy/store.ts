import type {
    EconomyBalance, EconomyCard, EconomyCommand, EconomyEvent, EconomyLedgerEntry, EconomyPacket, EconomySavings, OrderProxyRequest, PropertyOwnership, SecondhandOrder,
} from './types.ts';

export interface EconomyRecords {
    balance: EconomyBalance;
    card: EconomyCard;
    command: { command: EconomyCommand; sequence: number };
    event: EconomyEvent;
    ledger: EconomyLedgerEntry;
    order: SecondhandOrder;
    packet: EconomyPacket;
    property: PropertyOwnership;
    sequence: { value: number };
    savings: EconomySavings;
    proxy: OrderProxyRequest;
}

export type EconomyRecord = {
    [K in keyof EconomyRecords]: { id: string; kind: K; data: EconomyRecords[K] };
}[keyof EconomyRecords];

export interface EconomyReader {
    get(id: string): Promise<EconomyRecord | undefined>;
    /** Ascending primary-key order, with `after` exclusive and `through` inclusive. */
    scan(after: string, through: string, limit: number): Promise<EconomyRecord[]>;
}

export interface EconomyTransaction extends EconomyReader {
    add(record: EconomyRecord): Promise<void>;
    put(record: EconomyRecord): Promise<void>;
}

export interface EconomyStore {
    /** Read against one consistent, detached view of a single user space. */
    read<T>(work: (reader: EconomyReader) => Promise<T>): Promise<T>;
    /**
     * Serialize with other writers of this user space. All writes commit together before the
     * returned promise resolves. Rejections roll back the entire transaction. `add` must fail
     * on duplicate keys. `get` and `scan` return detached records, and every write captures its
     * input. The callback awaits only operations on the provided transaction.
     */
    transaction<T>(work: (tx: EconomyTransaction) => Promise<T>): Promise<T>;
}
