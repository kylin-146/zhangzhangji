const EMPTY_MESSAGES = Object.freeze([]);
const inFlightPairs = new Set();

const failures = Object.freeze({
    busy: '这两位角色正在聊天，请稍后再试。',
    load: '没能读取聊天记录，请重试。',
    history: '聊天记录读取不完整，请重试。',
    generate: '这轮对话没能生成，请重试。',
    reply: '两位角色没有完成一轮对话，请重试。',
    conflict: '聊天记录已更新，再点一次可接着聊。',
    save: '这轮对话没能保存，请重试。',
});

class RoundFailure extends Error {
    constructor(code) {
        super(failures[code]);
        this.code = code;
    }
}

function errorState(error, fallback) {
    const code = error instanceof RoundFailure ? error.code : fallback;
    return Object.freeze({ code, message: failures[code] });
}

const hasText = value => typeof value === 'string' && value.trim().length > 0;

function copyMessages(messages, pair, failure) {
    if (!Array.isArray(messages)) throw new RoundFailure(failure);
    return Object.freeze(Array.from(messages, message => {
        if (!message || !hasText(message.text)
            || (message.speakerId !== pair.firstId && message.speakerId !== pair.secondId)) {
            throw new RoundFailure(failure);
        }
        return Object.freeze({ speakerId: message.speakerId, text: message.text });
    }));
}

function readHistory(snapshot, pair) {
    if (!snapshot || (snapshot.revision !== null && !hasText(snapshot.revision))) {
        throw new RoundFailure('history');
    }
    const messages = copyMessages(snapshot.messages, pair, 'history');
    if (snapshot.revision === null && messages.length) throw new RoundFailure('history');
    return { revision: snapshot.revision, messages };
}

function readRound(result, pair) {
    const messages = copyMessages(result, pair, 'reply');
    const replyIndex = messages.findIndex(message => message.speakerId === pair.secondId);
    if (replyIndex < 1 || messages.slice(replyIndex).some(message => message.speakerId !== pair.secondId)) {
        throw new RoundFailure('reply');
    }
    return messages;
}

async function withPairLock(key, work) {
    if (inFlightPairs.has(key)) throw new RoundFailure('busy');
    inFlightPairs.add(key);
    try {
        const locks = typeof window === 'undefined' ? undefined : window.navigator.locks;
        if (!locks) return await work();
        return await locks.request(`role-chat:${key}`, { ifAvailable: true }, lock => {
            if (!lock) throw new RoundFailure('busy');
            return work();
        });
    } finally {
        inFlightPairs.delete(key);
    }
}

/** Create an observer session for one fixed user space. The model and durable store are adapters. */
export function createRoleChatSession({ spaceId, load, generate, save, autoDelayMs = 1000 }) {
    if (!hasText(spaceId) || [load, generate, save].some(adapter => typeof adapter !== 'function')) {
        throw new TypeError('A user space and load, generate and save adapters are required.');
    }
    if (!Number.isInteger(autoDelayMs) || autoDelayMs < 0 || autoDelayMs > 2_147_483_647) {
        throw new RangeError('autoDelayMs must be a nonnegative timer delay in milliseconds.');
    }

    const listeners = new Set();
    const directions = new Map();
    const initial = {
        pair: null, phase: 'idle', revision: null, messages: EMPTY_MESSAGES,
        direction: '', autoContinue: false, error: null,
    };
    let state = Object.freeze(initial);
    let selection = null;
    let timer;
    let disposed = false;

    function publish(patch) {
        state = Object.freeze({ ...state, ...patch });
        for (const listener of [...listeners]) {
            if (!listeners.has(listener)) continue;
            try { listener(); } catch { /* A subscriber cannot interrupt a round or another subscriber. */ }
        }
    }

    const isCurrent = selected => !disposed && selection === selected;

    function clearTimer() {
        clearTimeout(timer);
        timer = undefined;
    }

    function replaceSelection(next) {
        clearTimer();
        const previous = selection;
        selection = next;
        previous?.controller.abort();
    }

    function fail(error, fallback) {
        clearTimer();
        publish({ phase: 'error', error: errorState(error, fallback), autoContinue: false });
    }

    function scheduleNext(selected) {
        if (!isCurrent(selected) || !state.autoContinue || timer !== undefined) return;
        timer = setTimeout(() => {
            timer = undefined;
            if (isCurrent(selected) && state.autoContinue) void runRound(selected);
        }, autoDelayMs);
    }

    async function runRound(selected) {
        if (!isCurrent(selected) || selected.loading || selected.running) return false;
        const { pair, storageKey, controller: { signal } } = selected;
        const direction = state.direction;
        selected.running = true;
        let fallback = 'load';
        publish({ phase: 'generating', error: null });
        try {
            return await withPairLock(storageKey, async () => {
                if (!isCurrent(selected)) return false;
                const snapshot = await load({ pair, storageKey, signal });
                if (!isCurrent(selected)) return false;
                const history = readHistory(snapshot, pair);
                publish(history);
                if (!isCurrent(selected)) return false;

                fallback = 'generate';
                const result = await generate({ pair, messages: history.messages, direction, signal });
                if (!isCurrent(selected)) return false;
                const append = readRound(result, pair);

                fallback = 'save';
                const stored = await save({ pair, storageKey, expectedRevision: history.revision, append, signal });
                if (!isCurrent(selected)) return false;
                if (stored?.ok === false) throw new RoundFailure('conflict');
                if (stored?.ok !== true || !hasText(stored.revision) || stored.revision === history.revision) {
                    throw new RoundFailure('save');
                }
                publish({ phase: 'ready', revision: stored.revision, messages: Object.freeze([...history.messages, ...append]) });
                return true;
            });
        } catch (error) {
            if (isCurrent(selected)) fail(error, fallback);
            return false;
        } finally {
            selected.running = false;
            scheduleNext(selected);
        }
    }

    async function selectPair(firstId, secondId) {
        if (disposed) return false;
        if (!hasText(firstId) || !hasText(secondId) || firstId === secondId) {
            throw new RangeError('请选择两位不同的角色。');
        }
        if (selection?.pair.firstId === firstId && selection.pair.secondId === secondId
            && state.phase !== 'error') return !selection.loading;

        const pair = Object.freeze({ firstId, secondId });
        const storageKey = JSON.stringify([spaceId, ...[firstId, secondId].sort()]);
        const controller = new AbortController();
        const selected = { pair, storageKey, controller, loading: true, running: false };
        replaceSelection(selected);
        if (!isCurrent(selected)) return false;
        publish({ ...initial, pair, phase: 'loading', direction: directions.get(storageKey) ?? '' });
        try {
            if (!isCurrent(selected)) return false;
            const snapshot = await load({ pair, storageKey, signal: controller.signal });
            if (!isCurrent(selected)) return false;
            publish({ ...readHistory(snapshot, pair), phase: 'ready' });
            return true;
        } catch (error) {
            if (isCurrent(selected)) fail(error, 'load');
            return false;
        } finally {
            selected.loading = false;
            scheduleNext(selected);
        }
    }

    return Object.freeze({
        getState: () => state,
        subscribe(listener) {
            if (!disposed) listeners.add(listener);
            return () => listeners.delete(listener);
        },
        selectPair,
        clearPair() {
            if (disposed || !selection) return;
            replaceSelection(null);
            if (!disposed && !selection) publish(initial);
        },
        continueOnce() {
            return selection && !state.autoContinue ? runRound(selection) : Promise.resolve(false);
        },
        setAutoContinue(enabled) {
            if (!selection || state.autoContinue === enabled) return;
            const selected = selection;
            if (!enabled) clearTimer();
            publish({ autoContinue: enabled });
            if (isCurrent(selected) && state.autoContinue) void runRound(selected);
        },
        setDirection(value) {
            if (!selection) return;
            const direction = value.trim();
            if (direction === state.direction) return;
            if (direction) directions.set(selection.storageKey, direction);
            else directions.delete(selection.storageKey);
            publish({ direction });
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            replaceSelection(null);
            directions.clear();
            listeners.clear();
            state = Object.freeze({ ...initial, phase: 'disposed' });
        },
    });
}
