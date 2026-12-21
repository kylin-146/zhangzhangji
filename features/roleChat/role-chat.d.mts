export interface RoleChatPair {
    readonly firstId: string;
    readonly secondId: string;
}

export interface RoleChatMessage {
    readonly speakerId: string;
    readonly text: string;
}

export interface RoleChatHistory {
    /** Use null for a pair with no stored record. */
    readonly revision: string | null;
    readonly messages: readonly RoleChatMessage[];
}

export interface RoleChatStorageRequest {
    readonly storageKey: string;
    readonly pair: RoleChatPair;
    readonly signal: AbortSignal;
}

export interface RoleChatGenerationRequest {
    readonly pair: RoleChatPair;
    readonly messages: readonly RoleChatMessage[];
    readonly direction: string;
    readonly signal: AbortSignal;
}

export interface RoleChatCommitRequest extends RoleChatStorageRequest {
    readonly expectedRevision: string | null;
    readonly append: readonly RoleChatMessage[];
}

export type RoleChatCommitResult = { ok: true; revision: string } | { ok: false };
type Awaitable<T> = T | Promise<T>;

export interface RoleChatAdapters {
    /** The adapters and their storage must be bound to this user space for the lifetime of the session. */
    spaceId: string;
    load(request: RoleChatStorageRequest): Awaitable<RoleChatHistory>;
    /** Return one consecutive batch for the first speaker, followed by one for the second. */
    generate(request: RoleChatGenerationRequest): Awaitable<readonly RoleChatMessage[]>;
    /** Compare the revision and append the completed round in a single transaction. Return false on conflict. */
    save(request: RoleChatCommitRequest): Awaitable<RoleChatCommitResult>;
    autoDelayMs?: number;
}

export type RoleChatErrorCode = 'busy' | 'load' | 'history' | 'generate' | 'reply' | 'conflict' | 'save';

export interface RoleChatState extends RoleChatHistory {
    readonly pair: RoleChatPair | null;
    readonly phase: 'idle' | 'loading' | 'ready' | 'generating' | 'error' | 'disposed';
    readonly direction: string;
    readonly autoContinue: boolean;
    readonly error: { readonly code: RoleChatErrorCode; readonly message: string } | null;
}

export interface RoleChatSession {
    getState(): RoleChatState;
    subscribe(listener: () => void): () => void;
    selectPair(firstId: string, secondId: string): Promise<boolean>;
    clearPair(): void;
    continueOnce(): Promise<boolean>;
    setAutoContinue(enabled: boolean): void;
    setDirection(value: string): void;
    dispose(): void;
}

export function createRoleChatSession(adapters: RoleChatAdapters): RoleChatSession;
