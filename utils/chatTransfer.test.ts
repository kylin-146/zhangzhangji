import { beforeAll, describe, expect, it } from 'vitest';
import { openDB } from './db';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import { getChatWeChatBalance, receiveCharacterTransfer, sendUserTransferToCharacter } from './chatTransfer';

const playerWechat = { owner: { kind: 'player' as const }, channel: 'wechat' as const };
const economy = createEconomy(createIndexedDbEconomyStore(openDB));

beforeAll(async () => {
    try {
        await economy.execute({
            type: 'open-balance', account: playerWechat, amountCents: 5000,
            commandId: `chat-transfer-test-open:${Date.now()}`, at: Date.now(),
        });
    } catch { /* 测试环境已有这个账户时沿用其状态 */ }
});

describe('聊天转账接入微信钱包', () => {
    it('余额 50 时转 100 被拒绝，转 50 成功且角色到账；接收可幂等重放', async () => {
        expect(await getChatWeChatBalance()).toBe(5000);
        await expect(sendUserTransferToCharacter({ charId: 'transfer-role', amountCents: 10_000 }))
            .rejects.toMatchObject({ code: 'insufficient_funds' });
        expect(await getChatWeChatBalance()).toBe(5000);

        await sendUserTransferToCharacter({ charId: 'transfer-role', amountCents: 5000 });
        expect(await getChatWeChatBalance()).toBe(0);
        expect(await getChatWeChatBalance('transfer-role')).toBe(5000);

        await receiveCharacterTransfer({ charId: 'transfer-role', amountCents: 5000, ref: 42 });
        await receiveCharacterTransfer({ charId: 'transfer-role', amountCents: 5000, ref: 42 });
        expect(await getChatWeChatBalance()).toBe(5000);
        expect(await getChatWeChatBalance('transfer-role')).toBe(0);
    });
});
