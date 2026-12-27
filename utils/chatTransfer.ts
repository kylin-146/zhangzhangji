import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import { openDB } from './db';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
let localSequence = 0;

const commandId = (prefix: string) => {
    localSequence = (localSequence + 1) % 1_000_000;
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return `${prefix}:${crypto.randomUUID()}`;
        }
    } catch { /* fall back to time + sequence */ }
    return `${prefix}:${Date.now()}:${localSequence}`;
};

export const getChatWeChatBalance = (charId?: string) => economy.getBalance(charId
    ? { owner: { kind: 'character', characterId: charId }, channel: 'wechat' }
    : { owner: { kind: 'player' }, channel: 'wechat' });

/**
 * 用户向角色转账：从玩家微信钱包转入角色微信钱包。
 * 这里是真实扣款，不是只写聊天 metadata；调用方必须先据此成功后再保存转账消息。
 */
export async function sendUserTransferToCharacter(input: { charId: string; amountCents: number; note?: string }) {
    const amountCents = input.amountCents;
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error('请输入有效的转账金额');
    const id = commandId('chat-transfer-send');
    await economy.execute({
        type: 'transfer',
        commandId: id,
        at: Date.now(),
        actor: { kind: 'player' },
        fromChannel: 'wechat',
        to: { owner: { kind: 'character', characterId: input.charId }, channel: 'wechat' },
        amountCents,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    });
    return { commandId: id, amountCents };
}

/**
 * 用户接收角色发来的转账：从角色微信钱包转入玩家微信钱包。
 * commandId 绑定消息 ID，重复点击/重试不会重复入账。
 */
export async function receiveCharacterTransfer(input: { charId: string; amountCents: number; ref: number }) {
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) throw new Error('请输入有效的转账金额');
    await economy.execute({
        type: 'transfer',
        commandId: `chat-transfer-receive:${input.charId}:${input.ref}`,
        at: Date.now(),
        actor: { kind: 'character', characterId: input.charId },
        fromChannel: 'wechat',
        to: { owner: { kind: 'player' }, channel: 'wechat' },
        amountCents: input.amountCents,
    });
}
