import type { EconomyChannel, EconomyEvent, EconomyOwner, WalletPosting } from './xiaoshoujiEconomy';

export const WALLET_CHANNELS: ReadonlyArray<{ id: EconomyChannel; name: string }> = [
    { id: 'wechat', name: '微信' },
    { id: 'alipay', name: '支付宝' },
    { id: 'bank', name: '银行卡' },
];

export const WALLET_EVENT_LABELS: Record<EconomyEvent['type'], string> = {
    'balance-opened': '设置初始余额',
    'transfer-posted': '账户互转',
    'gift-sent': '转账',
    'order-funded': '订单付款',
    'order-settled': '确认收货',
    'property-purchased': '购买房产',
    'property-resold': '出售房产',
    'card-issued': '发起卡授权',
    'card-accepted': '接受卡授权',
    'card-revoked': '撤销卡授权',
    'savings-deposited': '转入余额宝',
    'savings-withdrawn': '转出余额宝',
    'savings-accrued': '余额宝收益',
    'order-proxy-requested': '申请订单代付',
    'order-proxy-approved': '确认订单代付',
    'packet-funded': '发出群红包',
    'packet-claimed': '领取群红包',
    'packet-returned': '退回群红包',
    'packet-expired': '群红包过期退款',
    'service-paid': '服务缴费',
};

export const walletOwnerKey = (owner: EconomyOwner): string =>
    owner.kind === 'player' ? 'player' : owner.characterId;

export const isWalletPosting = (posting: EconomyEvent['postings'][number]): posting is WalletPosting =>
    posting.kind === 'wallet';

export type WalletEventKind = 'income' | 'expense' | 'transfer' | 'other';

export interface WalletEventSummary {
    event: EconomyEvent;
    postings: WalletPosting[];
    netCents: number;
    amountCents: number;
    kind: WalletEventKind;
    internalTransfer: boolean;
}

/**
 * 把一笔经济事件收敛成「当前账户视角」的一条账单。
 * 内部划转的两个账户都归当前账户时净额为 0，金额取单边发生额，避免账单显示 ¥0.00。
 */
export function summarizeWalletEvent(event: EconomyEvent, ownerId: string): WalletEventSummary | null {
    const postings = event.postings.filter(isWalletPosting)
        .filter(posting => walletOwnerKey(posting.account.owner) === ownerId);
    if (postings.length === 0) return null;
    const netCents = postings.reduce((sum, posting) => sum + posting.deltaCents, 0);
    const grossCents = postings.reduce((max, posting) => Math.max(max, Math.abs(posting.deltaCents)), 0);
    const internalTransfer = netCents === 0 && postings.length > 1;
    const kind: WalletEventKind = internalTransfer ? 'transfer' : netCents > 0 ? 'income' : netCents < 0 ? 'expense' : 'other';
    return {
        event,
        postings,
        netCents,
        amountCents: internalTransfer ? grossCents : Math.abs(netCents),
        kind,
        internalTransfer,
    };
}

export function walletEventChannels(summary: WalletEventSummary): string[] {
    const seen = new Set<EconomyChannel>();
    for (const posting of summary.postings) seen.add(posting.account.channel);
    return WALLET_CHANNELS.filter(channel => seen.has(channel.id)).map(channel => channel.name);
}

export function walletEventNote(summary: WalletEventSummary): string {
    const event = summary.event as EconomyEvent & { note?: unknown };
    return typeof event.note === 'string' ? event.note.trim() : '';
}
