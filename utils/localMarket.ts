import { DB, openDB } from './db';
import { createLocalId } from './localId';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner, EconomyPayment } from './xiaoshoujiEconomy';

/**
 * 本地生活/网购共用的订单底座。
 *
 * - 店铺、商品、订单保存在 assets（与二手/房产的 JSON 记录同一套备份边界）。
 * - 付款与结算全部通过全局经济库：下单时 fund-order 托管，收货时 confirm-receipt 入卖家账户。
 * - 种子商家使用合成商家账户，不占用玩家或角色余额；玩家开店使用 player 账户。
 * - 不在这里处理 UI 文案和角色人设，只保证订单/库存/时间/结算是一条可信状态链。
 */

export type MarketKind = 'meituan' | 'taobao';
export type MarketDeliveryMode = 'real' | 'fast';
export type MarketOrderStatus = 'preparing' | 'delivering' | 'delivered' | 'paid' | 'shipped' | 'completed' | 'cancelled';

export interface MarketProduct {
    id: string;
    name: string;
    description: string;
    priceCents: number;
    emoji: string;
    category: string;
    stock: number;
}

export interface MarketStore {
    id: string;
    kind: MarketKind;
    name: string;
    category: string;
    description: string;
    owner: EconomyOwner;
    sellerChannel: EconomyChannel;
    products: MarketProduct[];
    createdAt: number;
    seed?: boolean;
}

export interface MarketOrderLine {
    productId: string;
    name: string;
    priceCents: number;
    qty: number;
}

export interface MarketOrder {
    id: string;
    kind: MarketKind;
    storeId: string;
    storeName: string;
    seller: EconomyOwner;
    sellerChannel: EconomyChannel;
    buyer: EconomyOwner;
    items: MarketOrderLine[];
    subtotalCents: number;
    deliveryFeeCents: number;
    totalCents: number;
    payment: EconomyPayment;
    status: MarketOrderStatus;
    createdAt: number;
    /** 美团配送预计送达时间 */
    etaAt?: number;
    deliveryMode?: MarketDeliveryMode;
    /** 淘宝自动发货时间（平台种子店铺）；玩家店铺需手动发货 */
    autoShip?: boolean;
    shipAt?: number;
    shippedAt?: number;
    deliverAt?: number;
    deliveredAt?: number;
    settledAt?: number;
    completedAt?: number;
    tracking?: string;
}

interface MarketState {
    version: 1;
    seeded: Record<MarketKind, boolean>;
    stores: MarketStore[];
    orders: MarketOrder[];
}

export const MARKET_ASSET_KEY = 'xiaoshouji_local_market_v1';
export const MARKET_CHANGED = 'xiaoshouji-local-market-changed';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
let cache: MarketState | null = null;
let loadPromise: Promise<MarketState> | null = null;
let queue: Promise<unknown> = Promise.resolve();

const nowMs = () => Date.now();
const money = (value: number) => Math.max(0, Math.round(value));
const ownerKey = (owner: EconomyOwner | undefined) => !owner ? ''
    : owner.kind === 'player' ? 'player' : `character:${owner.characterId}`;
const sameOwner = (a: EconomyOwner, b: EconomyOwner) => ownerKey(a) === ownerKey(b);
const isSyntheticOwner = (owner: EconomyOwner) => owner.kind === 'character' && owner.characterId.startsWith('__market_merchant__:');
const notify = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(MARKET_CHANGED));
};

export const marketOwnerKey = ownerKey;
export const isMarketSeedOwner = isSyntheticOwner;
export const isPlayerOwner = (owner: EconomyOwner) => owner.kind === 'player';

function emptyState(): MarketState {
    return { version: 1, seeded: { meituan: false, taobao: false }, stores: [], orders: [] };
}

function seedOwner(kind: MarketKind, storeIndex: number): EconomyOwner {
    return { kind: 'character', characterId: `__market_merchant__:${kind}:${storeIndex}` };
}

function seedStores(): MarketStore[] {
    const createdAt = 1_700_000_000_000;
    const product = (id: string, name: string, description: string, priceCents: number, emoji: string, stock: number, category: string): MarketProduct => ({
        id, name, description, priceCents, emoji, stock, category,
    });
    const store = (kind: MarketKind, index: number, name: string, category: string, description: string, products: MarketProduct[]): MarketStore => ({
        id: `market-seed-${kind}-${index}`,
        kind,
        name,
        category,
        description,
        owner: seedOwner(kind, index),
        sellerChannel: 'wechat',
        products,
        createdAt,
        seed: true,
    });
    return [
        store('meituan', 1, '老王黄焖鸡', '快餐', '现炒现做，热气腾腾送到家。', [
            product('mt-chicken', '黄焖鸡米饭', '大块鸡腿肉，配一份米饭', 2800, '🍛', 80, '招牌'),
            product('mt-potato', '酸辣土豆丝', '爽脆开胃', 800, '🥔', 60, '小菜'),
            product('mt-rice', '米饭', '东北大米', 200, '🍚', 200, '主食'),
        ]),
        store('meituan', 2, '鲜果时光', '饮品', '今天也要喝一杯甜甜的。', [
            product('mt-mango', '杨枝甘露', '芒果、西柚、椰浆', 1800, '🥭', 50, '招牌'),
            product('mt-lemon', '手打柠檬茶', '少冰半糖', 1200, '🍋', 80, '饮品'),
            product('mt-milktea', '珍珠奶茶', '黑糖珍珠', 1500, '🧋', 80, '饮品'),
        ]),
        store('meituan', 3, '深夜烧烤', '夜宵', '深夜营业，一串就够香。', [
            product('mt-lamb', '羊肉串', '孜然辣椒', 600, '🍢', 120, '烧烤'),
            product('mt-eggplant', '烤茄子', '蒜蓉粉丝', 1200, '🍆', 40, '烧烤'),
        ]),
        store('taobao', 1, '数码小铺', '数码', '小配件，也有大快乐。', [
            product('tb-earphone', '蓝牙耳机', '半入耳，长续航', 9900, '🎧', 30, '耳机'),
            product('tb-powerbank', '迷你充电宝', '10000mAh', 5900, '🔋', 40, '配件'),
        ]),
        store('taobao', 2, '家居好物', '家居', '让房间变得更舒服。', [
            product('tb-candle', '香薰蜡烛', '雪松与橙花', 3900, '🕯️', 30, '香氛'),
            product('tb-box', '桌面收纳盒', '磨砂白', 1900, '🧺', 60, '收纳'),
        ]),
        store('taobao', 3, '零食研究所', '零食', '追剧嘴替。', [
            product('tb-nuts', '每日坚果礼盒', '30 袋装', 4900, '🥜', 50, '坚果'),
            product('tb-chips', '海盐薯片', '大袋装', 1200, '🍟', 100, '膨化'),
        ]),
    ];
}

function normalizeState(value: unknown): MarketState {
    const fallback = emptyState();
    if (!value || typeof value !== 'object') return fallback;
    const raw = value as Partial<MarketState>;
    return {
        version: 1,
        seeded: { meituan: !!raw.seeded?.meituan, taobao: !!raw.seeded?.taobao },
        stores: Array.isArray(raw.stores) ? raw.stores.filter((item): item is MarketStore => !!item && (item.kind === 'meituan' || item.kind === 'taobao')) : [],
        orders: Array.isArray(raw.orders) ? raw.orders : [],
    };
}

async function readState(): Promise<MarketState> {
    if (cache) return cache;
    if (!loadPromise) {
        loadPromise = (async () => {
            let state: MarketState;
            try {
                const raw = await DB.getAsset(MARKET_ASSET_KEY);
                state = raw ? normalizeState(JSON.parse(raw)) : emptyState();
            } catch {
                state = emptyState();
            }
            let changed = false;
            if (!state.seeded.meituan) {
                state.stores.push(...seedStores().filter(item => item.kind === 'meituan'));
                state.seeded.meituan = true;
                changed = true;
            }
            if (!state.seeded.taobao) {
                state.stores.push(...seedStores().filter(item => item.kind === 'taobao'));
                state.seeded.taobao = true;
                changed = true;
            }
            if (changed) {
                try { await DB.saveAsset(MARKET_ASSET_KEY, JSON.stringify(state)); } catch { /* 首次读取失败时仍允许 UI 使用内存态 */ }
            }
            cache = state;
            return state;
        })();
    }
    try {
        return await loadPromise;
    } catch (error) {
        loadPromise = null;
        throw error;
    }
}

async function persist(state: MarketState) {
    await DB.saveAsset(MARKET_ASSET_KEY, JSON.stringify(state));
    cache = state;
    notify();
}

function serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.then(work, work);
    queue = next.then(() => undefined, () => undefined);
    return next;
}

async function mutate<T>(work: (state: MarketState) => Promise<T> | T): Promise<T> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const result = await work(draft);
        await persist(draft);
        return result;
    });
}

/** 读取当前市场快照，不会修改数据；需要推进订单状态时调用 reconcileMarketOrders。 */
export async function getMarketState(): Promise<MarketState> {
    const state = await readState();
    return structuredClone(state);
}

export async function listMarketStores(kind?: MarketKind): Promise<MarketStore[]> {
    const state = await readState();
    return state.stores.filter(store => !kind || store.kind === kind).map(store => structuredClone(store));
}

export async function getMarketStore(storeId: string): Promise<MarketStore | undefined> {
    const state = await readState();
    const store = state.stores.find(item => item.id === storeId);
    return store ? structuredClone(store) : undefined;
}

export async function listMarketOrders(kind?: MarketKind): Promise<MarketOrder[]> {
    const state = await readState();
    return state.orders
        .filter(order => !kind || order.kind === kind)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(order => structuredClone(order));
}

export async function createUserStore(kind: MarketKind, input: { name: string; category: string; description: string }): Promise<MarketStore> {
    const name = input.name.trim().slice(0, 30);
    const category = input.category.trim().slice(0, 20) || (kind === 'meituan' ? '美食' : '好物');
    const description = input.description.trim().slice(0, 160);
    if (!name) throw new Error('请填写店铺名称');
    return mutate(state => {
        if (state.stores.some(store => store.kind === kind && sameOwner(store.owner, { kind: 'player' }))) {
            throw new Error(kind === 'meituan' ? '你已经开了一家外卖店' : '你已经开了一家网店');
        }
        const store: MarketStore = {
            id: `market-store-${createLocalId()}`,
            kind,
            name,
            category,
            description: description || '欢迎光临',
            owner: { kind: 'player' },
            sellerChannel: 'wechat',
            products: [],
            createdAt: nowMs(),
        };
        state.stores.unshift(store);
        return structuredClone(store);
    });
}

export async function addMarketProduct(storeId: string, input: {
    name: string; description: string; priceCents: number; emoji: string; category: string; stock: number;
}): Promise<MarketProduct> {
    const name = input.name.trim().slice(0, 40);
    const description = input.description.trim().slice(0, 160);
    const priceCents = money(input.priceCents);
    const stock = Math.max(0, Math.floor(input.stock));
    if (!name) throw new Error('请填写商品名称');
    if (priceCents < 1) throw new Error('价格必须大于 0');
    if (stock < 1) throw new Error('库存至少为 1');
    return mutate(state => {
        const store = state.stores.find(item => item.id === storeId);
        if (!store) throw new Error('店铺不存在');
        if (!sameOwner(store.owner, { kind: 'player' })) throw new Error('只能管理自己的店铺');
        if (store.products.length >= 60) throw new Error('商品数量已达上限');
        const product: MarketProduct = {
            id: `market-product-${createLocalId()}`,
            name,
            description,
            priceCents,
            emoji: input.emoji.trim().slice(0, 8) || (store.kind === 'meituan' ? '🍽️' : '📦'),
            category: input.category.trim().slice(0, 20) || '其他',
            stock,
        };
        store.products.unshift(product);
        return structuredClone(product);
    });
}

export async function removeMarketProduct(storeId: string, productId: string): Promise<void> {
    await mutate(state => {
        const store = state.stores.find(item => item.id === storeId);
        if (!store) throw new Error('店铺不存在');
        if (!sameOwner(store.owner, { kind: 'player' })) throw new Error('只能管理自己的店铺');
        store.products = store.products.filter(item => item.id !== productId);
    });
}

function requireQuantity(value: number) {
    if (!Number.isSafeInteger(value) || value < 1) throw new Error('商品数量无效');
}

/**
 * 统一下单。付款先进入全局经济托管；Pay 成功后才会扣减库存并生成本地订单。
 * Meituan: preparing -> delivering -> delivered（自动结算）。
 * Taobao: paid -> shipped -> delivered（角色买家自动确认；玩家买家需点确认收货）。
 */
export async function placeMarketOrder(input: {
    kind: MarketKind;
    storeId: string;
    buyer: EconomyOwner;
    items: Array<{ productId: string; qty: number }>;
    payment: EconomyPayment;
    mode?: MarketDeliveryMode;
}): Promise<MarketOrder> {
    if (input.items.length === 0) throw new Error('还没有选择商品');
    if (input.items.length > 50) throw new Error('一次下单商品太多');
    input.items.forEach(item => requireQuantity(item.qty));
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const store = draft.stores.find(item => item.id === input.storeId);
        if (!store) throw new Error('店铺不存在');
        if (sameOwner(store.owner, input.buyer)) {
            throw new Error(input.kind === 'meituan' ? '不能给自己店铺下外卖单' : '不能给自己店铺下订单');
        }
        const lines: MarketOrderLine[] = [];
        for (const item of input.items) {
            const product = store.products.find(row => row.id === item.productId);
            if (!product) throw new Error('商品已下架');
            if (product.stock < item.qty) throw new Error(`${product.name} 库存不足`);
            lines.push({ productId: product.id, name: product.name, priceCents: product.priceCents, qty: item.qty });
        }
        const subtotalCents = lines.reduce((sum, line) => sum + line.priceCents * line.qty, 0);
        const deliveryFeeCents = input.kind === 'meituan' ? 300 : 0;
        const totalCents = subtotalCents + deliveryFeeCents;
        if (totalCents < 1) throw new Error('订单金额无效');
        const now = nowMs();
        const id = `lm-${input.kind}-${createLocalId()}`;
        // 资金托管：如果余额/卡片不足，经济层会抛错，下面不会改库存或写订单。
        await economy.execute({
            type: 'fund-order',
            actor: input.buyer,
            orderId: id,
            seller: { owner: store.owner, channel: store.sellerChannel },
            payment: input.payment,
            amountCents: totalCents,
            commandId: `local-market-fund:${id}`,
            at: now,
        });
        for (const line of lines) {
            const product = store.products.find(row => row.id === line.productId);
            if (product) product.stock = Math.max(0, product.stock - line.qty);
        }
        const order: MarketOrder = {
            id,
            kind: input.kind,
            storeId: store.id,
            storeName: store.name,
            seller: structuredClone(store.owner),
            sellerChannel: store.sellerChannel,
            buyer: structuredClone(input.buyer),
            items: lines,
            subtotalCents,
            deliveryFeeCents,
            totalCents,
            payment: input.payment,
            status: input.kind === 'meituan' ? 'preparing' : 'paid',
            createdAt: now,
            ...(input.kind === 'meituan' ? {
                etaAt: now + (input.mode === 'fast' ? 35_000 : 35 * 60_000),
                deliveryMode: input.mode === 'fast' ? 'fast' : 'real',
            } : {
                autoShip: isSyntheticOwner(store.owner),
                shipAt: now + 15_000,
            }),
        };
        draft.orders.unshift(order);
        await persist(draft);
        return structuredClone(order);
    });
}

/** 商家（玩家）自己的淘宝店铺发货；平台种子店由 reconcile 自动发货。 */
export async function shipTaobaoOrder(orderId: string): Promise<MarketOrder> {
    return mutate(state => {
        const order = state.orders.find(item => item.id === orderId);
        if (!order) throw new Error('订单不存在');
        if (order.kind !== 'taobao') throw new Error('只有淘宝订单需要发货');
        if (!sameOwner(order.seller, { kind: 'player' })) throw new Error('只有店主可以发货');
        if (order.status !== 'paid' && order.status !== 'shipped') throw new Error('订单当前不能发货');
        const now = nowMs();
        order.status = 'shipped';
        order.shippedAt = now;
        order.deliverAt = now + 20_000;
        order.tracking = `SF${order.id.slice(-10).toUpperCase()}`;
        return structuredClone(order);
    });
}

/** 买家确认收货（玩家买家的淘宝订单）；角色买家的订单由 reconcile 自动确认。 */
export async function confirmMarketReceipt(orderId: string, actor: EconomyOwner): Promise<MarketOrder> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const order = draft.orders.find(item => item.id === orderId);
        if (!order) throw new Error('订单不存在');
        if (!sameOwner(order.buyer, actor)) throw new Error('只有买家可以确认收货');
        if (!order.settledAt) {
            await economy.execute({
                type: 'confirm-receipt',
                actor,
                orderId,
                commandId: `local-market-receipt:${orderId}`,
                at: nowMs(),
            });
            order.settledAt = nowMs();
        }
        order.status = 'completed';
        order.completedAt = order.completedAt ?? nowMs();
        await persist(draft);
        return structuredClone(order);
    });
}

/**
 * 推进时间驱动的订单状态并结算。
 * 这个函数可被全局灵动岛、App 前台定时器、桌面恢复时多次调用，所有状态迁移都幂等。
 */
export async function reconcileMarketOrders(): Promise<void> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const now = nowMs();
        let changed = false;
        for (const order of draft.orders) {
            if (order.kind === 'meituan') {
                if (order.status === 'preparing' || order.status === 'delivering') {
                    const prepMs = Math.max(0, Math.floor((order.etaAt! - order.createdAt) * 0.15));
                    if (now >= order.etaAt!) {
                        order.status = 'delivered';
                        order.deliveredAt = order.etaAt!;
                        changed = true;
                    } else if (now >= order.createdAt + prepMs && order.status === 'preparing') {
                        order.status = 'delivering';
                        changed = true;
                    }
                }
                if (order.status === 'delivered' && !order.settledAt) {
                    try {
                        await economy.execute({
                            type: 'confirm-receipt',
                            actor: order.buyer,
                            orderId: order.id,
                            commandId: `local-market-receipt:${order.id}`,
                            at: now,
                        });
                        order.settledAt = now;
                        order.completedAt = now;
                        changed = true;
                    } catch { /* 下一轮重试；不要阻断其它订单 */ }
                }
                continue;
            }
            // Taobao
            if (order.status === 'paid' && order.autoShip && now >= (order.shipAt ?? 0)) {
                order.status = 'shipped';
                order.shippedAt = now;
                order.deliverAt = now + 20_000;
                order.tracking = `SF${order.id.slice(-10).toUpperCase()}`;
                changed = true;
            }
            if (order.status === 'shipped' && now >= (order.deliverAt ?? 0)) {
                order.status = 'delivered';
                order.deliveredAt = now;
                changed = true;
            }
            if (order.status === 'delivered' && !order.settledAt && order.buyer.kind !== 'player') {
                try {
                    await economy.execute({
                        type: 'confirm-receipt',
                        actor: order.buyer,
                        orderId: order.id,
                        commandId: `local-market-receipt:${order.id}`,
                        at: now,
                    });
                    order.settledAt = now;
                    order.completedAt = now;
                    changed = true;
                } catch { /* 下一轮重试 */ }
            }
        }
        if (changed) await persist(draft);
    });
}

export async function pickWalletPayment(owner: EconomyOwner, amountCents: number): Promise<EconomyPayment> {
    const balances = await economy.getBalances(owner);
    const channel = (['wechat', 'alipay', 'bank'] as const).find(item => balances[item] >= amountCents);
    if (!channel) throw new Error('余额不足');
    return { kind: 'wallet', channel };
}

export async function getActiveMeituanOrders(): Promise<MarketOrder[]> {
    const state = await readState();
    return state.orders
        .filter(order => order.kind === 'meituan' && (order.status === 'preparing' || order.status === 'delivering'))
        .sort((a, b) => (a.etaAt ?? Number.MAX_SAFE_INTEGER) - (b.etaAt ?? Number.MAX_SAFE_INTEGER))
        .map(order => structuredClone(order));
}

export async function getActiveTaobaoShipments(): Promise<MarketOrder[]> {
    const state = await readState();
    return state.orders
        .filter(order => order.kind === 'taobao' && order.status === 'shipped')
        .sort((a, b) => (a.deliverAt ?? Number.MAX_SAFE_INTEGER) - (b.deliverAt ?? Number.MAX_SAFE_INTEGER))
        .map(order => structuredClone(order));
}

export function marketMoney(value: number): string {
    return `¥${(value / 100).toFixed(2)}`;
}
