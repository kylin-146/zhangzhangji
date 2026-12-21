import { beforeEach, expect, it } from 'vitest';
import { DB, openSpaceDB } from '../db';
import { commitSpaceRows, readSpaceStore } from '../userSpaceData';
import { createEconomy } from './economy';
import { createIndexedDbEconomyStore } from './indexedDb';
import { replayEconomyMemories, syncEconomyGiftEvent } from './memoryBridge';
import { loadCharacterContextMessages } from '../chatContextRange';
import { buySecondhand, confirmSecondhandReceipt, publishSecondhand, shipSecondhand } from '../xiaoshoujiMarketplace';
import { buyProperty, listProperties } from '../xiaoshoujiProperties';

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, {
        characters: [{ id: 'gift-a', name: '阿青', avatar: '', description: '', memories: [] }],
        xiaoshouji_economy: [], messages: [],
    }, true);
});

it('二手订单付款与收货写入角色记忆，重放后不重复', async () => {
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    const player = { kind: 'player' } as const;
    const buyer = { kind: 'character', characterId: 'gift-a' } as const;
    const listing = await publishSecondhand({ title: '旧相机', description: '', amountYuan: '30', seller: player, payoutChannel: 'alipay' });
    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' }, amountCents: 4000, commandId: 'order-opening', at: 1 });
    await buySecondhand(listing.id, buyer, 'wechat');
    await shipSecondhand(listing.id, player, '顺丰 123');
    await confirmSecondhandReceipt(listing.id, buyer);
    await replayEconomyMemories();
    const memories = (await DB.getCharacter('gift-a'))?.memories ?? [];
    expect(memories).toHaveLength(2);
    expect(memories.map(memory => memory.summary)).toEqual([
        expect.stringContaining('货款正由订单托管'),
        expect.stringContaining('已结算'),
    ]);
    const messages = (await readSpaceStore<any>(await openSpaceDB('default'), 'messages'))
        .filter(message => message.charId === 'gift-a' && message.metadata?.source === 'xiaoshouji-economy');
    expect(messages).toHaveLength(2);
    expect(await economy.getBalance({ owner: player, channel: 'alipay' })).toBe(3000);
});

it('角色买房余额不足不成交；足额后写产权、流水和一次记忆', async () => {
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    const buyer = { kind: 'character', characterId: 'gift-a' } as const;
    const propertyId = 'city-riverside-studio';
    await expect(buyProperty(propertyId, buyer, 'wechat')).rejects.toMatchObject({ code: 'insufficient_funds' });
    expect(await economy.getProperty(propertyId)).toBeUndefined();
    expect((await DB.getCharacter('gift-a'))?.memories).toEqual([]);
    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'alipay' }, amountCents: 100_000, commandId: 'home-opening', at: 1 });
    await expect(buyProperty(propertyId, buyer, 'wechat')).rejects.toMatchObject({ code: 'insufficient_funds' });
    await economy.execute({ type: 'transfer', actor: buyer, fromChannel: 'alipay', to: { owner: buyer, channel: 'wechat' }, amountCents: 80_000, commandId: 'home-transfer', at: 2 });
    const ownership = await buyProperty(propertyId, buyer, 'wechat');
    expect(ownership.owner).toEqual(buyer);
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(0);
    expect((await listProperties()).find(row => row.property.id === propertyId)?.ownership).toEqual(ownership);
    expect((await economy.listLedger({ owner: buyer, channel: 'wechat' })).some(row => row.deltaCents === -80_000)).toBe(true);
    await replayEconomyMemories();
    expect((await DB.getCharacter('gift-a'))?.memories).toHaveLength(1);
    expect((await DB.getCharacter('gift-a'))?.memories?.[0].summary).toContain('河畔单身公寓');
    const messages = (await readSpaceStore<any>(await openSpaceDB('default'), 'messages'))
        .filter(message => message.charId === 'gift-a' && message.metadata?.source === 'xiaoshouji-economy');
    expect(messages).toHaveLength(1);
});

it('角色可用已授权双人卡购房，扣出资方账户并保留角色产权', async () => {
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    const player = { kind: 'player' } as const;
    const buyer = { kind: 'character', characterId: 'gift-a' } as const;
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'bank' }, amountCents: 100_000, commandId: 'couple-opening', at: 1 });
    await economy.execute({ type: 'issue-card', actor: player, cardId: 'home-couple', kind: 'couple', recipient: buyer,
        terms: { channel: 'bank', limitCents: 90_000 }, commandId: 'couple-issue', at: 2 });
    await economy.execute({ type: 'accept-card', actor: buyer, cardId: 'home-couple', terms: { channel: 'wechat', limitCents: 1000 }, commandId: 'couple-accept', at: 3 });
    const ownership = await buyProperty('city-riverside-studio', buyer, { kind: 'card', cardId: 'home-couple', payer: player });
    expect(ownership.owner).toEqual(buyer);
    expect(ownership.payment).toMatchObject({ cardId: 'home-couple', account: { owner: player, channel: 'bank' } });
    expect(await economy.getBalance({ owner: player, channel: 'bank' })).toBe(20_000);
    expect((await economy.getCard('home-couple'))?.authorizations[0].usedCents).toBe(80_000);
    expect((await DB.getCharacter('gift-a'))?.memories).toHaveLength(1);
});

it('只为已提交的转赠写角色记忆和聊天记录，补写与重放不重复', async () => {
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    const player = { kind: 'player' } as const;
    const character = { kind: 'character', characterId: 'gift-a' } as const;
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'alipay' }, amountCents: 5000, commandId: 'gift-opening', at: 1 });
    await expect(economy.execute({ type: 'send-gift', actor: player, fromChannel: 'wechat', to: { owner: character, channel: 'bank' }, amountCents: 1200, commandId: 'unfunded', at: 2 }))
        .rejects.toMatchObject({ code: 'insufficient_funds' });
    expect((await DB.getCharacter('gift-a'))?.memories).toEqual([]);
    await economy.execute({ type: 'transfer', actor: player, fromChannel: 'alipay', to: { owner: player, channel: 'wechat' }, amountCents: 2000, commandId: 'gift-move', at: 3 });
    const gift = (await economy.execute({ type: 'send-gift', actor: player, fromChannel: 'wechat', to: { owner: character, channel: 'bank' }, amountCents: 1200, commandId: 'funded', at: 4 })).event;
    // The transaction is durable before the projection. Startup replay repairs this gap.
    expect((await DB.getCharacter('gift-a'))?.memories).toEqual([]);
    await replayEconomyMemories();
    await syncEconomyGiftEvent(gift);
    await replayEconomyMemories();
    const memories = (await DB.getCharacter('gift-a'))?.memories ?? [];
    expect(memories).toHaveLength(1);
    expect(memories[0].id).toBe(`xiaoshouji-economy-gift:${gift.sequence}:gift-a`);
    expect(memories[0].summary).toContain('12.00');
    const messages = (await readSpaceStore<any>(await openSpaceDB('default'), 'messages'))
        .filter(message => message.charId === 'gift-a' && message.metadata?.source === 'xiaoshouji-economy');
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ type: 'text', content: memories[0].summary });
    expect((await loadCharacterContextMessages((await DB.getCharacter('gift-a'))!)).some(message => message.content === memories[0].summary)).toBe(true);
});
