import { EconomyError, type EconomyAccountRef, type EconomyCommand, type LegacyBalanceSource } from './types.ts';

/** Parse an unsigned decimal amount without binary floating-point multiplication. */
export function parseAmountCents(input: string): number | null {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
    if (!match) return null;
    const cents = Number(match[1] + (match[2] ?? '').padEnd(2, '0'));
    return Number.isSafeInteger(cents) ? cents : null;
}

/** Build a retryable opening from a known legacy balance, in its mapped virtual account. */
export function legacyOpeningBalance(input: {
    account: EconomyAccountRef;
    source: LegacyBalanceSource;
    amountYuan: string | number;
    at: number;
}): Extract<EconomyCommand, { type: 'open-balance' }> {
    const amountCents = parseAmountCents(String(input.amountYuan));
    if (amountCents === null) throw new EconomyError('invalid_input', '旧钱包余额须为非负金额，最多两位小数');
    return {
        type: 'open-balance',
        commandId: `legacy-opening:${JSON.stringify([input.source.namespace, input.source.recordId])}`,
        at: input.at,
        account: input.account,
        amountCents,
        legacySource: input.source,
    };
}
