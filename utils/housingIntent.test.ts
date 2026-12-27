import { beforeEach, expect, it } from 'vitest';
import { DB, openSpaceDB } from './db';
import { commitSpaceRows } from './userSpaceData';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import { executeHousingIntents, extractHousingIntents } from './housingIntent';
import { ChatPrompts } from './chatPrompts';
import { listHousingDecisions, listHousingResults } from './xiaoshoujiProperties';

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, { characters: [{ id: 'housing-intent-actor', name: '阿岚', avatar: '', description: '', memories: [] }],
        assets: [], xiaoshouji_economy: [], messages: [] }, true);
});

it('private-chat model receives exact built-in property IDs and the deliberate purchase grammar', async () => {
    const character = (await DB.getCharacter('housing-intent-actor'))!;
    const prompt = await ChatPrompts.buildSystemPrompt(character, {name:'玩家'} as any, [], [], [], []);
    expect(prompt).toContain('city-riverside-studio');
    expect(prompt).toContain('city-garden-flat');
    expect(prompt).toContain('[[HOUSING_BUY: 房源编号 | wechat]]');
    expect(prompt).toContain('仅讨论、看房或转述别人意愿时不输出');
});

it('ordinary conversation and malformed action never create a purchase', async () => {
    expect(extractHousingIntents('我想看看房子，改天再买')).toMatchObject({ intents: [] });
    expect(extractHousingIntents('[[HOUSING_BUY: city-riverside-studio | player]]')).toMatchObject({ intents: [] });
    expect((await executeHousingIntents({ text: '我想看看房子', characterId: 'housing-intent-actor',
        source: 'private_chat', eventKey: 'chat-1', at: 1 })).outcomes).toEqual([]);
    expect(await listHousingDecisions()).toEqual([]);
});

it('explicit action is durable and replay-safe; insufficient funds can be retried after funding', async () => {
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    const input = { text: '我想住在这里。\n[[HOUSING_BUY: city-riverside-studio | wechat]]',
        characterId: 'housing-intent-actor', source: 'private_chat', eventKey: 'same-message', at: 100 };
    const first = await executeHousingIntents(input);
    expect(first.text).toBe('我想住在这里。');
    expect(first.outcomes[0].decision.status).toBe('insufficient-funds');
    expect(await listHousingDecisions()).toHaveLength(1);
    expect(await listHousingResults()).toEqual([]);
    await economy.execute({ type: 'open-balance', account: { owner: { kind: 'character', characterId: input.characterId }, channel: 'wechat' },
        amountCents: 100_000, commandId: 'housing-intent-funding', at: 101 });
    const { retryHousingDecision } = await import('./xiaoshoujiProperties');
    expect((await retryHousingDecision(first.outcomes[0].decision.eventId)).decision.status).toBe('purchased');
    expect((await executeHousingIntents(input)).outcomes[0].decision.status).toBe('purchased');
    expect(await listHousingResults()).toHaveLength(1);
    expect((await economy.listEvents()).filter(event => event.type === 'property-purchased')).toHaveLength(1);
    expect(await economy.getBalance({ owner: { kind: 'character', characterId: input.characterId }, channel: 'wechat' })).toBe(20_000);
    expect((await DB.getCharacter(input.characterId))?.memories).toHaveLength(1);
});
