import { beforeEach, expect, it } from 'vitest';
import { openSpaceDB } from './db';
import { commitSpaceRows } from './userSpaceData';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import { archiveSecondhand, buySecondhand, confirmSecondhandReceipt, getSecondhandListing,
    listSecondhandListings, publishSecondhand, shipSecondhand } from './xiaoshoujiMarketplace';

const player = { kind: 'player' } as const;
const buyer = { kind: 'character', characterId: 'shop-buyer' } as const;

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, { assets: [], xiaoshouji_economy: [] }, true);
});

it('二手商品付款托管、卖家发货、买家收货后只结算一次', async () => {
    const listing = await publishSecondhand({ title: ' 旧书 ', description: '九成新', amountYuan: '30.00', seller: player, payoutChannel: 'alipay' });
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    await expect(buySecondhand(listing.id, buyer, 'wechat')).rejects.toMatchObject({ code: 'insufficient_funds' });
    expect((await listSecondhandListings())[0].order).toBeUndefined();
    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' }, amountCents: 5000, commandId: 'buyer-opening', at: 1 });
    const order = await buySecondhand(listing.id, buyer, 'wechat');
    expect(order.status).toBe('held');
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(2000);
    expect(await economy.getBalance({ owner: player, channel: 'alipay' })).toBe(0);
    await expect(confirmSecondhandReceipt(listing.id, buyer)).rejects.toThrow('尚未发货');
    await expect(shipSecondhand(listing.id, buyer, 'SF123')).rejects.toThrow('只有卖家');
    await shipSecondhand(listing.id, player, 'SF123');
    expect((await getSecondhandListing(listing.id))?.shipment?.tracking).toBe('SF123');
    expect((await confirmSecondhandReceipt(listing.id, buyer)).status).toBe('settled');
    expect((await confirmSecondhandReceipt(listing.id, buyer)).status).toBe('settled');
    expect(await economy.getBalance({ owner: player, channel: 'alipay' })).toBe(3000);
    expect((await listSecondhandListings())[0].order?.status).toBe('settled');
    await expect(archiveSecondhand(listing.id, player)).rejects.toThrow('已有订单');
});

it('未付款商品可由卖家下架，买家不能再付款', async () => {
    const listing = await publishSecondhand({ title: '杯子', description: '', amountYuan: '5', seller: player, payoutChannel: 'wechat' });
    await archiveSecondhand(listing.id, player);
    await expect(buySecondhand(listing.id, buyer, 'wechat')).rejects.toThrow('已下架');
});

it('同一商品并发购买与下架只能有一种结果', async () => {
    const listing = await publishSecondhand({ title: '画册', description: '', amountYuan: '10', seller: player, payoutChannel: 'alipay' });
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' }, amountCents: 1000, commandId: 'race-opening', at: 1 });
    const results = await Promise.allSettled([buySecondhand(listing.id, buyer, 'wechat'), archiveSecondhand(listing.id, player)]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const archived = (await getSecondhandListing(listing.id))?.archived;
    const order = await economy.getOrder(listing.id);
    expect(Boolean(archived)).not.toBe(Boolean(order));
});

it('玩家可以直接使用自己的钱包购买二手商品', async () => {
    const listing = await publishSecondhand({ title: '二手台灯', description: '', amountYuan: '20', seller: buyer, payoutChannel: 'alipay' });
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'wechat' }, amountCents: 5000, commandId: 'player-buyer-opening', at: 1 });
    const order = await buySecondhand(listing.id, player, 'wechat');
    expect(order.status).toBe('held');
    expect(await economy.getBalance({ owner: player, channel: 'wechat' })).toBe(3000);
    expect(await economy.getBalance({ owner: buyer, channel: 'alipay' })).toBe(0);
});

it('已确认的亲属卡可为角色购买，撤销后不能再支付', async () => {
    const seller = { kind: 'character', characterId: 'shop-seller' } as const;
    const first = await publishSecondhand({ title: '手账', description: '', amountYuan: '20', seller, payoutChannel: 'bank' });
    const second = await publishSecondhand({ title: '笔盒', description: '', amountYuan: '10', seller, payoutChannel: 'bank' });
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'alipay' }, amountCents: 5000, commandId: 'card-opening', at: 1 });
    await economy.execute({ type: 'issue-card', actor: player, cardId: 'shop-card', kind: 'family', recipient: buyer,
        terms: { channel: 'alipay', limitCents: 3000 }, commandId: 'card-issue', at: 2 });
    const payment = { kind: 'card', cardId: 'shop-card', payer: player } as const;
    await expect(buySecondhand(first.id, buyer, payment)).rejects.toMatchObject({ code: 'card_inactive' });
    await economy.execute({ type: 'accept-card', actor: buyer, cardId: 'shop-card', commandId: 'card-accept', at: 3 });
    expect((await buySecondhand(first.id, buyer, payment)).payment).toMatchObject({ cardId: 'shop-card', account: { owner: player, channel: 'alipay' } });
    expect(await economy.getBalance({ owner: player, channel: 'alipay' })).toBe(3000);
    expect((await economy.getCard('shop-card'))?.authorizations[0].usedCents).toBe(2000);
    await economy.execute({ type: 'revoke-card', actor: player, cardId: 'shop-card', commandId: 'card-revoke', at: 4 });
    await expect(buySecondhand(second.id, buyer, payment)).rejects.toMatchObject({ code: 'card_inactive' });
    expect(await economy.getOrder(second.id)).toBeUndefined();
});
