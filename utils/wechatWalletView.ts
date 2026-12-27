import type { EconomyEvent } from './xiaoshoujiEconomy';
import { WALLET_EVENT_LABELS } from './walletView';

export interface WeChatWalletMovement {
    sequence: number;
    at: number;
    /** 微信零钱这一侧的净变动；正数入账，负数支出。 */
    deltaCents: number;
    title: string;
    note: string;
    category: 'transfer' | 'packet' | 'other';
}

function titleForEvent(event: EconomyEvent, deltaCents: number): string {
    switch (event.type) {
        case 'transfer-posted':
            if (deltaCents > 0) {
                if (event.from.owner.kind === 'player' && event.from.channel !== 'wechat') {
                    return event.from.channel === 'alipay' ? '支付宝转入' : '银行卡转入';
                }
                return '收到转账';
            }
            if (event.to.owner.kind === 'player' && event.to.channel !== 'wechat') {
                return event.to.channel === 'alipay' ? '转出到支付宝' : '提现到银行卡';
            }
            return '转出零钱';
        case 'gift-sent':
            return deltaCents > 0 ? '收到转账' : '微信转账';
        case 'order-funded':
            return '订单付款';
        case 'order-settled':
            return '订单收款';
        case 'property-purchased':
            return '购买房产';
        case 'property-resold':
            return '出售房产';
        case 'packet-claimed':
            return '领取群红包';
        case 'packet-returned':
            return '退回群红包';
        case 'packet-expired':
            return '群红包过期退款';
        case 'service-paid':
            return event.serviceName || WALLET_EVENT_LABELS[event.type];
        default:
            return WALLET_EVENT_LABELS[event.type] || '零钱变动';
    }
}

function categoryForEvent(event: EconomyEvent): WeChatWalletMovement['category'] {
    if (event.type === 'transfer-posted' || event.type === 'gift-sent') return 'transfer';
    if (event.type.startsWith('packet-')) return 'packet';
    return 'other';
}

/** 只取玩家自己的微信零钱流水，不把支付宝、银行卡或角色的余额混进来。 */
export function listWeChatWalletMovements(events: EconomyEvent[]): WeChatWalletMovement[] {
    return events.flatMap(event => {
        const deltaCents = event.postings.reduce((sum, posting) => (
            posting.kind === 'wallet' && posting.account.owner.kind === 'player' && posting.account.channel === 'wechat'
                ? sum + posting.deltaCents
                : sum
        ), 0);
        if (deltaCents === 0) return [];
        return [{
            sequence: event.sequence,
            at: event.at,
            deltaCents,
            title: titleForEvent(event, deltaCents),
            note: 'note' in event && typeof event.note === 'string' ? event.note.trim() : '',
            category: categoryForEvent(event),
        }];
    }).sort((left, right) => right.sequence - left.sequence);
}

export function formatWeChatWalletBalance(cents: number): string {
    return `¥ ${(cents / 100).toFixed(2)}`;
}

export function formatWeChatWalletSignedAmount(deltaCents: number): string {
    return `${deltaCents >= 0 ? '+' : '-'}¥${(Math.abs(deltaCents) / 100).toFixed(2)}`;
}
