import { expect, it, vi } from 'vitest';
import { DB, openDB } from '../db';
import { createEconomy, createIndexedDbEconomyStore } from '../xiaoshoujiEconomy';
import { makePacketMeta } from './redpacket';
import { actOnWalletGroupPacket, hasMissingWalletPacketReceipts, reconcileWalletGroupPacket, sendWalletGroupPacket } from './walletPacket';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const player = { kind: 'player' } as const;
const character = { kind: 'character', characterId: 'packet-target' } as const;
const groupId = `packet-test-${crypto.randomUUID()}`;
const at = Date.now();
const input = (message: NonNullable<Awaited<ReturnType<typeof DB.getMessageById>>>) => ({
    message, actorId: character.characterId, action: 'claim' as const, groupId,
    actorName: '小蝶', senderName: '用户', role: 'assistant' as const,
});

it('余额不足不创建红包；支付后消息投影失败可恢复，领取失败重试不重复入账或发回执', async () => {
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'alipay' },
        amountCents: 10_000, commandId: `open:${groupId}`, at });
    const meta = makePacketMeta({ packetType: 'direct', targetId: character.characterId,
        totalAmount: 30, now: at });
    await expect(sendWalletGroupPacket({ groupId, senderId: 'user', role: 'user', meta }))
        .rejects.toThrow('微信余额不足');
    expect(await DB.getGroupMessages(groupId)).toHaveLength(0);
    await economy.execute({ type: 'transfer', actor: player, fromChannel: 'alipay',
        to: { owner: player, channel: 'wechat' }, amountCents: 3_000,
        commandId: `transfer:${groupId}`, at });
    const update = vi.spyOn(DB, 'updateMessageMetadata').mockRejectedValueOnce(new Error('message write failed'));
    await expect(sendWalletGroupPacket({ groupId, senderId: 'user', role: 'user', meta })).rejects.toThrow('message write failed');
    update.mockRestore();
    let [message] = await DB.getGroupMessages(groupId);
    expect(message.metadata.walletStatus).toBe('funding');
    expect(await economy.getBalance({ owner: player, channel: 'wechat' })).toBe(0);
    await reconcileWalletGroupPacket(message);
    message = (await DB.getMessageById(message.id))!;
    expect(message.metadata.walletStatus).toBe('funded');
    const failOnce = vi.spyOn(DB, 'updateMessageMetadata').mockRejectedValueOnce(new Error('projection failed'));
    await expect(actOnWalletGroupPacket(input(message))).rejects.toThrow('projection failed');
    failOnce.mockRestore();
    expect(await economy.getBalance({ owner: character, channel: 'wechat' })).toBe(3_000);
    expect((await DB.getGroupMessages(groupId)).filter(item => item.metadata?.packetReceipt)).toHaveLength(0);
    const receiptFailure = vi.spyOn(DB, 'saveMessageOnce').mockRejectedValueOnce(new Error('receipt failed'));
    await expect(actOnWalletGroupPacket(input(message))).rejects.toThrow('receipt failed');
    receiptFailure.mockRestore();
    const beforeRepair = await DB.getGroupMessages(groupId);
    expect(hasMissingWalletPacketReceipts(beforeRepair)).toBe(true);
    await reconcileWalletGroupPacket(message, id => id === 'user' ? '用户' : '小蝶');
    expect(hasMissingWalletPacketReceipts(await DB.getGroupMessages(groupId))).toBe(false);
    await actOnWalletGroupPacket(input(message));
    await actOnWalletGroupPacket(input(message));
    const rows = await DB.getGroupMessages(groupId);
    expect(rows.filter(item => item.metadata?.packetReceipt)).toHaveLength(1);
    expect((await DB.getMessageById(message.id))?.metadata.claims).toHaveLength(1);
    expect(await economy.getBalance({ owner: character, channel: 'wechat' })).toBe(3_000);
    expect(await economy.getBalance({ owner: player, channel: 'alipay' })).toBe(7_000);
});
