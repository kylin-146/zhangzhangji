import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoleChatSession } from './role-chat.mjs';

const message = (speakerId, text) => ({ speakerId, text });
const round = ({ pair }) => [message(pair.firstId, '一起去散步？'), message(pair.secondId, '好。')];
const settle = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

function fixture() {
    const histories = new Map();
    const reads = [];
    const calls = [];
    const commits = [];
    let revision = 0;
    const load = request => {
        const { storageKey, signal } = request;
        signal.throwIfAborted();
        reads.push(request);
        return histories.get(storageKey) ?? { revision: null, messages: [] };
    };
    const save = request => {
        const { storageKey, expectedRevision, append, signal } = request;
        signal.throwIfAborted();
        commits.push(request);
        const current = histories.get(storageKey);
        if ((current?.revision ?? null) !== expectedRevision) return { ok: false };
        const next = { revision: String(++revision), messages: [...(current?.messages ?? []), ...append] };
        histories.set(storageKey, next);
        return { ok: true, revision: next.revision };
    };
    const create = (options = {}, factory = createRoleChatSession) => {
        const { generate = round, ...rest } = options;
        return factory({
            spaceId: 'default', autoDelayMs: 10, load, save, ...rest,
            generate: request => { calls.push(request); return generate(request); },
        });
    };
    return { create, load, save, histories, reads, calls, commits };
}

test('manual continue commits exactly one complete exchange and rejects a duplicate click', async () => {
    const { create, calls, commits } = fixture();
    const pending = deferred();
    const session = create({ generate: async request => { await pending.promise; return round(request); } });
    const states = [];
    const unsubscribe = session.subscribe(() => states.push(session.getState().phase));
    await assert.rejects(session.selectPair('a', 'a'), RangeError);
    assert.equal(session.getState().phase, 'idle');
    assert.equal(await session.selectPair('a', 'b'), true);
    assert.equal(calls.length, 0);

    const done = session.continueOnce();
    assert.equal(await session.continueOnce(), false);
    assert.equal(session.getState().phase, 'generating');
    await settle();
    assert.equal(calls.length, 1);
    assert.equal(commits.length, 0);
    pending.resolve();
    assert.equal(await done, true);
    assert.deepEqual(session.getState().messages, [message('a', '一起去散步？'), message('b', '好。')]);
    assert.equal(commits.length, 1);
    assert.deepEqual([...new Set(states)], ['loading', 'ready', 'generating']);
    unsubscribe();
    session.dispose();
});

test('multi-bubble batches preserve both speakers and reply text', async () => {
    const { create } = fixture();
    const batch = [message('b', '你好\n明天见。'), message('b', '记得带伞'), message('a', '好！')];
    const session = create({ generate: () => batch });
    await session.selectPair('b', 'a');
    assert.equal(await session.continueOnce(), true);
    assert.deepEqual(session.getState().messages, batch);
    batch[0].text = '晚到修改';
    assert.equal(session.getState().messages[0].text, '你好\n明天见。');
    session.dispose();
});

test('direction is scoped to an unordered pair and never received by the storage adapters', async () => {
    const { create, calls, reads, commits } = fixture();
    const session = create();
    await session.selectPair('a', 'b');
    session.setDirection('  讨论徒步安排  ');
    assert.equal(session.getState().direction, '讨论徒步安排');
    assert.equal(calls.length, 0);
    await session.continueOnce();
    assert.equal(calls[0].direction, '讨论徒步安排');
    assert.equal('storageKey' in calls[0], false);
    assert.deepEqual(Object.keys(reads[0]).sort(), ['pair', 'signal', 'storageKey']);
    assert.deepEqual(Object.keys(commits[0]).sort(), ['append', 'expectedRevision', 'pair', 'signal', 'storageKey']);
    assert.equal(JSON.stringify(commits[0]).includes('讨论徒步安排'), false);

    await session.selectPair('a', 'c');
    assert.equal(session.getState().direction, '');
    await session.selectPair('b', 'a');
    assert.equal(session.getState().direction, '讨论徒步安排');
    assert.deepEqual(session.getState().messages.map(row => row.speakerId), ['a', 'b']);
    session.setDirection('   ');
    await session.continueOnce();
    assert.equal(calls[1].direction, '');
    assert.deepEqual(session.getState().messages.map(row => row.speakerId), ['a', 'b', 'b', 'a']);
    session.dispose();

    const revived = create();
    await revived.selectPair('a', 'b');
    assert.equal(revived.getState().direction, '');
    assert.equal(revived.getState().messages.length, 4);
    revived.dispose();
});

test('direction changes affect the next started round', async () => {
    const { create, calls } = fixture();
    const pending = deferred();
    const session = create({ generate: async request => { await pending.promise; return round(request); } });
    await session.selectPair('a', 'b');
    session.setDirection('周末计划');
    const first = session.continueOnce();
    session.setDirection('昨天的约定');
    pending.resolve();
    assert.equal(await first, true);
    assert.equal(await session.continueOnce(), true);
    assert.deepEqual(calls.map(call => call.direction), ['周末计划', '昨天的约定']);
    session.dispose();
});

test('automatic continuation waits between rounds and lets an in-flight round finish after stopping', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { create, calls, commits } = fixture();
    const second = deferred();
    const session = create({ generate: async request => {
        if (request.messages.length) await second.promise;
        return round(request);
    } });
    await session.selectPair('a', 'b');
    session.setAutoContinue(true);
    await settle();
    assert.equal(commits.length, 1);
    assert.equal(calls.length, 1);
    t.mock.timers.tick(9);
    await settle();
    assert.equal(calls.length, 1);
    t.mock.timers.tick(1);
    await settle();
    assert.equal(calls.length, 2);
    assert.equal(commits.length, 1);
    assert.equal(await session.continueOnce(), false);

    session.setAutoContinue(false);
    assert.equal(calls[1].signal.aborted, false);
    second.resolve();
    await settle();
    assert.equal(commits.length, 2);
    t.mock.timers.tick(100);
    await settle();
    assert.equal(calls.length, 2);
    assert.equal(session.getState().autoContinue, false);
    assert.equal(session.getState().messages.length, 4);
    session.dispose();
});

test('turning off automatic continuation during the delay cancels the queued round', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { create, calls } = fixture();
    const session = create();
    await session.selectPair('a', 'b');
    session.setAutoContinue(true);
    await settle();
    session.setAutoContinue(false);
    t.mock.timers.tick(100);
    await settle();
    assert.equal(calls.length, 1);
    assert.equal(await session.continueOnce(), true);
    assert.equal(calls.length, 2);
    session.dispose();
});

test('switching the pair aborts the former generation and discards an uncooperative late result', async () => {
    const { create, calls, commits } = fixture();
    const pending = deferred();
    const session = create({ generate: async request => { await pending.promise; return round(request); } });
    await session.selectPair('a', 'b');
    session.setDirection('第一对角色的方向');
    session.setAutoContinue(true);
    await settle();
    assert.equal(calls.length, 1);
    await session.selectPair('b', 'c');
    assert.equal(calls[0].signal.aborted, true);
    pending.resolve();
    await settle();
    assert.equal(commits.length, 0);
    assert.equal(calls.length, 1);
    assert.deepEqual(session.getState().pair, { firstId: 'b', secondId: 'c' });
    assert.deepEqual(session.getState().messages, []);
    assert.equal(session.getState().direction, '');
    assert.equal(session.getState().autoContinue, false);
    session.dispose();
});

test('returning during a history load or disposing during save stops late state updates', async () => {
    const { create, load, save, commits } = fixture();
    const pendingLoad = deferred();
    const pendingSave = deferred();
    let lateLoadSignal;
    let lateSaveSignal;
    const session = create({
        load: async request => {
            if (request.pair.secondId === 'b') {
                lateLoadSignal = request.signal;
                await pendingLoad.promise;
                return { revision: 'old', messages: [message('a', '已经返回')] };
            }
            return load(request);
        },
        save: async request => {
            lateSaveSignal = request.signal;
            await pendingSave.promise;
            return save(request);
        },
    });
    const loading = session.selectPair('a', 'b');
    session.clearPair();
    assert.equal(lateLoadSignal.aborted, true);
    pendingLoad.resolve();
    assert.equal(await loading, false);
    assert.equal(session.getState().phase, 'idle');

    await session.selectPair('a', 'c');
    const generating = session.continueOnce();
    await settle();
    assert.equal(lateSaveSignal.aborted, false);
    session.dispose();
    assert.equal(lateSaveSignal.aborted, true);
    pendingSave.resolve();
    assert.equal(await generating, false);
    assert.equal(await session.continueOnce(), false);
    assert.equal(session.getState().phase, 'disposed');
    assert.deepEqual(session.getState().messages, []);
    assert.equal(commits.length, 0);
});

test('the same pair is single-flight across sessions and a different user space is independent', async () => {
    const { create, calls, commits } = fixture();
    const firstRound = deferred();
    const first = create({ generate: async request => { await firstRound.promise; return round(request); } });
    const second = create();
    const separate = create({ spaceId: 'another-user' });
    await first.selectPair('a', 'b');
    await second.selectPair('b', 'a');
    await separate.selectPair('a', 'b');
    first.setDirection('这一空间的方向');
    const active = first.continueOnce();
    assert.equal(await second.continueOnce(), false);
    assert.equal(second.getState().error.code, 'busy');
    assert.equal(await separate.continueOnce(), true);
    assert.equal(separate.getState().direction, '');
    assert.equal(commits.length, 1);
    firstRound.resolve();
    assert.equal(await active, true);
    assert.notEqual(commits[0].storageKey, commits[1].storageKey);
    assert.equal(await second.continueOnce(), true);
    assert.deepEqual(calls.at(-1).messages.map(row => row.speakerId), ['a', 'b']);
    assert.equal(commits[2].storageKey, commits[1].storageKey);
    for (const session of [first, second, separate]) session.dispose();
});

test('the browser lock prevents generation by a different runtime holding the same pair', async t => {
    const held = new Set();
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { navigator: { locks: {
        async request(key, options, work) {
            assert.deepEqual(options, { ifAvailable: true });
            if (held.has(key)) return work(null);
            held.add(key);
            try { return await work({ name: key }); } finally { held.delete(key); }
        },
    } } } });
    t.after(() => {
        if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
        else delete globalThis.window;
    });
    const { createRoleChatSession: otherRuntime } = await import('./role-chat.mjs?other-runtime');
    const { create, calls } = fixture();
    const pending = deferred();
    const first = create({ generate: async request => { await pending.promise; return round(request); } });
    const second = create({}, otherRuntime);
    await first.selectPair('a', 'b');
    await second.selectPair('b', 'a');
    const active = first.continueOnce();
    await settle();
    assert.equal(await second.continueOnce(), false);
    assert.equal(second.getState().error.code, 'busy');
    assert.equal(calls.length, 1);
    pending.resolve();
    assert.equal(await active, true);
    assert.equal(await second.continueOnce(), true);
    first.dispose();
    second.dispose();
});

test('a revision conflict discards uncommitted bubbles and retry reloads committed history', async () => {
    const { create, calls, commits, histories, save } = fixture();
    let injectConflict = true;
    const session = create({ save: request => {
        if (injectConflict) {
            injectConflict = false;
            histories.set(request.storageKey, { revision: 'other-writer', messages: [message('b', '抢先写入的历史')] });
        }
        return save(request);
    } });
    await session.selectPair('a', 'b');
    assert.equal(await session.continueOnce(), false);
    assert.equal(session.getState().error.code, 'conflict');
    assert.deepEqual(session.getState().messages, []);
    assert.equal(await session.continueOnce(), true);
    assert.deepEqual(calls[1].messages, [message('b', '抢先写入的历史')]);
    assert.deepEqual(commits.map(commit => commit.expectedRevision), [null, 'other-writer']);
    assert.equal(session.getState().messages.length, 3);
    session.dispose();
});

test('automatic continuation stops on an incomplete, extra, or unrelated speaker reply', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const malformed = [
        [message('a', '只有一边')],
        [message('a', '第一条'), message('b', '第二条'), message('a', '多一轮')],
        [message('a', '第一条'), message('player', '第三方发言')],
    ];
    for (const replies of malformed) {
        const { create, calls, commits } = fixture();
        const session = create({ generate: () => replies });
        await session.selectPair('a', 'b');
        session.setAutoContinue(true);
        await settle();
        assert.equal(session.getState().error.code, 'reply');
        assert.equal(session.getState().autoContinue, false);
        t.mock.timers.tick(100);
        await settle();
        assert.equal(calls.length, 1);
        assert.equal(commits.length, 0);
        session.dispose();
    }
});

test('failed generation and failed storage leave prior history and allow explicit retry', async () => {
    const { create, save } = fixture();
    let shouldFail = 'generate';
    const session = create({
        generate: request => { if (shouldFail === 'generate') throw new Error('服务商返回的原文'); return round(request); },
        save: request => { if (shouldFail === 'save') throw new Error('数据库内部信息'); return save(request); },
    });
    await session.selectPair('a', 'b');
    assert.equal(await session.continueOnce(), false);
    assert.equal(session.getState().error.code, 'generate');
    assert.equal(session.getState().error.message.includes('服务商返回的原文'), false);
    assert.equal(session.getState().messages.length, 0);
    shouldFail = '';
    assert.equal(await session.continueOnce(), true);
    shouldFail = 'save';
    assert.equal(await session.continueOnce(), false);
    assert.equal(session.getState().error.code, 'save');
    assert.equal(session.getState().messages.length, 2);
    shouldFail = '';
    assert.equal(await session.continueOnce(), true);
    assert.equal(session.getState().messages.length, 4);
    session.dispose();
});
