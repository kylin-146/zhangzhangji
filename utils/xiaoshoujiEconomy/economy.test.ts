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
