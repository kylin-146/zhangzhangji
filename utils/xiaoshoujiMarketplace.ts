import { openDB } from './db';
import { createEconomy, createIndexedDbEconomyStore, parseAmountCents } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPayment, OrderProxyRequest, SecondhandOrder } from './xiaoshoujiEconomy';
import { syncEconomyOrderEvent } from './xiaoshoujiEconomy/memoryBridge';
import { SESSION_SPACE_ID } from './userSpaces';

const PREFIX = 'xiaoshouji_secondhand_v1_';
export interface SecondhandListing {
    id: string;
    title: string;
    description: string;
    priceCents: number;
    seller: EconomyOwner;
    payoutChannel: EconomyChannel;
    createdAt: number;
    archived?: boolean;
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

export async function getSecondhandListing(id: string): Promise<SecondhandListing | undefined> {
    const db = await openDB();
    return decode(await readRequest(db.transaction('assets').objectStore('assets').get(key(id))));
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
    title: string; description: string; amountYuan: string; seller: EconomyOwner; payoutChannel: EconomyChannel;
}): Promise<SecondhandListing> {
    const title = input.title.trim().slice(0, 80);
    const description = input.description.trim().slice(0, 1000);
    const priceCents = parseAmountCents(input.amountYuan);
    if (!title || priceCents === null || priceCents < 1) throw new Error('请填写商品名称和有效价格');
    const listing: SecondhandListing = { id: crypto.randomUUID(), title, description, priceCents,
        seller: input.seller, payoutChannel: input.payoutChannel, createdAt: Date.now() };
    const db = await openDB();
    const tx = db.transaction('assets', 'readwrite');
    const settled = done(tx);
    tx.objectStore('assets').add({ id: key(listing.id), data: JSON.stringify(listing) });
    await settled;
    return listing;
}

export async function requestSecondhandProxy(id: string, buyer: EconomyOwner, payer: EconomyOwner, channel: EconomyChannel): Promise<OrderProxyRequest> {
    return withListingLock(id, async () => {
        const listing = await getSecondhandListing(id);
        if (!listing || listing.archived || await economy.getOrder(id)) throw new Error('商品已下架或已付款');
        const result = await economy.execute({ type: 'request-order-proxy', actor: buyer, orderId: id,
            seller: { owner: listing.seller, channel: listing.payoutChannel }, payer, channel,
            amountCents: listing.priceCents, commandId: `secondhand-proxy-request:${id}:${JSON.stringify(buyer)}`, at: Date.now() });
        if (result.event.type !== 'order-proxy-requested') throw new Error('代付申请状态异常');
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
        return result.event.request;
    });
}

export async function buySecondhand(id: string, buyer: EconomyOwner, payment: EconomyChannel | EconomyPayment): Promise<SecondhandOrder> {
    return withListingLock(id, async () => {
    const listing = await getSecondhandListing(id);
    if (!listing || listing.archived) throw new Error('商品已下架');
    if (sameOwner(buyer, listing.seller)) throw new Error('不能购买自己上架的商品');
    const result = await economy.execute({ type: 'fund-order', actor: buyer, orderId: id,
        seller: { owner: listing.seller, channel: listing.payoutChannel }, payment: typeof payment === 'string' ? { kind: 'wallet', channel: payment } : payment,
        amountCents: listing.priceCents, commandId: `secondhand-fund:${id}`, at: Date.now() });
    if (result.event.type !== 'order-funded') throw new Error('订单付款状态异常');
    await syncEconomyOrderEvent(result.event).catch(error => console.warn('[Secondhand] 订单记忆补写失败', error));
    return result.event.order;
    });
}

export async function shipSecondhand(id: string, seller: EconomyOwner, tracking: string): Promise<void> {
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
    store.put({ id: key(id), data: JSON.stringify({ ...listing, shipment: { tracking: code, shippedAt: Date.now() } }) });
    await settled;
}

export async function confirmSecondhandReceipt(id: string, buyer: EconomyOwner): Promise<SecondhandOrder> {
    const listing = await getSecondhandListing(id);
    if (!listing?.shipment) throw new Error('卖家尚未发货');
    const result = await economy.execute({ type: 'confirm-receipt', actor: buyer, orderId: id,
        commandId: `secondhand-receipt:${id}`, at: Date.now() });
    if (result.event.type !== 'order-settled') throw new Error('订单收货状态异常');
    await syncEconomyOrderEvent(result.event).catch(error => console.warn('[Secondhand] 收货记忆补写失败', error));
    return result.event.order;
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
    });
}
