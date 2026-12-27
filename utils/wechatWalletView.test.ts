import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { indexedDB } from 'fake-indexeddb';
import { createEconomy, createIndexedDbEconomyStore, ECONOMY_STORE_NAME, type EconomyAccountRef, type EconomyOwner } from './xiaoshoujiEconomy';
import { formatWeChatWalletBalance, formatWeChatWalletSignedAmount, listWeChatWalletMovements } from './wechatWalletView';

const player: EconomyOwner = { kind: 'player' };
const buyer: EconomyOwner = { kind: 'character', characterId: 'buyer' };
const account = (owner: EconomyOwner, channel: EconomyAccountRef['channel']): EconomyAccountRef => ({ owner, channel });
let db: IDBDatabase;
let economy: ReturnType<typeof createEconomy>;
const at = 1_798_000_000_000;

beforeEach(async () => {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(`wechat-wallet-${crypto.randomUUID()}`, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(ECONOMY_STORE_NAME, { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    economy = createEconomy(createIndexedDbEconomyStore(() => db));
});
afterEach(() => db?.close());

describe('独立微信钱包', () => {
    it('支付宝账户互转记入微信零钱，只展示玩家微信侧的流水', async () => {
        await economy.execute({ type: 'open-balance', account: account(player, 'alipay'), amountCents: 10_000, commandId: 'alipay-seed', at });
        await economy.execute({ type: 'transfer', actor: player, fromChannel: 'alipay', to: account(player, 'wechat'), amountCents: 3_000, commandId: 'alipay-to-wechat', at: at + 1, note: '转到零钱' });
        expect(await economy.getBalance(account(player, 'wechat'))).toBe(3_000);
        expect(await economy.getBalance(account(player, 'alipay'))).toBe(7_000);

        const movements = listWeChatWalletMovements(await economy.listEvents());
        expect(movements).toHaveLength(1);
        expect(movements[0]).toMatchObject({ deltaCents: 3_000, title: '支付宝转入', note: '转到零钱', category: 'transfer' });
        expect(formatWeChatWalletBalance(3_000)).toBe('¥ 30.00');
        expect(formatWeChatWalletSignedAmount(movements[0].deltaCents)).toBe('+¥30.00');
        expect(formatWeChatWalletSignedAmount(-500)).toBe('-¥5.00');
    });

    it('提现、他人转账和红包只影响各自流水，按最新在前排列', async () => {
        await economy.execute({ type: 'open-balance', account: account(player, 'wechat'), amountCents: 5_000, commandId: 'wechat-seed', at });
        await economy.execute({ type: 'open-balance', account: account(buyer, 'wechat'), amountCents: 2_000, commandId: 'buyer-seed', at });
        await economy.execute({ type: 'transfer', actor: player, fromChannel: 'wechat', to: account(player, 'bank'), amountCents: 1_000, commandId: 'withdraw', at: at + 1 });
        await economy.execute({ type: 'send-gift', actor: buyer, fromChannel: 'wechat', to: account(player, 'wechat'), amountCents: 500, commandId: 'gift', at: at + 2, note: '请喝奶茶' });
        await economy.execute({ type: 'transfer', actor: player, fromChannel: 'wechat', to: account(player, 'alipay'), amountCents: 200, commandId: 'to-alipay', at: at + 3 });

        const movements = listWeChatWalletMovements(await economy.listEvents());
        expect(await economy.getBalance(account(player, 'wechat'))).toBe(4_300);
        expect(movements.map(item => [item.title, item.deltaCents])).toEqual([
            ['转出到支付宝', -200],
            ['收到转账', 500],
            ['提现到银行卡', -1_000],
            ['设置初始余额', 5_000],
        ]);
        expect(movements[1].note).toBe('请喝奶茶');
        expect(movements.reduce((sum, item) => sum + item.deltaCents, 0)).toBe(4_300);
        // 买家的钱、银行卡和支付宝余额都不会混入玩家零钱流水。
        expect(movements.some(item => item.title.includes('买家'))).toBe(false);
    });
});
