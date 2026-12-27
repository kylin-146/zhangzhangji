export const ECONOMY_CHANNELS = ['wechat', 'alipay', 'bank'] as const;
export type EconomyChannel = typeof ECONOMY_CHANNELS[number];

/** The player is the singleton inside one user's store. Characters have stable profile IDs. */
export type EconomyOwner = { kind: 'player' } | { kind: 'character'; characterId: string };
export interface EconomyAccountRef {
    owner: EconomyOwner;
    channel: EconomyChannel;
}

export interface EconomyBalance {
    account: EconomyAccountRef;
    balanceCents: number;
}

export type EconomyPayment =
    | { kind: 'wallet'; channel: EconomyChannel }
    | { kind: 'card'; cardId: string; payer: EconomyOwner }
    | { kind: 'order-proxy'; payer: EconomyOwner };

export interface EconomyCharge {
    account: EconomyAccountRef;
    cardId?: string;
}

export type EconomyCardKind = 'family' | 'couple';
export interface CardAuthorizationTerms {
    channel: EconomyChannel;
    limitCents: number;
}
export interface CardAuthorization {
    account: EconomyAccountRef;
    limitCents: number;
    usedCents: number;
}
export interface EconomyCard {
    cardId: string;
    kind: EconomyCardKind;
    issuer: EconomyOwner;
    recipient: EconomyOwner;
    status: 'pending' | 'active' | 'revoked';
    authorizations: CardAuthorization[];
}

interface FundedOrder {
    orderId: string;
    buyer: EconomyOwner;
    seller: EconomyAccountRef;
    payment: EconomyCharge;
    amountCents: number;
    fundedSequence: number;
}
export type SecondhandOrder = FundedOrder & (
    | { status: 'held' }
    | { status: 'settled'; settledSequence: number }
);

export interface PropertyOwnership {
    propertyId: string;
    owner: EconomyOwner;
    payment: EconomyCharge;
    amountCents: number;
    purchasedSequence: number;
}

/** Annual virtual yield is fixed at 2%; fractional cents are carried between accruals. */
export interface EconomySavings {
    owner: EconomyOwner;
    principalCents: number;
    earnedCents: number;
    remainder: number;
    lastDay: number;
}

export interface OrderProxyRequest {
    orderId: string;
    buyer: EconomyOwner;
    seller: EconomyAccountRef;
    payer: EconomyOwner;
    channel: EconomyChannel;
    amountCents: number;
    status: 'pending' | 'approved' | 'used';
}

export interface EconomyPacketClaim {
    claimant: EconomyOwner;
    amountCents: number;
    at: number;
}

/** Unclaimed money is held here, never represented as a character wallet. */
export interface EconomyPacket {
    packetId: string;
    groupId: string;
    sender: EconomyAccountRef;
    packetType: 'direct' | 'lucky';
    target?: EconomyOwner;
    totalCents: number;
    remainingCents: number;
    shares: number;
    claims: EconomyPacketClaim[];
    expiresAt: number;
    status: 'pending' | 'done' | 'returned' | 'expired';
}

export interface LegacyBalanceSource {
    namespace: string;
    /** Stable ID of the old balance, including any subaccount discriminator. */
    recordId: string;
}

interface CommandIdentity {
    /** Stable across retries of the same operation, unique within the user space. */
    commandId: string;
    /** Absolute epoch milliseconds supplied by the caller. */
    at: number;
}

export type EconomyCommand = CommandIdentity & (
    | { type: 'open-balance'; account: EconomyAccountRef; amountCents: number; legacySource?: LegacyBalanceSource }
    | { type: 'transfer' | 'send-gift'; actor: EconomyOwner; fromChannel: EconomyChannel; to: EconomyAccountRef; amountCents: number; note?: string }
    | { type: 'fund-packet'; packetId: string; groupId: string; actor: EconomyOwner; fromChannel: EconomyChannel; totalCents: number; shares: number; packetType: 'direct' | 'lucky'; target?: EconomyOwner; expiresAt: number }
    | { type: 'claim-packet'; packetId: string; actor: EconomyOwner; toChannel: EconomyChannel }
    | { type: 'return-packet' | 'expire-packet'; packetId: string; actor: EconomyOwner }
    | { type: 'fund-order'; actor: EconomyOwner; orderId: string; seller: EconomyAccountRef; payment: EconomyPayment; amountCents: number }
    | { type: 'confirm-receipt'; actor: EconomyOwner; orderId: string }
    | { type: 'buy-property'; actor: EconomyOwner; propertyId: string; payment: EconomyPayment; amountCents: number }
    | { type: 'sell-property'; actor: EconomyOwner; buyer: EconomyOwner; propertyId: string; payment: EconomyPayment; amountCents: number; toChannel: EconomyChannel }
    | { type: 'issue-card'; actor: EconomyOwner; cardId: string; kind: EconomyCardKind; recipient: EconomyOwner; terms: CardAuthorizationTerms }
    | { type: 'accept-card'; actor: EconomyOwner; cardId: string; terms?: CardAuthorizationTerms }
    | { type: 'revoke-card'; actor: EconomyOwner; cardId: string }
    | { type: 'deposit-savings' | 'withdraw-savings'; actor: EconomyOwner; amountCents: number }
    | { type: 'accrue-savings'; actor: EconomyOwner }
    | { type: 'request-order-proxy'; actor: EconomyOwner; orderId: string; seller: EconomyAccountRef; payer: EconomyOwner; channel: EconomyChannel; amountCents: number }
    | { type: 'approve-order-proxy'; actor: EconomyOwner; orderId: string; buyer: EconomyOwner }
    | { type: 'pay-service'; actor: EconomyOwner; payment: EconomyPayment; serviceId: string; serviceName: string; category?: string; amountCents: number; note?: string }
);

export interface WalletPosting extends EconomyBalance {
    kind: 'wallet';
    deltaCents: number;
}

export type EconomyPosting = WalletPosting
    | { kind: 'escrow'; orderId: string; deltaCents: number }
    | { kind: 'packet-escrow'; packetId: string; deltaCents: number }
    | { kind: 'savings'; owner: EconomyOwner; deltaCents: number }
    | { kind: 'system'; reason: 'opening-balance' | 'property-sale' | 'savings-interest' | 'service-income'; deltaCents: number };

type EventDetails =
    | { type: 'balance-opened'; account: EconomyAccountRef; amountCents: number; legacySource?: LegacyBalanceSource }
    | { type: 'transfer-posted' | 'gift-sent'; from: EconomyAccountRef; to: EconomyAccountRef; amountCents: number; note?: string }
    | { type: 'packet-funded' | 'packet-claimed' | 'packet-returned' | 'packet-expired'; packet: EconomyPacket; amountCents: number }
    | { type: 'order-funded' | 'order-settled'; order: SecondhandOrder }
    | { type: 'property-purchased' | 'property-resold'; property: PropertyOwnership }
    | { type: 'card-issued' | 'card-accepted' | 'card-revoked'; card: EconomyCard }
    | { type: 'savings-deposited' | 'savings-withdrawn' | 'savings-accrued'; savings: EconomySavings; amountCents: number }
    | { type: 'order-proxy-requested' | 'order-proxy-approved'; request: OrderProxyRequest }
    | { type: 'service-paid'; serviceId: string; serviceName: string; category?: string; payment: EconomyCharge; amountCents: number; note?: string };

export type EconomyEventDraft = EventDetails & { postings: EconomyPosting[] };

export type EconomyEvent = EconomyEventDraft & {
    sequence: number;
    commandId: string;
    at: number;
    actor: EconomyOwner | null;
};

export interface EconomyLedgerEntry extends WalletPosting {
    sequence: number;
    commandId: string;
    at: number;
    actor: EconomyOwner | null;
    eventType: EconomyEvent['type'];
}

export interface EconomyExecution {
    event: EconomyEvent;
    /** True when the returned event was already committed. */
    replayed: boolean;
}

export interface EconomyPageOptions {
    afterSequence?: number;
    limit?: number;
}

export type EconomyErrorCode =
    | 'invalid_input' | 'invalid_store' | 'idempotency_conflict'
    | 'insufficient_funds' | 'balance_overflow' | 'account_already_open'
    | 'order_exists' | 'order_not_found' | 'property_owned' | 'property_not_found'
    | 'card_exists' | 'card_not_found' | 'card_inactive' | 'card_limit_exceeded'
    | 'proxy_not_found' | 'proxy_inactive'
    | 'packet_exists' | 'packet_not_found' | 'packet_not_pending' | 'packet_expired' | 'packet_already_claimed'
    | 'not_authorized';

export class EconomyError extends Error {
    constructor(readonly code: EconomyErrorCode, message: string) {
        super(message);
        this.name = 'EconomyError';
    }
}
