import { openDB } from './db';
import { EconomyError, createEconomy, createIndexedDbEconomyStore, parseAmountCents } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPayment, OrderProxyRequest, SecondhandOrder } from './xiaoshoujiEconomy';
import { syncEconomyOrderEvent } from './xiaoshoujiEconomy/memoryBridge';
import { SESSION_SPACE_ID } from './userSpaces';
import { isSecondhandCategory, type SecondhandCategory } from './xiaoshoujiSecondhandCategories';
import { MUSE_SECONDHAND_CATALOG, MUSE_SECONDHAND_SEED_KEY, museSecondhandImageUrl } from './xiaoshoujiMuseSecondhand';

const PREFIX = 'xiaoshouji_secondhand_v1_';
/** Cards and the store UI listen for this to refresh order/packing/logistics state. */
export const SECONDHAND_CHANGED = 'xiaoshouji-secondhand-changed';
const notifyChanged = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SECONDHAND_CHANGED));
};
export interface SecondhandListing {
    id: string;
    title: string;
    description: string;
    priceCents: number;
    seller: EconomyOwner;
    payoutChannel: EconomyChannel;
    createdAt: number;
    category?: SecondhandCategory;
    /** 商品实拍图；没有时前端回退到分类插画。本地预置图为 public/secondhand-muse。 */
    image?: string;
    archived?: boolean;
    /** 卖家已经把订单打包，等待交给物流。 */
    packedAt?: number;
    shipment?: { tracking: string; shippedAt: number };
}
export interface ListingWithOrder { listing: SecondhandListing; order?: SecondhandOrder; proxyRequests: OrderProxyRequest[] }
const sameOwner = (a: EconomyOwner, b: EconomyOwner) => a.kind === 'player' ? b.kind === 'player'
    : b.kind === 'character' && a.characterId === b.characterId;
const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const listingQueues = new Map<string, Promise<void>>();
function withListingLock<T>(id: string, work: () => Promise<T>): Promise<T> {
    const previous = listingQueues.get(id) ?? Promise.resolve();
    const run: Promise<T> = previous.then(async () => {
        if (typeof navigator !== 'undefined' && navigator.locks) {
            return await navigator.locks.request(`xiaoshouji-secondhand:${SESSION_SPACE_ID}:${id}`, work);
        }
        return await work();
    });
    const tail = run.then(() => {}, () => {});
    listingQueues.set(id, tail);
    void tail.then(() => { if (listingQueues.get(id) === tail) listingQueues.delete(id); });
    return run;
}
const readRequest = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});
const done = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('二手商品保存中断'));
    tx.onerror = () => reject(tx.error ?? new Error('二手商品保存失败'));
});
const key = (id: string) => PREFIX + id;
function decode(row: { data: string } | undefined): SecondhandListing | undefined {
    if (!row) return undefined;
    const listing = JSON.parse(row.data) as SecondhandListing;
    if (!listing?.id || typeof listing.title !== 'string' || !Number.isSafeInteger(listing.priceCents)) throw new Error('商品记录损坏');
    return listing;
}
const listingImage = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const image = value.trim();
    if (!image || image.length > 4096) return undefined;
    return /^(?:https:\/\/|\/(?!\/)|\.\/|data:image\/(?:png|jpe?g|webp);base64,)/i.test(image) ? image : undefined;
};

export async function getSecondhandListing(id: string): Promise<SecondhandListing | undefined> {
    const db = await openDB();
    return decode(await readRequest(db.transaction('assets').objectStore('assets').get(key(id))));
}

export async function getSecondhandOrder(id: string): Promise<SecondhandOrder | undefined> {
    return economy.getOrder(id);
}

export async function listSecondhandListings(): Promise<ListingWithOrder[]> {
    const db = await openDB();
    const rows = await readRequest<{ id: string; data: string }[]>(db.transaction('assets').objectStore('assets')
        .getAll(IDBKeyRange.bound(PREFIX, PREFIX + '\uffff')));
    const listings = rows.map(decode).filter((listing): listing is SecondhandListing => !!listing);
    const requests = await economy.listOrderProxies();
    return Promise.all(listings.sort((a, b) => b.createdAt - a.createdAt).map(async listing =>
        ({ listing, order: await economy.getOrder(listing.id), proxyRequests: requests.filter(request => request.orderId === listing.id) })));
}

export async function publishSecondhand(input: {
    title: string; description: string; amountYuan: string; seller: EconomyOwner; payoutChannel: EconomyChannel; category?: SecondhandCategory; image?: string;
}): Promise<SecondhandListing> {
    const title = input.title.trim().slice(0, 80);
    const description = input.description.trim().slice(0, 1000);
    const priceCents = parseAmountCents(input.amountYuan);
    if (!title || priceCents === null || priceCents < 1) throw new Error('请填写商品名称和有效价格');
    const category = isSecondhandCategory(input.category) ? input.category : undefined;
    const image = listingImage(input.image);
    const listing: SecondhandListing = { id: crypto.randomUUID(), title, description, priceCents,
        seller: input.seller, payoutChannel: input.payoutChannel, createdAt: Date.now(),
        ...(category ? { category } : {}), ...(image ? { image } : {}) };
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const settled = done(tx);
    tx.objectStore('assets').add({ id: key(listing.id), data: JSON.stringify(listing) });
    await settled;
    notifyChanged();
    return listing;
}

/**
 * 给二手商店补一批 Muse 商品。仅第一次写入；之后只检查标记，不重复上架。
 * 商品卖给谁由现有角色承担（第一个参数传角色 ID），没有角色时先不写，等有角色后再初始化。
 */
export async function seedMuseSecondhandListings(characterIds: string[]): Promise<number> {
    const sellers = characterIds.map(id => id.trim()).filter(Boolean);
    if (!sellers.length) return 0;
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const settled = done(tx);
    const store = tx.objectStore('assets');
    const marker = await readRequest<{ id: string; data: string } | undefined>(store.get(MUSE_SECONDHAND_SEED_KEY));
    if (marker) {
        await settled;
        return 0;
    }
    const seededAt = Date.now();
    let added = 0;
    for (const [index, item] of MUSE_SECONDHAND_CATALOG.entries()) {
        const priceCents = parseAmountCents(item.priceYuan);
        if (priceCents === null || priceCents < 1) continue;
        const category = isSecondhandCategory(item.category) ? item.category : undefined;
        const listing: SecondhandListing = {
            id: `muse-${item.slug}`,
            title: item.title.trim().slice(0, 80),
            description: item.description.trim().slice(0, 1000),
            priceCents,
            seller: { kind: 'character', characterId: sellers[index % sellers.length] },
            payoutChannel: index % 2 === 0 ? 'wechat' : 'alipay',
            createdAt: seededAt - index * 60_000,
            ...(category ? { category } : {}),
            image: museSecondhandImageUrl(item.imageFile),
        };
        store.put({ id: key(listing.id), data: JSON.stringify(listing) });
        added += 1;
    }
    store.put({ id: MUSE_SECONDHAND_SEED_KEY, data: JSON.stringify({ version: 1, count: added, seededAt }) });
    await settled;
    notifyChanged();
    return added;
}

export async function requestSecondhandProxy(id: string, buyer: EconomyOwner, payer: EconomyOwner, channel: EconomyChannel): Promise<OrderProxyRequest> {
    return withListingLock(id, async () => {
        const listing = await getSecondhandListing(id);
        if (!listing || listing.archived || await economy.getOrder(id)) throw new Error('商品已下架或已付款');
        if (payer.kind !== 'character') throw new Error('二手交易只能申请角色代付');
        if (sameOwner(payer, buyer)) throw new Error('代付人不能是买家自己');
        if (sameOwner(payer, listing.seller)) throw new Error('代付人不能是卖家');
        const result = await economy.execute({ type: 'request-order-proxy', actor: buyer, orderId: id,
            seller: { owner: listing.seller, channel: listing.payoutChannel }, payer, channel,
            amountCents: listing.priceCents, commandId: `secondhand-proxy-request:${id}:${JSON.stringify(buyer)}`, at: Date.now() });
        if (result.event.type !== 'order-proxy-requested') throw new Error('代付申请状态异常');
        notifyChanged();
        return result.event.request;
    });
}

export async function approveSecondhandProxy(id: string, buyer: EconomyOwner, payer: EconomyOwner): Promise<OrderProxyRequest> {
    return withListingLock(id, async () => {
        const listing = await getSecondhandListing(id);
        if (!listing || listing.archived || await economy.getOrder(id)) throw new Error('商品已下架或已付款');
        const result = await economy.execute({ type: 'approve-order-proxy', actor: payer, orderId: id,
            buyer, commandId: `secondhand-proxy-approve:${id}:${JSON.stringify(buyer)}`, at: Date.now() });
        if (result.event.type !== 'order-proxy-approved') throw new Error('代付确认状态异常');
        notifyChanged();
        return result.event.request;
    });
}

export async function buySecondhand(id: string, buyer: EconomyOwner, payment: EconomyChannel | EconomyPayment): Promise<SecondhandOrder> {
    return withListingLock(id, async () => {
    const listing = await getSecondhandListing(id);
    if (!listing || listing.archived) throw new Error('商品已下架');
    if (sameOwner(buyer, listing.seller)) throw new Error('不能购买自己上架的商品');
    const existing = await economy.getOrder(id);
    if (existing) {
        if (!sameOwner(existing.buyer, buyer)) throw new Error('商品已被其他买家付款');
        return existing;
    }
    const result = await economy.execute({ type: 'fund-order', actor: buyer, orderId: id,
        seller: { owner: listing.seller, channel: listing.payoutChannel }, payment: typeof payment === 'string' ? { kind: 'wallet', channel: payment } : payment,
        amountCents: listing.priceCents, commandId: `secondhand-fund:${id}`, at: Date.now() });
    if (result.event.type !== 'order-funded') throw new Error('订单付款状态异常');
    await syncEconomyOrderEvent(result.event).catch(error => console.warn('[Secondhand] 订单记忆补写失败', error));
    notifyChanged();
    return result.event.order;
    });
}

/** Seller marks a paid order as packed. Retried calls are idempotent. */
export async function packSecondhand(id: string, seller: EconomyOwner): Promise<SecondhandListing> {
    return withListingLock(id, async () => {
        const order = await economy.getOrder(id);
        if (!order || order.status !== 'held') throw new Error('订单尚未付款或已完成');
        if (!sameOwner(seller, order.seller.owner)) throw new Error('只有卖家可以打包');
        const db = await openDB();
        const tx = db.transaction('assets', 'readwrite');
        const settled = done(tx);
        void settled.catch(() => {});
        const store = tx.objectStore('assets');
        const listing = decode(await readRequest<{ id: string; data: string } | undefined>(store.get(key(id))));
        if (!listing) { tx.abort(); throw new Error('商品记录不存在'); }
        if (listing.shipment) { tx.abort(); throw new Error('此订单已经发货'); }
        if (listing.packedAt) return listing;
        const packed = { ...listing, packedAt: Date.now() };
        store.put({ id: key(id), data: JSON.stringify(packed) });
        await settled;
        notifyChanged();
        return packed;
    });
}

export async function shipSecondhand(id: string, seller: EconomyOwner, tracking: string): Promise<void> {
    return withListingLock(id, async () => {
        const order = await economy.getOrder(id);
        if (!order || order.status !== 'held') throw new Error('订单尚未付款或已完成');
        if (!sameOwner(seller, order.seller.owner)) throw new Error('只有卖家可以发货');
        const code = tracking.trim().slice(0, 80);
        if (!code) throw new Error('请填写物流单号或配送说明');
        const db = await openDB();
        const tx = db.transaction('assets', 'readwrite');
        const settled = done(tx);
        void settled.catch(() => {});
        const store = tx.objectStore('assets');
        const row = await readRequest<{ id: string; data: string } | undefined>(store.get(key(id)));
        const listing = decode(row);
        if (!listing) { tx.abort(); throw new Error('商品记录不存在'); }
        if (listing.shipment) { tx.abort(); throw new Error('此订单已经发货'); }
        // Older flows shipped directly. Keep those calls valid while recording the packing step.
        const packedAt = listing.packedAt ?? Date.now();
        store.put({ id: key(id), data: JSON.stringify({ ...listing, packedAt, shipment: { tracking: code, shippedAt: Date.now() } }) });
        await settled;
        notifyChanged();
    });
}

export async function confirmSecondhandReceipt(id: string, buyer: EconomyOwner): Promise<SecondhandOrder> {
    return withListingLock(id, async () => {
        const listing = await getSecondhandListing(id);
        if (!listing?.shipment) throw new Error('卖家尚未发货');
        const result = await economy.execute({ type: 'confirm-receipt', actor: buyer, orderId: id,
            commandId: `secondhand-receipt:${id}`, at: Date.now() });
        if (result.event.type !== 'order-settled') throw new Error('订单收货状态异常');
        await syncEconomyOrderEvent(result.event).catch(error => console.warn('[Secondhand] 收货记忆补写失败', error));
        notifyChanged();
        return result.event.order;
    });
}

const CHARACTER_WALLET_CHANNELS: EconomyChannel[] = ['wechat', 'alipay', 'bank'];

/**
 * Character-initiated purchase. It only commits when one of the character's own
 * channels can cover the price; otherwise no order, debit or memory is written.
 */
export async function buySecondhandForCharacter(id: string, characterId: string, channel?: EconomyChannel): Promise<SecondhandOrder> {
    const buyer: EconomyOwner = { kind: 'character', characterId };
    if (channel) return buySecondhand(id, buyer, channel);
    const listing = await getSecondhandListing(id);
    if (!listing || listing.archived) throw new Error('商品已下架');
    if (sameOwner(buyer, listing.seller)) throw new Error('不能购买自己上架的商品');
    const existing = await economy.getOrder(id);
    if (existing) {
        if (!sameOwner(existing.buyer, buyer)) throw new Error('商品已被其他买家付款');
        return existing;
    }
    let lastInsufficient: EconomyError | undefined;
    for (const candidate of CHARACTER_WALLET_CHANNELS) {
        const balance = await economy.getBalance({ owner: buyer, channel: candidate });
        if (balance < listing.priceCents) continue;
        try {
            return await buySecondhand(id, buyer, candidate);
        } catch (error) {
            if (error instanceof EconomyError && error.code === 'insufficient_funds') {
                lastInsufficient = error;
                continue;
            }
            throw error;
        }
    }
    throw lastInsufficient ?? new EconomyError('insufficient_funds', '角色余额不足，无法自主购买');
}

export type CharacterSecondhandAction = 'buy' | 'pack' | 'ship' | 'receive';

/** Single callable entry for chat/worker flows; every action still enforces buyer/seller identity. */
export async function executeCharacterSecondhandAction(input: {
    listingId: string;
    characterId: string;
    action: CharacterSecondhandAction;
    channel?: EconomyChannel;
    tracking?: string;
}): Promise<{ action: CharacterSecondhandAction; listing?: SecondhandListing; order?: SecondhandOrder }> {
    const { listingId, characterId, action } = input;
    const character: EconomyOwner = { kind: 'character', characterId };
    if (action === 'buy') return { action, order: await buySecondhandForCharacter(listingId, characterId, input.channel) };
    if (action === 'pack') return { action, listing: await packSecondhand(listingId, character), order: await economy.getOrder(listingId) };
    if (action === 'ship') {
        const listing = await getSecondhandListing(listingId);
        if (!listing) throw new Error('商品记录不存在');
        const code = input.tracking?.trim() || `角色发货-${listingId.slice(0, 8)}`;
        await shipSecondhand(listingId, character, code);
        return { action, listing: await getSecondhandListing(listingId), order: await economy.getOrder(listingId) };
    }
    return { action, listing: await getSecondhandListing(listingId), order: await confirmSecondhandReceipt(listingId, character) };
}

export async function archiveSecondhand(id: string, seller: EconomyOwner): Promise<void> {
    return withListingLock(id, async () => {
    if (await economy.getOrder(id)) throw new Error('已有订单，不能下架');
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const settled = done(tx);
    void settled.catch(() => {});
    const store = tx.objectStore('assets');
    const row = await readRequest<{ id: string; data: string } | undefined>(store.get(key(id)));
    const listing = decode(row);
    if (!listing || !sameOwner(seller, listing.seller)) { tx.abort(); throw new Error('只有卖家可以下架商品'); }
    store.put({ id: key(id), data: JSON.stringify({ ...listing, archived: true }) });
    await settled;
    notifyChanged();
    });
}
