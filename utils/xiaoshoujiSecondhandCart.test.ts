import { beforeEach, expect, it } from 'vitest';
import { openSpaceDB } from './db';
import { commitSpaceRows } from './userSpaceData';
import { readSecondhandCart, saveSecondhandCart } from './xiaoshoujiSecondhandCart';
import { approveSecondhandProxy, buySecondhand, getSecondhandOrder, listSecondhandListings, publishSecondhand, requestSecondhandProxy } from './xiaoshoujiMarketplace';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';

const player = { kind: 'player' } as const;
const seller = { kind: 'character', characterId: 'seller-secondhand' } as const;
const payer = { kind: 'character', characterId: 'payer-secondhand' } as const;
const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, { characters: [], groups: [], messages: [], assets: [], xiaoshouji_economy: [] }, true);
});

it('购物车去重保存，重读仍保留，移出后不会残留', async () => {
    expect(await readSecondhandCart()).toEqual([]);
    expect(await saveSecondhandCart(['old-camera', 'old-camera', '', 'desk-lamp'])).toEqual(['old-camera', 'desk-lamp']);
    expect(await readSecondhandCart()).toEqual(['old-camera', 'desk-lamp']);
    await saveSecondhandCart(['desk-lamp']);
    expect(await readSecondhandCart()).toEqual(['desk-lamp']);
});

it('玩家向角色申请代付，角色审批后下单，刷新商品仍保留订单与代付状态', async () => {
    const listing = await publishSecondhand({ title: '二手相机', description: '九成新', amountYuan: '30', seller, payoutChannel: 'alipay', category: 'camera' });
    await economy.execute({ type: 'open-balance', account: { owner: payer, channel: 'wechat' }, amountCents: 5000, commandId: 'payer-topup', at: 1 });
    const requested = await requestSecondhandProxy(listing.id, player, payer, 'wechat');
    expect(requested.status).toBe('pending');
    expect((await listSecondhandListings()).find(row => row.listing.id === listing.id)?.proxyRequests[0].status).toBe('pending');
    const approved = await approveSecondhandProxy(listing.id, player, payer);
    expect(approved.status).toBe('approved');
    expect(await getSecondhandOrder(listing.id)).toBeUndefined();
    const order = await buySecondhand(listing.id, player, { kind: 'order-proxy', payer });
    expect(order.status).toBe('held');
    expect((await listSecondhandListings()).find(row => row.listing.id === listing.id)).toMatchObject({ order: { status: 'held' }, proxyRequests: [{ status: 'used' }] });
    expect(await economy.getBalance({ owner: payer, channel: 'wechat' })).toBe(2000);
});
