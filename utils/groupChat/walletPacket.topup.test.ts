import { beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DB, openSpaceDB } from '../db';
import { commitSpaceRows } from '../userSpaceData';
import { createEconomy, createIndexedDbEconomyStore } from '../xiaoshoujiEconomy';
import { makePacketMeta } from './redpacket';
import {
    actOnWalletGroupPacket,
    getGroupPacketWalletBalances,
    GroupPacketInsufficientFundsError,
    sendWalletGroupPacket,
    transferGroupPacketWallet,
} from './walletPacket';

const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
const player = { kind: 'player' } as const;

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, { xiaoshouji_economy: [], messages: [] }, true);
});

it('A06 微信余额不足不落红包；手动从支付宝划转后同一笔重试只扣一次，多人领取各自入账', async () => {
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'alipay' },
        amountCents: 10_000, commandId: 'a06-open', at: 1 });
    const groupId = `a06-${crypto.randomUUID()}`;
    const meta = makePacketMeta({ packetType: 'lucky', totalAmount: 30, shares: 3, note: 'A06', now: Date.now() });

    await expect(sendWalletGroupPacket({ groupId, senderId: 'user', role: 'user', meta }))
        .rejects.toBeInstanceOf(GroupPacketInsufficientFundsError);
    expect(await DB.getGroupMessages(groupId)).toHaveLength(0);
    expect(await getGroupPacketWalletBalances('user')).toEqual({ wechat: 0, alipay: 10_000, bank: 0 });

    // The UI keeps one walletPacketId for the failed send and the retry after manual transfer.
    const walletPacketId = `group-packet:${crypto.randomUUID()}`;
    await transferGroupPacketWallet({ ownerId: 'user', fromChannel: 'alipay', amountCents: 3_000,
        commandId: `group-packet-topup:${walletPacketId}`, at: 2 });
    expect(await getGroupPacketWalletBalances('user')).toEqual({ wechat: 3_000, alipay: 7_000, bank: 0 });

    const firstId = await sendWalletGroupPacket({ groupId, senderId: 'user', role: 'user', meta, walletPacketId });
    const retryId = await sendWalletGroupPacket({ groupId, senderId: 'user', role: 'user', meta, walletPacketId });
    expect(retryId).toBe(firstId);
    expect(await DB.getGroupMessages(groupId)).toHaveLength(1);
    expect(await getGroupPacketWalletBalances('user')).toEqual({ wechat: 0, alipay: 7_000, bank: 0 });

    let message = (await DB.getMessageById(firstId))!;
    expect(message.metadata.walletStatus).toBe('funded');
    for (const [index, actorId] of ['char-a', 'char-b', 'user'].entries()) {
        const outcome = await actOnWalletGroupPacket({
            message, actorId, action: 'claim', groupId,
            actorName: actorId === 'user' ? '用户' : `角色${index + 1}`,
            senderName: '用户', role: actorId === 'user' ? 'user' : 'assistant',
        });
        expect(outcome.action).toBe('claimed');
        message = (await DB.getMessageById(firstId))!;
    }
    expect(message.metadata.status).toBe('done');
    expect(message.metadata.claims).toHaveLength(3);
    expect(message.metadata.claims.reduce((sum: number, claim: { amount: number }) => sum + Math.round(claim.amount * 100), 0)).toBe(3_000);
    expect(await economy.getBalance({ owner: { kind: 'character', characterId: 'char-a' }, channel: 'wechat' })).toBeGreaterThan(0);
    expect(await economy.getBalance({ owner: { kind: 'character', characterId: 'char-b' }, channel: 'wechat' })).toBeGreaterThan(0);
    expect(await economy.getBalance({ owner: player, channel: 'wechat' })).toBeGreaterThan(0); // the user's own share
    expect((await DB.getGroupMessages(groupId)).filter(row => row.metadata?.packetReceipt === 'claimed')).toHaveLength(3);
    const ledger = await economy.listLedger({ owner: player, channel: 'alipay' });
    expect(ledger.filter(row => row.eventType === 'transfer-posted')).toHaveLength(1);
    expect(ledger.find(row => row.eventType === 'transfer-posted')).toMatchObject({ deltaCents: -3_000 });
});

it('A06 专属红包退回会刷新领取状态，退款只回到发送者微信一次', async () => {
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'alipay' },
        amountCents: 2_000, commandId: 'a06-return-open', at: 1 });
    await economy.execute({ type: 'transfer', actor: player, fromChannel: 'alipay',
        to: { owner: player, channel: 'wechat' }, amountCents: 1_000, commandId: 'a06-return-topup', at: 2 });
    const groupId = `a06-return-${crypto.randomUUID()}`;
    const meta = makePacketMeta({ packetType: 'direct', totalAmount: 10, targetId: 'char-return', note: '退回测试', now: Date.now() });
    const messageId = await sendWalletGroupPacket({ groupId, senderId: 'user', role: 'user', meta });
    let message = (await DB.getMessageById(messageId))!;
    expect(await economy.getBalance({ owner: player, channel: 'wechat' })).toBe(0);

    const returned = await actOnWalletGroupPacket({ message, actorId: 'char-return', action: 'return', groupId,
        actorName: '小退', senderName: '用户', role: 'assistant' });
    expect(returned).toEqual({ action: 'returned', amount: 10 });
    message = (await DB.getMessageById(messageId))!;
    expect(message.metadata.status).toBe('returned');
    expect(await economy.getBalance({ owner: player, channel: 'wechat' })).toBe(1_000);
    expect((await DB.getGroupMessages(groupId)).filter(row => row.metadata?.packetReceipt === 'returned')).toHaveLength(1);

    // Repeating the return command repairs metadata but cannot refund a second time.
    await actOnWalletGroupPacket({ message, actorId: 'char-return', action: 'return', groupId,
        actorName: '小退', senderName: '用户', role: 'assistant' });
    expect(await economy.getBalance({ owner: player, channel: 'wechat' })).toBe(1_000);
    expect((await DB.getGroupMessages(groupId)).filter(row => row.metadata?.packetReceipt === 'returned')).toHaveLength(1);
});

it('GroupChat 前端把余额不足接到手动划转和同一红包重试', () => {
    const source = readFileSync(path.resolve(__dirname, '../../apps/GroupChat.tsx'), 'utf8');
    expect(source).toContain('isGroupPacketInsufficientFundsError(error)');
    expect(source).toContain('handleTopupAndRetryPacket');
    expect(source).toContain('transferGroupPacketWallet');
    expect(source).toContain('walletPacketId: pendingPacketSend.walletPacketId');
    expect(source).toContain("title=\"划转到微信并发红包\"");
});
