import { beforeEach, expect, it, vi } from 'vitest';
import { DB, openSpaceDB } from './db';
import { commitSpaceRows, readSpaceStore } from './userSpaceData';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import {
    applyHousingDecision, enqueueHousingDecision, listHousingDecisions, listHousingResults, processPendingHousingDecisions,
    retryHousingDecision,
} from './xiaoshoujiProperties';
import type { HousingDecisionInput } from './xiaoshoujiPropertiesRecords';

const buyer = { kind: 'character', characterId: 'housing-buyer' } as const;
const propertyId = 'city-riverside-studio';
const eventId = 'activity-task-a07-1';
const decision: HousingDecisionInput = {
    eventId, characterId: 'housing-buyer', propertyId,
    payment: { kind: 'wallet', channel: 'wechat' }, at: 1_797_650_000_000, source: 'free_roam',
};

const openEconomy = () => createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
const characterMemories = async () => (await DB.getCharacter('housing-buyer'))?.memories ?? [];
const economyMessages = async () => (await readSpaceStore<any>(await openSpaceDB('default'), 'messages'))
    .filter(message => message.charId === 'housing-buyer' && message.metadata?.source === 'xiaoshouji-economy');

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, {
        characters: [{ id: 'housing-buyer', name: '阿岚', avatar: '', description: '', memories: [] }],
        assets: [], xiaoshouji_economy: [], messages: [],
    }, true);
});

it('由实际事件触发角色购房：余额不足不成交不扣款，补足后同事件重试只成交一次', async () => {
    const economy = openEconomy();
    const rejected = await applyHousingDecision(decision);
    expect(rejected.decision).toMatchObject({ status: 'insufficient-funds', attempts: 1 });
    expect(rejected.error).toMatchObject({ code: 'insufficient_funds' });
    expect(rejected.ownership).toBeUndefined();
    expect(rejected.result).toBeUndefined();
    expect(await economy.getProperty(propertyId)).toBeUndefined();
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(0);
    expect(await economy.listEvents()).toEqual([]);
    expect(await economy.listLedger({ owner: buyer, channel: 'wechat' })).toEqual([]);
    expect(await characterMemories()).toEqual([]);
    expect(await economyMessages()).toEqual([]);
    expect(await listHousingResults()).toEqual([]);
    const rejectedRecord = (await listHousingDecisions()).find(item => item.eventId === eventId);
    expect(rejectedRecord).toMatchObject({ status: 'insufficient-funds', attempts: 1 });
    expect(rejectedRecord?.economySequence).toBeUndefined();

    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' },
        amountCents: 100_000, commandId: 'activity-income', at: decision.at - 1 });
    const succeeded = await retryHousingDecision(eventId);
    expect(succeeded.decision).toMatchObject({ status: 'purchased', attempts: 2 });
    expect(succeeded.ownership).toMatchObject({ owner: buyer, amountCents: 80_000 });
    expect(succeeded.result).toMatchObject({ eventId, sequence: succeeded.decision.economySequence, ownerName: '阿岚' });
    expect(succeeded.result?.narrative).toContain('阿岚');
    expect(succeeded.result?.narrative).toContain('河畔单身公寓');
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(20_000);
    expect(await economy.getProperty(propertyId)).toMatchObject({ owner: buyer, amountCents: 80_000 });
    expect((await economy.listLedger({ owner: buyer, channel: 'wechat' })).map(entry => entry.deltaCents))
        .toEqual([100_000, -80_000]);
    expect(await characterMemories()).toHaveLength(1);
    expect((await characterMemories())[0].summary).toContain('河畔单身公寓');
    expect(await economyMessages()).toHaveLength(1);
    expect(await listHousingResults()).toHaveLength(1);

    // Retrying the same event from two callers (including after a restart) must not charge or write twice.
    const [again, racing] = await Promise.all([applyHousingDecision(decision), retryHousingDecision(eventId)]);
    expect(again.decision.economySequence).toBe(succeeded.decision.economySequence);
    expect(racing.decision.economySequence).toBe(succeeded.decision.economySequence);
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(20_000);
    expect((await economy.listEvents()).filter(event => event.type === 'property-purchased')).toHaveLength(1);
    expect(await economy.listLedger({ owner: buyer, channel: 'wechat' })).toHaveLength(2);
    expect(await characterMemories()).toHaveLength(1);
    expect(await economyMessages()).toHaveLength(1);
    expect(await listHousingResults()).toHaveLength(1);
    await expect(applyHousingDecision({ ...decision,
        payment: { kind: 'wallet', channel: 'alipay' } })).rejects.toMatchObject({ code: 'idempotency_conflict' });

    // A different event can never buy the already-owned property or charge the buyer again.
    const duplicate = await applyHousingDecision({ ...decision, eventId: 'activity-task-a07-2' });
    expect(duplicate.decision.status).toBe('failed');
    expect(duplicate.error).toMatchObject({ code: 'property_owned' });
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(20_000);
    expect((await economy.listEvents()).filter(event => event.type === 'property-purchased')).toHaveLength(1);
    expect(await characterMemories()).toHaveLength(1);
});

it('待处理决定在重启后从本地记录恢复，重复启动不重复扣款、产权或记忆', async () => {
    const economy = openEconomy();
    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' },
        amountCents: 100_000, commandId: 'restart-funding', at: decision.at - 1 });
    const queued = await enqueueHousingDecision(decision);
    expect(queued).toMatchObject({ status: 'pending', attempts: 0 });
    expect(await economy.getProperty(propertyId)).toBeUndefined();
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(100_000);
    expect(await characterMemories()).toEqual([]);

    vi.resetModules();
    const restarted = await import('./xiaoshoujiProperties');
    const recovered = await restarted.processPendingHousingDecisions();
    expect(recovered).toHaveLength(1);
    expect(recovered[0].decision).toMatchObject({ status: 'purchased', eventId });
    expect(recovered[0].result?.narrative).toContain('河畔单身公寓');
    const afterRestart = openEconomy();
    expect(await afterRestart.getBalance({ owner: buyer, channel: 'wechat' })).toBe(20_000);
    expect(await afterRestart.getProperty(propertyId)).toMatchObject({ owner: buyer });
    expect(await characterMemories()).toHaveLength(1);
    expect(await economyMessages()).toHaveLength(1);
    expect(await restarted.listHousingResults()).toHaveLength(1);

    vi.resetModules();
    const restartedAgain = await import('./xiaoshoujiProperties');
    expect(await restartedAgain.processPendingHousingDecisions()).toEqual([]);
    const replayed = await restartedAgain.retryHousingDecision(eventId);
    expect(replayed.decision.status).toBe('purchased');
    expect(await afterRestart.getBalance({ owner: buyer, channel: 'wechat' })).toBe(20_000);
    expect((await afterRestart.listEvents()).filter(event => event.type === 'property-purchased')).toHaveLength(1);
    expect(await characterMemories()).toHaveLength(1);
    expect(await economyMessages()).toHaveLength(1);
    expect(await restartedAgain.listHousingResults()).toHaveLength(1);
});

it('已扣款但剧情与记忆未落盘时，重开按已提交事件补写且不重复扣款', async () => {
    const economy = openEconomy();
    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' },
        amountCents: 100_000, commandId: 'crash-funding', at: decision.at - 1 });
    const committed = await economy.execute({ type: 'buy-property', actor: buyer, propertyId,
        payment: { kind: 'wallet', channel: 'wechat' }, amountCents: 80_000,
        commandId: 'xiaoshouji-housing:pre-crash-event', at: decision.at });
    expect(committed.event.type).toBe('property-purchased');
    expect(await characterMemories()).toEqual([]);
    expect(await listHousingResults()).toEqual([]);

    vi.resetModules();
    const { replayEconomyMemories } = await import('./xiaoshoujiEconomy/memoryBridge');
    await replayEconomyMemories();
    expect(await characterMemories()).toHaveLength(1);
    const properties = await import('./xiaoshoujiProperties');
    const results = await properties.listHousingResults();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
        commandId: 'xiaoshouji-housing:pre-crash-event', eventId: 'pre-crash-event', sequence: committed.event.sequence,
    });
    expect(results[0].narrative).toContain('河畔单身公寓');
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(20_000);

    await replayEconomyMemories();
    expect(await characterMemories()).toHaveLength(1);
    expect(await economyMessages()).toHaveLength(1);
    expect(await properties.listHousingResults()).toHaveLength(1);
    expect((await economy.listEvents()).filter(event => event.type === 'property-purchased')).toHaveLength(1);
});
