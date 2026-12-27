import { describe, expect, it } from 'vitest';
import type { EconomyAccountRef, EconomyChannel, EconomyEvent, EconomyOwner } from './xiaoshoujiEconomy';
import { summarizeWalletEvent, walletEventChannels, walletEventNote } from './walletView';

const player: EconomyOwner = { kind: 'player' };
const mine = (channel: EconomyChannel): EconomyAccountRef => ({ owner: player, channel });

function event(overrides: Partial<EconomyEvent> & { postings: EconomyEvent['postings'] }): EconomyEvent {
    return {
        sequence: 1,
        commandId: 'test',
        at: 1_700_000_000_000,
        actor: player,
        type: 'balance-opened',
        ...overrides,
    } as EconomyEvent;
}

describe('wallet viewer bills', () => {
    it('shows an own-account transfer by its single-side amount instead of zero net', () => {
        const summary = summarizeWalletEvent(event({
            type: 'transfer-posted',
            from: mine('alipay'), to: mine('wechat'), amountCents: 1234,
            postings: [
                { kind: 'wallet', account: mine('alipay'), balanceCents: 100, deltaCents: -1234 },
                { kind: 'wallet', account: mine('wechat'), balanceCents: 1234, deltaCents: 1234 },
            ],
        }), 'player');
        expect(summary).toMatchObject({ kind: 'transfer', amountCents: 1234, netCents: 0, internalTransfer: true });
        expect(walletEventChannels(summary!)).toEqual(['微信', '支付宝']);
    });

    it('reads gift income and expense from the selected owner only', () => {
        const giver = event({
            type: 'gift-sent',
            from: mine('alipay'), to: { owner: { kind: 'character', characterId: 'char-1' }, channel: 'wechat' }, amountCents: 500, note: '生日礼物',
            postings: [
                { kind: 'wallet', account: mine('alipay'), balanceCents: 100, deltaCents: -500 },
                { kind: 'wallet', account: { owner: { kind: 'character', characterId: 'char-1' }, channel: 'wechat' }, balanceCents: 500, deltaCents: 500 },
            ],
        });
        const playerSummary = summarizeWalletEvent(giver, 'player');
        const characterSummary = summarizeWalletEvent(giver, 'char-1');
        expect(playerSummary).toMatchObject({ kind: 'expense', amountCents: 500 });
        expect(characterSummary).toMatchObject({ kind: 'income', amountCents: 500 });
        expect(walletEventNote(characterSummary!)).toBe('生日礼物');
    });

    it('returns null when the event does not touch the selected account', () => {
        const summary = summarizeWalletEvent(event({
            postings: [{ kind: 'escrow', orderId: 'order-1', deltaCents: -500 }],
        }), 'player');
        expect(summary).toBeNull();
    });
});
