import { DB, openDB } from '../db';
import { EconomyError, createEconomy, createIndexedDbEconomyStore, parseAmountCents } from '../xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPacket } from '../xiaoshoujiEconomy';
import type { Message } from '../../types';
import type { GroupPacketMeta, PacketReceiptMeta } from './redpacket';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const ownerOf = (memberId: string): EconomyOwner => memberId === 'user' ? { kind: 'player' } : { kind: 'character', characterId: memberId };
const memberOf = (owner: EconomyOwner): string => owner.kind === 'player' ? 'user' : owner.characterId;

/** Preflight-only failure: no packet message or ledger entry has been created yet. */
export class GroupPacketInsufficientFundsError extends Error {
    readonly code = 'insufficient_funds' as const;
    constructor() {
        super('微信余额不足，请先在钱包从支付宝或银行卡划转');
        this.name = 'GroupPacketInsufficientFundsError';
    }
}

export const isGroupPacketInsufficientFundsError = (error: unknown): error is GroupPacketInsufficientFundsError =>
    error instanceof GroupPacketInsufficientFundsError;

export async function getGroupPacketWalletBalances(ownerId: string): Promise<Record<EconomyChannel, number>> {
    return economy.getBalances(ownerOf(ownerId));
}

/**
 * Manual top-up from Alipay/Bank into WeChat before retrying a failed packet.
 * The caller supplies commandId so a retry of the same tap cannot transfer twice.
 */
export async function transferGroupPacketWallet(input: {
    ownerId: string;
    fromChannel: Exclude<EconomyChannel, 'wechat'>;
    amountCents: number;
    commandId: string;
    at?: number;
}): Promise<void> {
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents < 1) throw new EconomyError('invalid_input', '划转金额无效');
    if (input.fromChannel !== 'alipay' && input.fromChannel !== 'bank') throw new EconomyError('invalid_input', '请选择支付宝或银行卡划转');
    await economy.execute({
        type: 'transfer',
        actor: ownerOf(input.ownerId),
        fromChannel: input.fromChannel,
        to: { owner: ownerOf(input.ownerId), channel: 'wechat' },
        amountCents: input.amountCents,
        commandId: input.commandId,
        at: input.at ?? Date.now(),
    });
}

export type WalletGroupPacketMeta = GroupPacketMeta & {
    walletPacketId: string;
    walletStatus: 'funding' | 'funded' | 'failed';
};

export const isWalletGroupPacket = (metadata: unknown): metadata is WalletGroupPacketMeta =>
    !!metadata && typeof metadata === 'object' && typeof (metadata as WalletGroupPacketMeta).walletPacketId === 'string';

/** A recovery pass may persist receipts after the message window was read. */
export function hasMissingWalletPacketReceipts(messages: Message[]): boolean {
    const deliveries = new Set(messages.map(message => message.metadata?.deliveryId).filter(Boolean));
    return messages.some(message => {
        if (!isWalletGroupPacket(message.metadata)) return false;
        const { walletPacketId, claims, status, targetId } = message.metadata;
        return claims.some(claim => !deliveries.has(`packet-receipt:claim:${walletPacketId}:${claim.claimantId}`))
            || (status === 'returned' && !!targetId && !deliveries.has(`packet-receipt:return:${walletPacketId}:${targetId}`));
    });
}

function project(meta: WalletGroupPacketMeta, packet: EconomyPacket): WalletGroupPacketMeta {
    return {
        ...meta,
        walletStatus: 'funded',
        claims: packet.claims.map(claim => ({ claimantId: memberOf(claim.claimant), amount: claim.amountCents / 100, at: claim.at })),
        status: packet.status,
        ...(packet.status !== 'pending' ? { resolvedAt: packet.claims.at(-1)?.at ?? meta.resolvedAt } : {}),
    };
}

/** Funds are authoritative. A message that cannot be funded remains visibly unavailable. */
export async function sendWalletGroupPacket(input: {
    groupId: string;
    senderId: string;
    role: 'user' | 'assistant';
    meta: GroupPacketMeta;
    /** Stable id from the UI retry attempt; omitted means a fresh manual send. */
    walletPacketId?: string;
}): Promise<number> {
    const { groupId, senderId, role, meta } = input;
    if (!Number.isFinite(meta.totalAmount) || meta.totalAmount <= 0) throw new Error('红包金额无效');
    const cents = parseAmountCents(meta.totalAmount.toFixed(2));
    if (cents === null || cents < 1 || !Number.isSafeInteger(meta.shares) || meta.shares < 1 || meta.shares > cents ||
        (meta.packetType === 'direct' && (!meta.targetId || meta.shares !== 1))) throw new Error('红包金额或份数无效');
    // A retry after a top-up reuses this id, so the funding command and message can recover instead of charging twice.
    const walletPacketId = input.walletPacketId ?? `group-packet:${crypto.randomUUID()}`;
    const findMessage = async () => (await DB.getGroupMessages(groupId))
        .find(message => isWalletGroupPacket(message.metadata) && message.metadata.walletPacketId === walletPacketId);

    const existingPacket = await economy.getPacket(walletPacketId);
    if (existingPacket) {
        if (existingPacket.groupId !== groupId) throw new Error('红包所属群聊不匹配');
        const existingMessage = await findMessage();
        if (existingMessage) {
            await DB.updateMessageMetadata(existingMessage.id, previous => project(previous as WalletGroupPacketMeta, existingPacket));
            return existingMessage.id;
        }
        const projected = project({ ...meta, walletPacketId, walletStatus: 'funded' }, existingPacket);
        return DB.saveMessage({ charId: senderId, groupId, role, type: 'transfer', content: '[红包]', metadata: projected });
    }

    if (await economy.getBalance({ owner: ownerOf(senderId), channel: 'wechat' }) < cents) {
        throw new GroupPacketInsufficientFundsError();
    }
    const walletMeta: WalletGroupPacketMeta = { ...meta, walletPacketId, walletStatus: 'funding' };
    const existingMessage = await findMessage();
    const messageId = existingMessage
        ? (await DB.updateMessageMetadata(existingMessage.id, previous => ({ ...previous, walletStatus: 'funding' })), existingMessage.id)
        : await DB.saveMessage({ charId: senderId, groupId, role, type: 'transfer', content: '[红包]', metadata: walletMeta });
    try {
        const funded = await economy.execute({ type: 'fund-packet', packetId: walletPacketId, groupId,
            actor: ownerOf(senderId), fromChannel: 'wechat', totalCents: cents, shares: meta.shares,
            packetType: meta.packetType, target: meta.targetId ? ownerOf(meta.targetId) : undefined,
            expiresAt: meta.expiresAt, commandId: `fund:${walletPacketId}`, at: Date.now() });
        const fundedEvent = funded.event;
        if (fundedEvent.type !== 'packet-funded') throw new Error('红包资金记录异常');
        await DB.updateMessageMetadata(messageId, previous => project(previous as WalletGroupPacketMeta, fundedEvent.packet));
    } catch (error) {
        // On a commit/metadata failure, the packet record may exist. Readers reconcile from it.
        const funded = await economy.getPacket(walletPacketId).catch(() => undefined);
        if (!funded) await DB.updateMessageMetadata(messageId, previous => ({ ...previous, walletStatus: 'failed' })).catch(() => {});
        throw error;
    }
    return messageId;
}

export async function reconcileWalletGroupPacket(message: Message, nameOf?: (memberId: string) => string): Promise<WalletGroupPacketMeta | undefined> {
    if (!isWalletGroupPacket(message.metadata)) return undefined;
    let packet = await economy.getPacket(message.metadata.walletPacketId);
    if (packet?.status === 'pending' && Date.now() > packet.expiresAt) {
        await economy.execute({ type: 'expire-packet', packetId: packet.packetId, actor: packet.sender.owner,
            commandId: `expire:${packet.packetId}`, at: Date.now() }).catch(() => {});
        packet = await economy.getPacket(message.metadata.walletPacketId);
    }
    if (!packet) {
        if (message.metadata.walletStatus === 'funding' && Date.now() - message.timestamp > 60_000) {
            const failed = { ...message.metadata, walletStatus: 'failed' as const };
            await DB.updateMessageMetadata(message.id, previous => ({ ...previous, walletStatus: 'failed' }));
            return failed;
        }
        return message.metadata;
    }
    const updated = project(message.metadata, packet);
    if (JSON.stringify(updated) !== JSON.stringify(message.metadata)) {
        await DB.updateMessageMetadata(message.id, previous => project(previous as WalletGroupPacketMeta, packet));
    }
    if (nameOf && message.groupId) {
        const senderName = nameOf(message.charId);
        for (const claim of packet.claims) {
            const actorId = memberOf(claim.claimant);
            await DB.saveMessageOnce(`packet-receipt:claim:${packet.packetId}:${actorId}`, {
                charId: actorId, groupId: message.groupId, role: actorId === 'user' ? 'user' : 'assistant',
                type: 'transfer', content: '[领取红包]', metadata: {
                    packetReceipt: 'claimed', ref: message.id, amount: claim.amountCents / 100,
                    claimantName: nameOf(actorId), senderName,
                } satisfies PacketReceiptMeta,
            });
        }
        if (packet.status === 'returned' && packet.target) {
            const actorId = memberOf(packet.target);
            await DB.saveMessageOnce(`packet-receipt:return:${packet.packetId}:${actorId}`, {
                charId: actorId, groupId: message.groupId, role: actorId === 'user' ? 'user' : 'assistant',
                type: 'transfer', content: '[退回红包]', metadata: {
                    packetReceipt: 'returned', ref: message.id, claimantName: nameOf(actorId), senderName,
                } satisfies PacketReceiptMeta,
            });
        }
    }
    return updated;
}

export async function actOnWalletGroupPacket(input: {
    message: Message;
    actorId: string;
    action: 'claim' | 'return';
    groupId: string;
    actorName: string;
    senderName: string;
    role: 'user' | 'assistant';
}): Promise<{ action: 'claimed' | 'returned'; amount: number }> {
    const { message, actorId, action, groupId, actorName, senderName, role } = input;
    if (!isWalletGroupPacket(message.metadata)) throw new Error('没有对应的资金记录');
    const packetId = message.metadata.walletPacketId;
    const packet = await economy.getPacket(packetId);
    if (!packet) throw new Error('红包尚未支付');
    if (Date.now() > packet.expiresAt && packet.status === 'pending') {
        await reconcileWalletGroupPacket(message);
        throw new Error('红包已过期，剩余金额已退回');
    }
    if (packet.groupId !== groupId) throw new Error('红包所属群聊不匹配');
    const commandId = `${action}:${packetId}:${actorId}`;
    const result = await economy.execute(action === 'claim'
        ? { type: 'claim-packet', packetId, actor: ownerOf(actorId), toChannel: 'wechat', commandId, at: Date.now() }
        : { type: 'return-packet', packetId, actor: ownerOf(actorId), commandId, at: Date.now() });
    const settledEvent = result.event;
    if (settledEvent.type !== 'packet-claimed' && settledEvent.type !== 'packet-returned') throw new Error('红包结算记录异常');
    // Payment may already be committed when a message write fails; repeat taps replay this command and repair the projection.
    await DB.updateMessageMetadata(message.id, previous => project(previous as WalletGroupPacketMeta, settledEvent.packet));
    const receipt: PacketReceiptMeta = { packetReceipt: action === 'claim' ? 'claimed' : 'returned',
        ref: message.id, amount: action === 'claim' ? settledEvent.amountCents / 100 : undefined,
        claimantName: actorName, senderName };
    await DB.saveMessageOnce(`packet-receipt:${action}:${packetId}:${actorId}`, { charId: actorId, groupId, role, type: 'transfer',
        content: action === 'claim' ? '[领取红包]' : '[退回红包]', metadata: receipt });
    return { action: action === 'claim' ? 'claimed' : 'returned', amount: settledEvent.amountCents / 100 };
}
