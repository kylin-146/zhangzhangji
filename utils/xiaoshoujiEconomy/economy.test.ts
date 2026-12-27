import { afterEach, beforeEach, expect, it } from 'vitest';
import { indexedDB } from 'fake-indexeddb';
import { createEconomy, createIndexedDbEconomyStore, ECONOMY_STORE_NAME } from './index.ts';
import type { EconomyAccountRef, EconomyOwner } from './types.ts';

const player: EconomyOwner = { kind: 'player' };
const buyer: EconomyOwner = { kind: 'character', characterId: 'buyer' };
const playerAlipay: EconomyAccountRef = { owner: player, channel: 'alipay' };
const playerWechat: EconomyAccountRef = { owner: player, channel: 'wechat' };
const buyerWechat: EconomyAccountRef = { owner: buyer, channel: 'wechat' };
const time = 1797650000000;
let db: IDBDatabase;
let economy: ReturnType<typeof createEconomy>;

beforeEach(async () => {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(`economy-${crypto.randomUUID()}`, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(ECONOMY_STORE_NAME, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    economy = createEconomy(createIndexedDbEconomyStore(() => db));
});
afterEach(() => db?.close());

async function seed(account: EconomyAccountRef, amountCents: number, commandId = 'seed') {
    await economy.execute({ type: 'open-balance', account, amountCents, commandId, at: time });
}

it('keeps channels and roles distinct and records an explicit transfer before gifting', async () => {
    await seed(playerAlipay, 10_000);
    const gift = { type: 'send-gift', actor: player, fromChannel: 'wechat', to: buyerWechat, amountCents: 3_000, commandId: 'gift', at: time } as const;
    await expect(economy.execute(gift)).rejects.toMatchObject({ code: 'insufficient_funds' });
    expect(await economy.listEvents()).toHaveLength(1);
    await economy.execute({ type: 'transfer', actor: player, fromChannel: 'alipay', to: playerWechat, amountCents: 3_000, commandId: 'transfer', at: time });
    const paid = await economy.execute(gift);
    expect(await economy.execute({ ...gift, at: time + 1 })).toMatchObject({ event: paid.event, replayed: true });
    await expect(economy.execute({ ...gift, amountCents: 1 })).rejects.toMatchObject({ code: 'idempotency_conflict' });
    expect(await economy.getBalances(player)).toEqual({ alipay: 7_000, wechat: 0, bank: 0 });
    expect(await economy.getBalance(buyerWechat)).toBe(3_000);
});

it('settles escrow only once even when receipt confirmations race with distinct IDs', async () => {
    await seed(buyerWechat, 10_000);
    await economy.execute({ type: 'fund-order', actor: buyer, orderId: 'o1', seller: playerAlipay, payment: { kind: 'wallet', channel: 'wechat' }, amountCents: 2_000, commandId: 'pay', at: time });
    expect(await economy.getOrder('o1')).toMatchObject({ status: 'held' });
    expect(await economy.getBalance(playerAlipay)).toBe(0);
    expect(await economy.getBalance(buyerWechat)).toBe(8_000);
    const confirm = { type: 'confirm-receipt', actor: buyer, orderId: 'o1', at: time } as const;
    await expect(economy.execute({ ...confirm, actor: player, commandId: 'seller-confirm' })).rejects.toMatchObject({ code: 'not_authorized' });
    const results = await Promise.all(['confirm-a', 'confirm-b'].map(commandId => economy.execute({ ...confirm, commandId })));
    expect(results.map(item => item.event.sequence)).toEqual([3, 3]);
    expect(results.filter(item => item.replayed)).toHaveLength(1);
    expect(await economy.getBalance(playerAlipay)).toBe(2_000);
    expect(await economy.listLedger(playerAlipay)).toHaveLength(1);
});

it('serializes purchases and never creates ownership for an unfunded purchase', async () => {
    await seed(buyerWechat, 5_000);
    const results = await Promise.allSettled(['home-a', 'home-b'].map(propertyId => economy.execute({ type: 'buy-property', actor: buyer, propertyId, payment: { kind: 'wallet', channel: 'wechat' }, amountCents: 4_000, commandId: propertyId, at: time })));
    expect(results.filter(item => item.status === 'fulfilled')).toHaveLength(1);
    expect(results.find(item => item.status === 'rejected')).toMatchObject({ reason: { code: 'insufficient_funds' } });
    expect((await Promise.all(['home-a', 'home-b'].map(id => economy.getProperty(id)))).filter(Boolean)).toHaveLength(1);
    expect(await economy.getBalance(buyerWechat)).toBe(1_000);
    expect((await economy.listEvents({ afterSequence: 1, limit: 1 })).map(event => event.type)).toEqual(['property-purchased']);
});

it('transfers property ownership on resale and credits the seller only once', async () => {
    await seed(buyerWechat, 9_000);
    await seed({ owner: player, channel: 'alipay' }, 10_000, 'seed-player');
    await economy.execute({ type: 'buy-property', actor: buyer, propertyId: 'resale-home',
        payment: { kind: 'wallet', channel: 'wechat' }, amountCents: 3_000, commandId: 'resale-buy', at: time });
    const resale = { type: 'sell-property', actor: buyer, buyer: player, propertyId: 'resale-home',
        payment: { kind: 'wallet', channel: 'alipay' }, amountCents: 4_000, toChannel: 'wechat',
        commandId: 'resale-sell', at: time + 1 } as const;
    const result = await economy.execute(resale);
    expect(result.event.type).toBe('property-resold');
    expect((await economy.getProperty('resale-home'))?.owner).toEqual(player);
    expect(await economy.getBalance(buyerWechat)).toBe(10_000);
    expect(await economy.getBalance(playerAlipay)).toBe(6_000);
    await expect(economy.execute({ ...resale, commandId: 'resale-sell-again', at: time + 2 }))
        .rejects.toMatchObject({ code: 'not_authorized' });
    expect(await economy.execute({ ...resale, at: time + 3 })).toMatchObject({ replayed: true });
});

it('enforces opt-in, spending caps and revocation on a family card', async () => {
    await seed(playerAlipay, 5_000);
    const cardId = 'family';
    await economy.execute({ type: 'issue-card', actor: player, cardId, kind: 'family', recipient: buyer, terms: { channel: 'alipay', limitCents: 1_000 }, commandId: 'issue', at: time });
    expect((await economy.listCards()).map(card => card.cardId)).toEqual([cardId]);
    const charge = { type: 'buy-property', actor: buyer, propertyId: 'home-card', payment: { kind: 'card', cardId, payer: player }, amountCents: 700, commandId: 'card-purchase', at: time } as const;
    await expect(economy.execute(charge)).rejects.toMatchObject({ code: 'card_inactive' });
    await economy.execute({ type: 'accept-card', actor: buyer, cardId, commandId: 'accept', at: time });
    await economy.execute(charge);
    expect(await economy.getBalance(playerAlipay)).toBe(4_300);
    expect(await economy.getBalance(buyerWechat)).toBe(0);
    await expect(economy.execute({ ...charge, propertyId: 'over-cap', commandId: 'over-cap' })).rejects.toMatchObject({ code: 'card_limit_exceeded' });
    await economy.execute({ type: 'revoke-card', actor: buyer, cardId, commandId: 'revoke', at: time });
    await expect(economy.execute({ ...charge, amountCents: 100, propertyId: 'after-revoke', commandId: 'after-revoke' })).rejects.toMatchObject({ code: 'card_inactive' });
    expect(await economy.getCard(cardId)).toMatchObject({ status: 'revoked', authorizations: [{ usedCents: 700 }] });
});

it('accrues savings once per day and preserves principal across a partial withdrawal', async () => {
    await seed(playerAlipay, 100_000);
    await economy.execute({ type: 'deposit-savings', actor: player, amountCents: 50_000, commandId: 'deposit', at: time });
    const nextDay = time + 86400000;
    const accrued = await economy.execute({ type: 'accrue-savings', actor: player, commandId: 'interest', at: nextDay });
    expect(accrued.event.type).toBe('savings-accrued');
    const afterFirst = await economy.getSavings(player);
    expect(afterFirst.principalCents).toBeGreaterThanOrEqual(50_000);
    await economy.execute({ type: 'accrue-savings', actor: player, commandId: 'interest-again', at: nextDay });
    expect((await economy.getSavings(player)).principalCents).toBe(afterFirst.principalCents);
    await economy.execute({ type: 'withdraw-savings', actor: player, amountCents: 10_000, commandId: 'withdraw', at: nextDay });
    expect(await economy.getBalance(playerAlipay)).toBe(60_000);
    expect((await economy.getSavings(player)).principalCents).toBe(afterFirst.principalCents - 10_000);
});

it('requires payer approval scoped to a matching order before proxy payment', async () => {
    await seed(playerAlipay, 8_000);
    const sellerAccount: EconomyAccountRef = { owner: { kind: 'character', characterId: 'seller' }, channel: 'wechat' };
    const request = { type: 'request-order-proxy', actor: buyer, orderId: 'proxy-order', seller: sellerAccount,
        payer: player, channel: 'alipay', amountCents: 2_000, commandId: 'proxy-request', at: time } as const;
    await economy.execute(request);
    const pay = { type: 'fund-order', actor: buyer, orderId: 'proxy-order', seller: sellerAccount,
        payment: { kind: 'order-proxy', payer: player }, amountCents: 2_000, commandId: 'proxy-pay', at: time } as const;
    await expect(economy.execute(pay)).rejects.toMatchObject({ code: 'proxy_inactive' });
    await expect(economy.execute({ type: 'approve-order-proxy', actor: buyer, orderId: 'proxy-order', buyer,
        commandId: 'wrong-payer', at: time })).rejects.toMatchObject({ code: 'not_authorized' });
    await economy.execute({ type: 'approve-order-proxy', actor: player, orderId: 'proxy-order', buyer,
        commandId: 'proxy-approval', at: time });
    await expect(economy.execute({ ...pay, amountCents: 2_001, commandId: 'wrong-amount' })).rejects.toMatchObject({ code: 'invalid_input' });
    await economy.execute(pay);
    expect(await economy.getBalance(playerAlipay)).toBe(6_000);
    expect((await economy.getOrderProxy('proxy-order', buyer))?.status).toBe('used');
    expect((await economy.getOrder('proxy-order'))?.buyer).toEqual(buyer);
});

it('rolls back an already-performed debit if the recipient balance would overflow', async () => {
    await seed(playerAlipay, 10_000);
    await seed(playerWechat, Number.MAX_SAFE_INTEGER, 'seed-full');
    await expect(economy.execute({ type: 'transfer', actor: player, fromChannel: 'alipay', to: playerWechat, amountCents: 1, commandId: 'failed', at: time })).rejects.toMatchObject({ code: 'balance_overflow' });
    expect(await economy.getBalance(playerAlipay)).toBe(10_000);
    expect(await economy.listEvents()).toHaveLength(2);
});

it('A06 requires an explicit Alipay-to-WeChat transfer before funding and records recipient ledger', async () => {
    await seed(playerAlipay, 10_000);
    const fund = { type: 'fund-packet', packetId: 'a06-1', groupId: 'group-a06', actor: player,
        fromChannel: 'wechat', totalCents: 3_000, shares: 1, packetType: 'direct', target: buyer,
        expiresAt: time + 86_400_000, commandId: 'fund-a06', at: time } as const;
    await expect(economy.execute(fund)).rejects.toMatchObject({ code: 'insufficient_funds' });
    expect(await economy.getPacket('a06-1')).toBeUndefined();
    await economy.execute({ type: 'transfer', actor: player, fromChannel: 'alipay',
        to: playerWechat, amountCents: 3_000, commandId: 'move-a06', at: time });
    await economy.execute(fund);
    expect(await economy.getBalances(player)).toEqual({ alipay: 7_000, wechat: 0, bank: 0 });
    const claimed = await economy.execute({ type: 'claim-packet', packetId: 'a06-1', actor: buyer,
        toChannel: 'wechat', commandId: 'claim-a06', at: time + 1 });
    expect(claimed.event).toMatchObject({ type: 'packet-claimed', amountCents: 3_000 });
    expect(await economy.getBalance(buyerWechat)).toBe(3_000);
    expect((await economy.listLedger(buyerWechat)).map(entry => [entry.eventType, entry.deltaCents]))
        .toEqual([['packet-claimed', 3_000]]);
    expect((await economy.listLedger(playerWechat)).map(entry => [entry.eventType, entry.deltaCents]))
        .toEqual([['transfer-posted', 3_000], ['packet-funded', -3_000]]);
});

it('holds a group packet in escrow, splits cents exactly, rejects duplicate claims and preserves idempotency', async () => {
    await seed(playerWechat, 10);
    const fund = { type: 'fund-packet', packetId: 'packet-1', groupId: 'group-1', actor: player,
        fromChannel: 'wechat', totalCents: 5, shares: 3, packetType: 'lucky', expiresAt: time + 86_400_000,
        commandId: 'fund-1', at: time } as const;
    const funded = await economy.execute(fund);
    expect(funded.event.type).toBe('packet-funded');
    expect(await economy.execute(fund)).toMatchObject({ replayed: true, event: funded.event });
    expect(await economy.getBalance(playerWechat)).toBe(5);
    const claim = (actor: EconomyOwner, commandId: string) => economy.execute({ type: 'claim-packet', packetId: 'packet-1',
        actor, toChannel: 'wechat', commandId, at: time + 1 });
    const first = await claim(buyer, 'claim-buyer');
    expect(first.event).toMatchObject({ type: 'packet-claimed', amountCents: 1 });
    await expect(claim(buyer, 'claim-buyer-again')).rejects.toMatchObject({ code: 'packet_already_claimed' });
    const second: EconomyOwner = { kind: 'character', characterId: 'second' };
    const results = await Promise.all([claim(second, 'claim-second'), claim(player, 'claim-player')]);
    expect(results.map(item => item.event.type)).toEqual(['packet-claimed', 'packet-claimed']);
    expect(await economy.getPacket('packet-1')).toMatchObject({ status: 'done', remainingCents: 0,
        claims: [{ amountCents: 1 }, { amountCents: 2 }, { amountCents: 2 }] });
    expect(await economy.getBalance(buyerWechat)).toBe(1);
    expect(await economy.getBalance({ owner: second, channel: 'wechat' })).toBe(2);
    expect(await economy.getBalance(playerWechat)).toBe(7);
    expect((await economy.listEvents()).filter(event => event.type === 'packet-claimed')).toHaveLength(3);
});

it('rejects unfunded packets and refunds a direct packet once on target return', async () => {
    const fund = { type: 'fund-packet', packetId: 'direct-1', groupId: 'group-1', actor: player,
        fromChannel: 'alipay', totalCents: 200, shares: 1, packetType: 'direct', target: buyer,
        expiresAt: time + 86_400_000, commandId: 'fund-direct', at: time } as const;
    await expect(economy.execute(fund)).rejects.toMatchObject({ code: 'insufficient_funds' });
    expect(await economy.getPacket('direct-1')).toBeUndefined();
    await seed(playerAlipay, 200);
    await economy.execute(fund);
    await expect(economy.execute({ type: 'return-packet', packetId: 'direct-1', actor: player,
        commandId: 'wrong-return', at: time + 1 })).rejects.toMatchObject({ code: 'not_authorized' });
    const returned = await economy.execute({ type: 'return-packet', packetId: 'direct-1', actor: buyer,
        commandId: 'return-direct', at: time + 1 });
    expect(returned.event).toMatchObject({ type: 'packet-returned', amountCents: 200 });
    expect(await economy.getBalance(playerAlipay)).toBe(200);
    expect(await economy.execute({ type: 'return-packet', packetId: 'direct-1', actor: buyer,
        commandId: 'return-direct', at: time + 1 })).toMatchObject({ replayed: true });
    await expect(economy.execute({ type: 'claim-packet', packetId: 'direct-1', actor: buyer,
        toChannel: 'wechat', commandId: 'claim-after-return', at: time + 2 })).rejects.toMatchObject({ code: 'packet_not_pending' });
});

it('expires an only partly claimed packet and returns the remaining cents to its sender', async () => {
    await seed(playerWechat, 100);
    await economy.execute({ type: 'fund-packet', packetId: 'expiry-1', groupId: 'group-1', actor: player,
        fromChannel: 'wechat', totalCents: 100, shares: 2, packetType: 'lucky', expiresAt: time + 100,
        commandId: 'fund-expiry', at: time });
    await economy.execute({ type: 'claim-packet', packetId: 'expiry-1', actor: buyer,
        toChannel: 'wechat', commandId: 'claim-expiry', at: time + 1 });
    await expect(economy.execute({ type: 'claim-packet', packetId: 'expiry-1', actor: player,
        toChannel: 'wechat', commandId: 'late-claim', at: time + 101 })).rejects.toMatchObject({ code: 'packet_expired' });
    await expect(economy.execute({ type: 'expire-packet', packetId: 'expiry-1', actor: buyer,
        commandId: 'early-expire', at: time + 100 })).rejects.toMatchObject({ code: 'invalid_input' });
    const expired = await economy.execute({ type: 'expire-packet', packetId: 'expiry-1', actor: buyer,
        commandId: 'expire-1', at: time + 101 });
    expect(expired.event).toMatchObject({ type: 'packet-expired', amountCents: 50 });
    expect(await economy.getPacket('expiry-1')).toMatchObject({ status: 'expired', remainingCents: 0 });
    expect(await economy.getBalance(playerWechat)).toBe(50);
    expect(await economy.getBalance(buyerWechat)).toBe(50);
});

it('pays a service bill as a wallet debit and idempotent command', async () => {
    await seed(playerAlipay, 5_000);
    const command = {
        type: 'pay-service', actor: player, payment: { kind: 'wallet', channel: 'alipay' },
        serviceId: 'hospital:visit-1', serviceName: '医院诊疗', category: 'medical', amountCents: 1_200,
        note: '挂号/检查/治疗', commandId: 'service-pay-1', at: time,
    } as const;
    const ledgerBefore = (await economy.listLedger(playerAlipay)).length;
    const paid = await economy.execute(command);
    expect(paid.event).toMatchObject({ type: 'service-paid', serviceId: 'hospital:visit-1', serviceName: '医院诊疗', category: 'medical', amountCents: 1_200 });
    expect(paid.event.postings).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: 'wallet', deltaCents: -1_200 }),
        expect.objectContaining({ kind: 'system', reason: 'service-income', deltaCents: 1_200 }),
    ]));
    expect(await economy.getBalance(playerAlipay)).toBe(3_800);
    expect(await economy.listLedger(playerAlipay)).toHaveLength(ledgerBefore + 1);
    expect(await economy.execute({ ...command, at: time + 1 })).toMatchObject({ event: paid.event, replayed: true });
    await expect(economy.execute({ ...command, amountCents: 1 })).rejects.toMatchObject({ code: 'idempotency_conflict' });
    await expect(economy.execute({ ...command, commandId: 'service-pay-broke', amountCents: 5_000, at: time + 2 })).rejects.toMatchObject({ code: 'insufficient_funds' });
});
