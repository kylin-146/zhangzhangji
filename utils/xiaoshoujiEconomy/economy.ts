import type { EconomyReader, EconomyRecord, EconomyRecords, EconomyStore, EconomyTransaction } from './store.ts';
import {
    ECONOMY_CHANNELS,
    EconomyError,
    type CardAuthorization,
    type CardAuthorizationTerms,
    type EconomyAccountRef,
    type EconomyCard,
    type EconomyChannel,
    type EconomyCharge,
    type EconomyCommand,
    type EconomyEvent,
    type EconomyEventDraft,
    type EconomyExecution,
    type EconomyLedgerEntry,
    type EconomyOwner,
    type EconomyPacket,
    type EconomyPageOptions,
    type EconomyPayment,
    type EconomySavings,
    type OrderProxyRequest,
    type PropertyOwnership,
    type SecondhandOrder,
    type WalletPosting,
} from './types.ts';

const SEQUENCE_ID = 'sequence';
const LAST_SEQUENCE = Number.MAX_SAFE_INTEGER;
const sequenceKey = (prefix: string, sequence: number) => `${prefix}${String(sequence).padStart(16, '0')}`;

function requireId(id: string): void {
    if (typeof id !== 'string' || !id.trim()) throw new EconomyError('invalid_input', '编号不能为空');
}

function requireOwner(owner: EconomyOwner): void {
    if (owner?.kind === 'character') requireId(owner.characterId);
    else if (owner?.kind !== 'player') throw new EconomyError('invalid_input', '账户归属无效');
}

function requireAccount(account: EconomyAccountRef): void {
    requireOwner(account?.owner);
    if (!ECONOMY_CHANNELS.includes(account.channel)) throw new EconomyError('invalid_input', '账户渠道无效');
}

function requireAmount(amountCents: number, allowZero = false): void {
    if (!Number.isSafeInteger(amountCents) || amountCents < (allowZero ? 0 : 1)) {
        throw new EconomyError('invalid_input', '金额须为有效的整数分');
    }
}

function sameOwner(left: EconomyOwner, right: EconomyOwner): boolean {
    return left.kind === 'player' ? right.kind === 'player'
        : right.kind === 'character' && left.characterId === right.characterId;
}

function accountKey(account: EconomyAccountRef): string {
    requireAccount(account);
    const { owner, channel } = account;
    return JSON.stringify(owner.kind === 'player' ? ['player', channel] : ['character', owner.characterId, channel]);
}

const balanceKey = (account: EconomyAccountRef) => `balance:${accountKey(account)}`;
const ledgerPrefix = (account: EconomyAccountRef) => `ledger:${accountKey(account)}:`;
const packetKey = (packetId: string) => `packet:${packetId}`;
const eventKey = (sequence: number) => sequenceKey('event:', sequence);
const ownerKey = (owner: EconomyOwner) => JSON.stringify(owner.kind === 'player' ? ['player'] : ['character', owner.characterId]);
const savingsKey = (owner: EconomyOwner) => `savings:${ownerKey(owner)}`;
const proxyKey = (orderId: string, buyer: EconomyOwner) => `proxy:${JSON.stringify([orderId, ownerKey(buyer)])}`;
const dayNumber = (at: number) => { const d = new Date(at); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); };
const INTEREST_DENOMINATOR = 3650000n; // 365 days × 10000 basis points
const ANNUAL_BASIS_POINTS = 200n;

function accrueSavings(state: EconomySavings, at: number): { savings: EconomySavings; interestCents: number } {
    const day = dayNumber(at);
    if (!Number.isSafeInteger(state.principalCents) || state.principalCents < 0 ||
        !Number.isSafeInteger(state.earnedCents) || state.earnedCents < 0 ||
        !Number.isSafeInteger(state.remainder) || state.remainder < 0 || state.remainder >= Number(INTEREST_DENOMINATOR) ||
        !Number.isSafeInteger(state.lastDay)) throw new EconomyError('invalid_store', '存款记录异常');
    if (day <= state.lastDay) return { savings: state, interestCents: 0 };
    const numerator = BigInt(state.principalCents) * BigInt(day - state.lastDay) * ANNUAL_BASIS_POINTS + BigInt(state.remainder);
    const interest = numerator / INTEREST_DENOMINATOR;
    if (interest > BigInt(Number.MAX_SAFE_INTEGER - state.principalCents) ||
        interest > BigInt(Number.MAX_SAFE_INTEGER - state.earnedCents)) throw new EconomyError('balance_overflow', '存款利息超过上限');
    const interestCents = Number(interest);
    return { savings: { ...state, lastDay: day, principalCents: state.principalCents + interestCents,
        earnedCents: state.earnedCents + interestCents, remainder: Number(numerator % INTEREST_DENOMINATOR) }, interestCents };
}

async function readSavings(reader: EconomyReader, owner: EconomyOwner, at: number): Promise<EconomySavings> {
    requireOwner(owner);
    return await readRecord(reader, savingsKey(owner), 'savings') ??
        { owner, principalCents: 0, earnedCents: 0, remainder: 0, lastDay: dayNumber(at) };
}

function recordData<K extends keyof EconomyRecords>(record: EconomyRecord, kind: K): EconomyRecords[K] {
    if (record.kind !== kind || record.data == null) throw new EconomyError('invalid_store', '账务存档记录异常');
    return record.data as EconomyRecords[K];
}

async function readRecord<K extends keyof EconomyRecords>(
    reader: EconomyReader,
    id: string,
    kind: K,
): Promise<EconomyRecords[K] | undefined> {
    const record = await reader.get(id);
    return record && recordData(record, kind);
}

function existingBalance(data: EconomyRecords['balance'] | undefined): number {
    if (!data) return 0;
    if (!Number.isSafeInteger(data.balanceCents) || data.balanceCents < 0) {
        throw new EconomyError('invalid_store', '账务存档余额异常');
    }
    return data.balanceCents;
}

async function postWallet(tx: EconomyTransaction, account: EconomyAccountRef, deltaCents: number): Promise<WalletPosting> {
    const id = balanceKey(account);
    const balanceCents = existingBalance(await readRecord(tx, id, 'balance')) + deltaCents;
    if (balanceCents < 0) throw new EconomyError('insufficient_funds', '所选账户余额不足');
    if (!Number.isSafeInteger(balanceCents)) throw new EconomyError('balance_overflow', '收款后余额超过上限');
    await tx.put({ id, kind: 'balance', data: { account, balanceCents } });
    return { kind: 'wallet', account, balanceCents, deltaCents };
}

async function getExistingCard(reader: EconomyReader, cardId: string): Promise<EconomyCard> {
    requireId(cardId);
    const card = await readRecord(reader, `card:${cardId}`, 'card');
    if (!card) throw new EconomyError('card_not_found', '卡不存在');
    return card;
}

function cardAuthorization(owner: EconomyOwner, terms: CardAuthorizationTerms | undefined): CardAuthorization {
    if (!terms) throw new EconomyError('invalid_input', '请明确授权渠道和额度');
    const account = { owner, channel: terms.channel };
    requireAccount(account);
    requireAmount(terms.limitCents);
    return { account, limitCents: terms.limitCents, usedCents: 0 };
}

async function chargeAccount(
    tx: EconomyTransaction,
    actor: EconomyOwner,
    payment: EconomyPayment,
    amountCents: number,
): Promise<EconomyCharge> {
    if (payment?.kind === 'wallet') {
        const account = { owner: actor, channel: payment.channel };
        requireAccount(account);
        return { account };
    }
    if (payment?.kind !== 'card') throw new EconomyError('invalid_input', '付款方式无效');
    requireOwner(payment.payer);
    const card = await getExistingCard(tx, payment.cardId);
    if (!sameOwner(actor, card.issuer) && !sameOwner(actor, card.recipient)) {
        throw new EconomyError('not_authorized', '当前用户无权使用此卡');
    }
    if (card.status !== 'active') throw new EconomyError('card_inactive', '卡待确认或已撤销');
    const authorization = card.authorizations.find(entry => sameOwner(entry.account.owner, payment.payer));
    if (!authorization || sameOwner(actor, payment.payer)) {
        throw new EconomyError('not_authorized', '指定出资方尚未授权此项扣款');
    }
    const { account, limitCents, usedCents } = authorization;
    if (!Number.isSafeInteger(limitCents) || !Number.isSafeInteger(usedCents) || usedCents < 0 || usedCents > limitCents) {
        throw new EconomyError('invalid_store', '卡授权额度异常');
    }
    if (amountCents > limitCents - usedCents) throw new EconomyError('card_limit_exceeded', '卡授权剩余额度不足');
    const authorizations = card.authorizations.map(entry => entry === authorization
        ? { ...entry, usedCents: usedCents + amountCents } : entry);
    await tx.put({ id: `card:${card.cardId}`, kind: 'card', data: { ...card, authorizations } });
    return { account, cardId: card.cardId };
}

async function applyCommand(
    tx: EconomyTransaction,
    command: EconomyCommand,
    sequence: number,
): Promise<EconomyEventDraft | { previousSequence: number }> {
    if (command.type !== 'open-balance') requireOwner(command.actor);
    switch (command.type) {
        case 'open-balance': {
            const { account, amountCents, legacySource } = command;
            requireAmount(amountCents, true);
            if (legacySource !== undefined) {
                requireId(legacySource?.namespace);
                requireId(legacySource?.recordId);
            }
            const id = balanceKey(account);
            if (await readRecord(tx, id, 'balance')) throw new EconomyError('account_already_open', '此账户已有账务记录');
            const wallet = await postWallet(tx, account, amountCents);
            return {
                type: 'balance-opened', account, amountCents, ...(legacySource && { legacySource }),
                postings: amountCents ? [{ kind: 'system', reason: 'opening-balance', deltaCents: -amountCents }, wallet] : [],
            };
        }
        case 'transfer':
        case 'send-gift': {
            const { actor, fromChannel, to, amountCents, note } = command;
            requireAmount(amountCents);
            const from = { owner: actor, channel: fromChannel };
            if (accountKey(from) === accountKey(to) || (command.type === 'send-gift' && sameOwner(actor, to.owner))) {
                throw new EconomyError('invalid_input', '请选择不同的收付方');
            }
            if (note !== undefined && typeof note !== 'string') throw new EconomyError('invalid_input', '备注须为文本');
            const debit = await postWallet(tx, from, -amountCents);
            const credit = await postWallet(tx, to, amountCents);
            return {
                type: command.type === 'transfer' ? 'transfer-posted' : 'gift-sent',
                from, to, amountCents, ...(note !== undefined && { note }), postings: [debit, credit],
            };
        }
        case 'fund-packet': {
            const { packetId, groupId, actor, fromChannel, totalCents, shares, packetType, target, expiresAt } = command;
            requireId(packetId); requireId(groupId); requireAmount(totalCents);
            const sender = { owner: actor, channel: fromChannel };
            requireAccount(sender);
            if (!Number.isSafeInteger(shares) || shares < 1 || shares > totalCents ||
                (packetType !== 'direct' && packetType !== 'lucky') ||
                (packetType === 'direct' && (shares !== 1 || !target)) ||
                (packetType === 'lucky' && target !== undefined) ||
                !Number.isSafeInteger(expiresAt) || expiresAt <= command.at || expiresAt > 8_640_000_000_000_000) {
                throw new EconomyError('invalid_input', '红包份数、目标或过期时间无效');
            }
            if (target) requireOwner(target);
            if (await readRecord(tx, packetKey(packetId), 'packet')) throw new EconomyError('packet_exists', '红包编号已存在');
            const debit = await postWallet(tx, sender, -totalCents);
            const packet: EconomyPacket = { packetId, groupId, sender, packetType, ...(target && { target }),
                totalCents, remainingCents: totalCents, shares, claims: [], expiresAt, status: 'pending' };
            await tx.add({ id: packetKey(packetId), kind: 'packet', data: packet });
            return { type: 'packet-funded', packet, amountCents: totalCents,
                postings: [debit, { kind: 'packet-escrow', packetId, deltaCents: totalCents }] };
        }
        case 'claim-packet': {
            const { packetId, actor, toChannel } = command;
            requireId(packetId);
            const to = { owner: actor, channel: toChannel };
            requireAccount(to);
            const packet = await readRecord(tx, packetKey(packetId), 'packet');
            if (!packet) throw new EconomyError('packet_not_found', '红包不存在');
            if (packet.status !== 'pending') throw new EconomyError('packet_not_pending', '红包已结束');
            if (command.at > packet.expiresAt) throw new EconomyError('packet_expired', '红包已过期');
            if (packet.target && !sameOwner(packet.target, actor)) throw new EconomyError('not_authorized', '不是指定领取人');
            if (packet.claims.some(claim => sameOwner(claim.claimant, actor))) {
                throw new EconomyError('packet_already_claimed', '红包已领取');
            }
            const remainingShares = packet.shares - packet.claims.length;
            if (remainingShares <= 0 || packet.remainingCents < remainingShares) throw new EconomyError('invalid_store', '红包资金池状态异常');
            // Deterministic split under the wallet transaction; the final claimant receives every remaining cent.
            const amountCents = remainingShares === 1 ? packet.remainingCents : Math.floor(packet.remainingCents / remainingShares);
            const next: EconomyPacket = { ...packet, remainingCents: packet.remainingCents - amountCents,
                claims: [...packet.claims, { claimant: actor, amountCents, at: command.at }],
                status: remainingShares === 1 ? 'done' : 'pending' };
            const credit = await postWallet(tx, to, amountCents);
            await tx.put({ id: packetKey(packetId), kind: 'packet', data: next });
            return { type: 'packet-claimed', packet: next, amountCents,
                postings: [{ kind: 'packet-escrow', packetId, deltaCents: -amountCents }, credit] };
        }
        case 'return-packet':
        case 'expire-packet': {
            const { packetId, actor } = command;
            requireId(packetId);
            const packet = await readRecord(tx, packetKey(packetId), 'packet');
            if (!packet) throw new EconomyError('packet_not_found', '红包不存在');
            if (packet.status !== 'pending') throw new EconomyError('packet_not_pending', '红包已结束');
            if (command.type === 'return-packet') {
                if (packet.packetType !== 'direct' || !packet.target || !sameOwner(actor, packet.target)) {
                    throw new EconomyError('not_authorized', '仅指定领取人可退回专属红包');
                }
                if (command.at > packet.expiresAt) throw new EconomyError('packet_expired', '红包已过期');
            } else if (command.at <= packet.expiresAt) {
                throw new EconomyError('invalid_input', '红包尚未过期');
            }
            const amountCents = packet.remainingCents;
            const refund = await postWallet(tx, packet.sender, amountCents);
            const next: EconomyPacket = { ...packet, remainingCents: 0,
                status: command.type === 'return-packet' ? 'returned' : 'expired' };
            await tx.put({ id: packetKey(packetId), kind: 'packet', data: next });
            return { type: command.type === 'return-packet' ? 'packet-returned' : 'packet-expired', packet: next, amountCents,
                postings: [{ kind: 'packet-escrow', packetId, deltaCents: -amountCents }, refund] };
        }
        case 'fund-order': {
            const { orderId, actor, seller, amountCents } = command;
            requireId(orderId);
            requireAccount(seller);
            requireAmount(amountCents);
            if (sameOwner(actor, seller.owner)) throw new EconomyError('invalid_input', '买方与卖方须为不同主体');
            const id = `order:${orderId}`;
            if (await readRecord(tx, id, 'order')) throw new EconomyError('order_exists', '此订单已有托管记录');
            let payment: EconomyCharge;
            if (command.payment?.kind === 'order-proxy') {
                const key = proxyKey(orderId, actor);
                const request = await readRecord(tx, key, 'proxy');
                if (!request) throw new EconomyError('proxy_not_found', '请先发起此订单的代付申请');
                if (request.status !== 'approved') throw new EconomyError('proxy_inactive', '此订单的代付尚未确认');
                if (!sameOwner(request.payer, command.payment.payer) || request.amountCents !== amountCents ||
                    accountKey(request.seller) !== accountKey(seller)) throw new EconomyError('invalid_input', '代付授权与订单不匹配');
                payment = { account: { owner: request.payer, channel: request.channel } };
                await tx.put({ id: key, kind: 'proxy', data: { ...request, status: 'used' } });
            } else payment = await chargeAccount(tx, actor, command.payment, amountCents);
            const debit = await postWallet(tx, payment.account, -amountCents);
            const order: SecondhandOrder = { orderId, buyer: actor, seller, amountCents, payment, status: 'held', fundedSequence: sequence };
            await tx.add({ id, kind: 'order', data: order });
            return { type: 'order-funded', order, postings: [debit, { kind: 'escrow', orderId, deltaCents: amountCents }] };
        }
        case 'confirm-receipt': {
            const { orderId, actor } = command;
            requireId(orderId);
            const id = `order:${orderId}`;
            const held = await readRecord(tx, id, 'order');
            if (!held) throw new EconomyError('order_not_found', '找不到此订单');
            if (!sameOwner(actor, held.buyer)) throw new EconomyError('not_authorized', '只有买方可以确认收货');
            if (held.status === 'settled') return { previousSequence: held.settledSequence };
            if (held.status !== 'held' || !Number.isSafeInteger(held.amountCents) || held.amountCents <= 0) {
                throw new EconomyError('invalid_store', '订单的托管记录异常');
            }
            const credit = await postWallet(tx, held.seller, held.amountCents);
            const order: SecondhandOrder = { ...held, status: 'settled', settledSequence: sequence };
            await tx.put({ id, kind: 'order', data: order });
            return { type: 'order-settled', order, postings: [{ kind: 'escrow', orderId, deltaCents: -held.amountCents }, credit] };
        }
        case 'buy-property': {
            const { propertyId, actor, amountCents } = command;
            requireId(propertyId);
            requireAmount(amountCents);
            const id = `property:${propertyId}`;
            if (await readRecord(tx, id, 'property')) throw new EconomyError('property_owned', '此房产已有产权记录');
            const payment = await chargeAccount(tx, actor, command.payment, amountCents);
            const debit = await postWallet(tx, payment.account, -amountCents);
            const property: PropertyOwnership = { propertyId, owner: actor, payment, amountCents, purchasedSequence: sequence };
            await tx.add({ id, kind: 'property', data: property });
            return { type: 'property-purchased', property, postings: [debit, { kind: 'system', reason: 'property-sale', deltaCents: amountCents }] };
        }
        case 'sell-property': {
            const { propertyId, actor, buyer, payment, amountCents, toChannel } = command;
            requireId(propertyId);
            requireAmount(amountCents);
            requireOwner(actor);
            requireOwner(buyer);
            if (sameOwner(actor, buyer)) throw new EconomyError('invalid_input', '买方与卖方须为不同主体');
            const sellerAccount = { owner: actor, channel: toChannel };
            requireAccount(sellerAccount);
            const id = `property:${propertyId}`;
            const current = await readRecord(tx, id, 'property');
            if (!current) throw new EconomyError('property_not_found', '找不到此房产的产权记录');
            if (!sameOwner(current.owner, actor)) throw new EconomyError('not_authorized', '只有产权人可以出售');
            const charge = await chargeAccount(tx, buyer, payment, amountCents);
            const debit = await postWallet(tx, charge.account, -amountCents);
            const credit = await postWallet(tx, sellerAccount, amountCents);
            const property: PropertyOwnership = { ...current, owner: buyer, payment: charge, amountCents, purchasedSequence: sequence };
            await tx.put({ id, kind: 'property', data: property });
            return { type: 'property-resold', property, postings: [debit, credit] };
        }
        case 'deposit-savings':
        case 'withdraw-savings':
        case 'accrue-savings': {
            const { actor, at } = command;
            const previous = await readSavings(tx, actor, at);
            const { savings: accrued, interestCents } = accrueSavings(previous, at);
            const amountCents = command.type === 'accrue-savings' ? 0 : command.amountCents;
            if (command.type !== 'accrue-savings') requireAmount(amountCents);
            if (command.type === 'withdraw-savings' && amountCents > accrued.principalCents) {
                throw new EconomyError('insufficient_funds', '余额宝存款不足');
            }
            if (command.type === 'deposit-savings' && amountCents > Number.MAX_SAFE_INTEGER - accrued.principalCents) {
                throw new EconomyError('balance_overflow', '存款超过上限');
            }
            const delta = command.type === 'deposit-savings' ? amountCents : command.type === 'withdraw-savings' ? -amountCents : 0;
            const wallet = delta ? await postWallet(tx, { owner: actor, channel: 'alipay' }, -delta) : undefined;
            const savings = { ...accrued, principalCents: accrued.principalCents + delta };
            await tx.put({ id: savingsKey(actor), kind: 'savings', data: savings });
            return { type: command.type === 'deposit-savings' ? 'savings-deposited' : command.type === 'withdraw-savings' ? 'savings-withdrawn' : 'savings-accrued',
                savings, amountCents: command.type === 'accrue-savings' ? interestCents : amountCents,
                postings: [
                    ...(interestCents ? [{ kind: 'system' as const, reason: 'savings-interest' as const, deltaCents: -interestCents },
                        { kind: 'savings' as const, owner: actor, deltaCents: interestCents }] : []),
                    ...(wallet ? [wallet, { kind: 'savings' as const, owner: actor, deltaCents: delta }] : []),
                ] };
        }
        case 'request-order-proxy': {
            const { actor, orderId, seller, payer, channel, amountCents } = command;
            requireId(orderId); requireAccount(seller); requireAmount(amountCents);
            requireAccount({ owner: payer, channel });
            if (sameOwner(actor, payer) || sameOwner(actor, seller.owner) || sameOwner(payer, seller.owner)) {
                throw new EconomyError('invalid_input', '请选择不同的买方、卖方与代付人');
            }
            if (await readRecord(tx, `order:${orderId}`, 'order')) throw new EconomyError('order_exists', '订单已付款');
            const id = proxyKey(orderId, actor);
            if (await readRecord(tx, id, 'proxy')) throw new EconomyError('order_exists', '此订单已有代付申请');
            const request: OrderProxyRequest = { orderId, buyer: actor, seller, payer, channel, amountCents, status: 'pending' };
            await tx.add({ id, kind: 'proxy', data: request });
            return { type: 'order-proxy-requested', request, postings: [] };
        }
        case 'approve-order-proxy': {
            const { actor, orderId, buyer } = command;
            requireId(orderId); requireOwner(buyer);
            const id = proxyKey(orderId, buyer);
            const current = await readRecord(tx, id, 'proxy');
            if (!current) throw new EconomyError('proxy_not_found', '找不到此订单的代付申请');
            if (!sameOwner(actor, current.payer)) throw new EconomyError('not_authorized', '只有指定代付人可以确认');
            if (current.status !== 'pending') throw new EconomyError('proxy_inactive', '代付申请已确认或使用');
            if (await readRecord(tx, `order:${orderId}`, 'order')) throw new EconomyError('order_exists', '订单已付款');
            const request: OrderProxyRequest = { ...current, status: 'approved' };
            await tx.put({ id, kind: 'proxy', data: request });
            return { type: 'order-proxy-approved', request, postings: [] };
        }
        case 'issue-card': {
            const { cardId, actor, recipient, kind, terms } = command;
            requireId(cardId);
            requireOwner(recipient);
            if ((kind !== 'family' && kind !== 'couple') || sameOwner(actor, recipient)) {
                throw new EconomyError('invalid_input', '卡类型或受邀方无效');
            }
            const id = `card:${cardId}`;
            if (await readRecord(tx, id, 'card')) throw new EconomyError('card_exists', '此卡编号已使用');
            const card: EconomyCard = {
                cardId, kind, issuer: actor, recipient, status: 'pending', authorizations: [cardAuthorization(actor, terms)],
            };
            await tx.add({ id, kind: 'card', data: card });
            return { type: 'card-issued', card, postings: [] };
        }
        case 'accept-card': {
            const { cardId, actor, terms } = command;
            const current = await getExistingCard(tx, cardId);
            if (!sameOwner(actor, current.recipient)) throw new EconomyError('not_authorized', '只有受邀方可以确认');
            if (current.status !== 'pending') throw new EconomyError('card_inactive', '此卡已确认或已撤销');
            if (current.kind === 'family' && terms !== undefined) {
                throw new EconomyError('invalid_input', '亲属卡由发卡方提供额度');
            }
            const authorizations = current.kind === 'couple'
                ? [...current.authorizations, cardAuthorization(actor, terms)] : current.authorizations;
            const card = { ...current, authorizations, status: 'active' as const };
            await tx.put({ id: `card:${cardId}`, kind: 'card', data: card });
            return { type: 'card-accepted', card, postings: [] };
        }
        case 'revoke-card': {
            const { cardId, actor } = command;
            const current = await getExistingCard(tx, cardId);
            if (!sameOwner(actor, current.issuer) && !sameOwner(actor, current.recipient)) {
                throw new EconomyError('not_authorized', '只有卡的参与方可以撤销');
            }
            if (current.status === 'revoked') throw new EconomyError('card_inactive', '此卡已撤销');
            const card = { ...current, status: 'revoked' as const };
            await tx.put({ id: `card:${cardId}`, kind: 'card', data: card });
            return { type: 'card-revoked', card, postings: [] };
        }
        case 'pay-service': {
            const { actor, payment, serviceId, serviceName, category, amountCents, note } = command;
            requireId(serviceId);
            if (typeof serviceName !== 'string' || !serviceName.trim()) throw new EconomyError('invalid_input', '服务名称不能为空');
            requireAmount(amountCents);
            if (payment?.kind === 'order-proxy') throw new EconomyError('invalid_input', '服务缴费不支持订单代付');
            const charge = await chargeAccount(tx, actor, payment, amountCents);
            const debit = await postWallet(tx, charge.account, -amountCents);
            return {
                type: 'service-paid', serviceId, serviceName: serviceName.trim().slice(0, 100),
                ...(category ? { category } : {}), payment: charge, amountCents,
                ...(note !== undefined ? { note } : {}),
                postings: [debit, { kind: 'system', reason: 'service-income', deltaCents: amountCents }],
            };
        }
        default:
            throw new EconomyError('invalid_input', '未知账务操作');
    }
}

function commandIntent(command: EconomyCommand): string {
    // Retry timestamps can differ. Business inputs and the original committed time stay separate.
    const { at, ...intent } = command;
    return JSON.stringify(intent, (_key, value: unknown) => {
        if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
        const fields = value as Record<string, unknown>;
        return Object.fromEntries(Object.keys(fields).sort().map(key => [key, fields[key]]));
    });
}

async function getEvent(reader: EconomyReader, sequence: number): Promise<EconomyEvent> {
    if (!Number.isSafeInteger(sequence) || sequence <= 0) throw new EconomyError('invalid_store', '账务事件序号异常');
    const event = await readRecord(reader, eventKey(sequence), 'event');
    if (!event || event.sequence !== sequence) throw new EconomyError('invalid_store', '账务回执对应的事件不存在');
    return event;
}

async function saveEvent(tx: EconomyTransaction, event: EconomyEvent): Promise<void> {
    const { sequence, commandId, at, actor } = event;
    await tx.put({ id: SEQUENCE_ID, kind: 'sequence', data: { value: sequence } });
    await tx.add({ id: eventKey(sequence), kind: 'event', data: event });
    for (const posting of event.postings) {
        if (posting.kind !== 'wallet') continue;
        const entry: EconomyLedgerEntry = { ...posting, sequence, commandId, at, actor, eventType: event.type };
        await tx.add({ id: sequenceKey(ledgerPrefix(entry.account), sequence), kind: 'ledger', data: entry });
    }
}

/** All reads and writes are scoped to the store provided by the application. */
export function createEconomy(store: EconomyStore) {
    async function execute(input: EconomyCommand): Promise<EconomyExecution> {
        const command = structuredClone(input);
        requireId(command?.commandId);
        if (!Number.isSafeInteger(command.at) || command.at < 0 || command.at > 8_640_000_000_000_000) {
            throw new EconomyError('invalid_input', '账务时间须为有效的毫秒时间戳');
        }
        const intent = commandIntent(command);
        return store.transaction(async tx => {
            const id = `command:${command.commandId}`;
            const prior = await readRecord(tx, id, 'command');
            if (prior) {
                if (commandIntent(prior.command) !== intent) {
                    throw new EconomyError('idempotency_conflict', '同一操作编号的账务参数不同');
                }
                return { event: await getEvent(tx, prior.sequence), replayed: true };
            }
            const last = await readRecord(tx, SEQUENCE_ID, 'sequence');
            const latest = last === undefined ? 0 : last.value;
            if (!Number.isSafeInteger(latest) || latest < 0 || latest >= LAST_SEQUENCE) {
                throw new EconomyError('invalid_store', '账务事件序号异常');
            }
            const sequence = latest + 1;
            const result = await applyCommand(tx, command, sequence);
            if ('previousSequence' in result) {
                const event = await getEvent(tx, result.previousSequence);
                if (command.type !== 'confirm-receipt' || event.type !== 'order-settled' || event.order.orderId !== command.orderId) {
                    throw new EconomyError('invalid_store', '订单结算事件不匹配');
                }
                await tx.add({ id, kind: 'command', data: { command, sequence: event.sequence } });
                return { event, replayed: true };
            }
            const event: EconomyEvent = {
                ...result, sequence, commandId: command.commandId, at: command.at, actor: 'actor' in command ? command.actor : null,
            };
            await saveEvent(tx, event);
            await tx.add({ id, kind: 'command', data: { command, sequence } });
            return { event, replayed: false };
        });
    }

    async function list<K extends 'event' | 'ledger'>(kind: K, prefix: string, options: EconomyPageOptions = {}): Promise<EconomyRecords[K][]> {
        const { afterSequence = 0, limit = 100 } = options;
        if (!Number.isSafeInteger(afterSequence) || afterSequence < 0 || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
            throw new EconomyError('invalid_input', '账务分页参数无效');
        }
        if (afterSequence === LAST_SEQUENCE) return [];
        return store.read(async reader => {
            const rows = await reader.scan(sequenceKey(prefix, afterSequence), sequenceKey(prefix, LAST_SEQUENCE), limit);
            return rows.map(row => recordData(row, kind));
        });
    }

    async function lookup<K extends 'card' | 'order' | 'packet' | 'property'>(kind: K, id: string): Promise<EconomyRecords[K] | undefined> {
        requireId(id);
        return store.read(reader => readRecord(reader, `${kind}:${id}`, kind));
    }

    return {
        execute,
        async getBalance(account: EconomyAccountRef): Promise<number> {
            const id = balanceKey(account);
            return store.read(async reader => existingBalance(await readRecord(reader, id, 'balance')));
        },
        async getBalances(owner: EconomyOwner): Promise<Record<EconomyChannel, number>> {
            const ids = ECONOMY_CHANNELS.map(channel => balanceKey({ owner, channel }));
            return store.read(async reader => {
                const [wechat, alipay, bank] = await Promise.all(ids.map(async id => existingBalance(await readRecord(reader, id, 'balance'))));
                return { wechat, alipay, bank };
            });
        },
        getSavings: (owner: EconomyOwner, at = Date.now()) => store.read(reader => readSavings(reader, owner, at)),
        getOrderProxy: (orderId: string, buyer: EconomyOwner) => {
            requireId(orderId); requireOwner(buyer);
            return store.read(reader => readRecord(reader, proxyKey(orderId, buyer), 'proxy'));
        },
        async listOrderProxies(): Promise<OrderProxyRequest[]> {
            return store.read(async reader => {
                const requests: OrderProxyRequest[] = [];
                let after = 'proxy:';
                while (true) {
                    const rows = await reader.scan(after, 'proxy:\uffff', 200);
                    requests.push(...rows.map(row => recordData(row, 'proxy')));
                    if (rows.length < 200) return requests;
                    after = rows[rows.length - 1].id;
                }
            });
        },
        getCard: (id: string) => lookup('card', id),
        async listCards(): Promise<EconomyCard[]> {
            return store.read(async reader => {
                const cards: EconomyCard[] = [];
                let after = 'card:';
                while (true) {
                    const rows = await reader.scan(after, 'card:\uffff', 200);
                    cards.push(...rows.map(row => recordData(row, 'card')));
                    if (rows.length < 200) return cards;
                    after = rows[rows.length - 1].id;
                }
            });
        },
        getOrder: (id: string) => lookup('order', id),
        getPacket: (id: string) => lookup('packet', id),
        getProperty: (id: string) => lookup('property', id),
        listLedger: (account: EconomyAccountRef, options?: EconomyPageOptions) => list('ledger', ledgerPrefix(account), options),
        listEvents: (options?: EconomyPageOptions) => list('event', 'event:', options),
    };
}
