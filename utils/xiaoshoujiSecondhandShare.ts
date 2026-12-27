import { DB } from './db';
import type { Message } from '../types';
import { getSecondhandListing, type SecondhandListing } from './xiaoshoujiMarketplace';
import type { EconomyChannel, EconomyOwner } from './xiaoshoujiEconomy';
import type { SecondhandCategory } from './xiaoshoujiSecondhandCategories';

export const SECONDHAND_CARD_SOURCE = 'xiaoshouji-secondhand';

/** Immutable snapshot carried by a chat card; live status is read from the order/listing. */
export interface SecondhandCardSnapshot {
    version: 1;
    listingId: string;
    title: string;
    description: string;
    priceCents: number;
    seller: EconomyOwner;
    sellerName: string;
    payoutChannel: EconomyChannel;
    createdAt: number;
    capturedAt: number;
    category?: SecondhandCategory;
}

export interface SecondhandCardMetadata {
    source: typeof SECONDHAND_CARD_SOURCE;
    listingId: string;
    secondhandCard?: SecondhandCardSnapshot;
}

export function isSecondhandCardMetadata(metadata: unknown): metadata is SecondhandCardMetadata {
    if (!metadata || typeof metadata !== 'object') return false;
    const value = metadata as Partial<SecondhandCardMetadata>;
    return value.source === SECONDHAND_CARD_SOURCE && typeof value.listingId === 'string' && value.listingId.length > 0;
}

export function secondhandCardText(listing: Pick<SecondhandListing, 'id' | 'title' | 'description' | 'priceCents'>): string {
    const price = `¥${(listing.priceCents / 100).toFixed(2)}`;
    return `[我在卖 · 二手商品] ${listing.title}，价格 ${price}。${listing.description || '暂无描述'}（商品编号 ${listing.id}）`;
}

export function makeSecondhandCardSnapshot(listing: SecondhandListing, sellerName: string, now = Date.now()): SecondhandCardSnapshot {
    return {
        version: 1,
        listingId: listing.id,
        title: listing.title,
        description: listing.description,
        priceCents: listing.priceCents,
        seller: listing.seller,
        sellerName: sellerName.trim() || (listing.seller.kind === 'player' ? '我' : '角色'),
        payoutChannel: listing.payoutChannel,
        createdAt: listing.createdAt,
        capturedAt: now,
        ...(listing.category ? { category: listing.category } : {}),
    };
}

async function sellerDisplayName(listing: SecondhandListing, fallbackName?: string): Promise<string> {
    if (fallbackName?.trim()) return fallbackName.trim();
    if (listing.seller.kind === 'character') return (await DB.getCharacter(listing.seller.characterId))?.name || '角色';
    return '我';
}

export type SecondhandShareTarget =
    | { kind: 'character'; characterId: string }
    | { kind: 'group'; groupId: string };

/**
 * Manually share a player's listing card to a private chat or a group chat.
 * The card snapshot is what the recipient sees; it never executes a purchase or payment.
 */
export async function shareSecondhandCard(input: {
    listingId: string;
    target: SecondhandShareTarget;
    sellerName?: string;
}): Promise<number> {
    const listing = await getSecondhandListing(input.listingId);
    if (!listing) throw new Error('商品记录不存在');
    if (listing.archived) throw new Error('商品已下架');
    if (listing.seller.kind !== 'player') throw new Error('只能分享自己上架的在卖商品');
    const target = input.target;
    if (target.kind === 'character' && !(await DB.getCharacter(target.characterId))) {
        throw new Error('收件角色不存在');
    }
    if (target.kind === 'group' && !(await DB.getGroups()).some(group => group.id === target.groupId)) {
        throw new Error('群聊不存在');
    }
    const now = Date.now();
    const secondhandCard = makeSecondhandCardSnapshot(listing, await sellerDisplayName(listing, input.sellerName), now);
    const metadata: SecondhandCardMetadata = {
        source: SECONDHAND_CARD_SOURCE,
        listingId: listing.id,
        secondhandCard,
    };
    return DB.saveMessage({
        charId: target.kind === 'character' ? target.characterId : 'user',
        ...(target.kind === 'group' ? { groupId: target.groupId } : {}),
        role: 'user',
        type: 'text',
        content: secondhandCardText(listing),
        timestamp: now,
        metadata,
    });
}

export function secondhandCardFromMessage(message: Pick<Message, 'metadata'>): SecondhandCardMetadata | undefined {
    return isSecondhandCardMetadata(message.metadata) ? message.metadata : undefined;
}
