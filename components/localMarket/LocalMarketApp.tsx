import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useOS } from '../../context/OSContext';
import { AppID } from '../../types';
import EconomyPaymentPicker from '../EconomyPaymentPicker';
import type { EconomyOwner, EconomyPayment } from '../../utils/xiaoshoujiEconomy';
import {
    MARKET_CHANGED,
    addMarketProduct,
    confirmMarketReceipt,
    createUserStore,
    getMarketState,
    listMarketStores,
    marketMoney,
    marketOwnerKey,
    pickWalletPayment,
    placeMarketOrder,
    reconcileMarketOrders,
    removeMarketProduct,
    shipTaobaoOrder,
} from '../../utils/localMarket';
import type { MarketDeliveryMode, MarketKind, MarketOrder, MarketStore } from '../../utils/localMarket';

type Props = {
    kind: MarketKind;
    initialTab?: 'home' | 'orders' | 'shop' | 'pickup';
    initialDeliveryMode?: MarketDeliveryMode;
    onProfile?: () => void;
};
type Tab = 'home' | 'orders' | 'shop' | 'pickup';
type Buyer = { id: string; name: string; owner: EconomyOwner };

const orderStatusText = (order: MarketOrder) => {
    if (order.kind === 'meituan') {
        if (order.status === 'preparing') return '商家备餐中';
        if (order.status === 'delivering') return '配送中';
        return '已送达';
    }
    if (order.status === 'paid') return '待发货';
    if (order.status === 'shipped') return '运输中';
    if (order.status === 'delivered') return order.settledAt ? '已签收' : '已签收 · 待确认';
    if (order.status === 'completed') return '已完成';
    if (order.status === 'cancelled') return '已取消';
    return '处理中';
};

const etaText = (order: MarketOrder) => {
    if (!order.etaAt) return '';
    const remaining = Math.max(0, order.etaAt - Date.now());
    const minutes = Math.floor(remaining / 60_000);
    const seconds = Math.floor((remaining % 60_000) / 1000);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

function makeOwner(id: string): EconomyOwner {
    return id === 'player' ? { kind: 'player' } : { kind: 'character', characterId: id };
}

export default function LocalMarketApp({ kind, initialTab = 'home', initialDeliveryMode, onProfile }: Props) {
    const { closeApp, openApp, characters, userProfile } = useOS();
    const isMeituan = kind === 'meituan';
    const brand = isMeituan ? '美团外卖' : '淘宝';
    const accent = isMeituan ? '#ffd100' : '#ff5000';
    const accentText = isMeituan ? '#1f2937' : '#ffffff';
    const [tab, setTab] = useState<Tab>(initialTab);
    const [stores, setStores] = useState<MarketStore[]>([]);
    const [orders, setOrders] = useState<MarketOrder[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [search, setSearch] = useState('');
    const [actorId, setActorId] = useState('player');
    const [payment, setPayment] = useState<EconomyPayment>({ kind: 'wallet', channel: 'wechat' });
    const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
    const [cart, setCart] = useState<Record<string, number>>({});
    const [mode, setMode] = useState<MarketDeliveryMode>(initialDeliveryMode ?? 'real');
    const [storeOpen, setStoreOpen] = useState(false);
    const [storeName, setStoreName] = useState('');
    const [storeCategory, setStoreCategory] = useState(isMeituan ? '美食' : '好物');
    const [storeDescription, setStoreDescription] = useState('');
    const [productOpen, setProductOpen] = useState(false);
    const [productName, setProductName] = useState('');
    const [productDescription, setProductDescription] = useState('');
    const [productPrice, setProductPrice] = useState('');
    const [productStock, setProductStock] = useState('20');
    const [productEmoji, setProductEmoji] = useState(isMeituan ? '🍱' : '📦');
    const [productCategory, setProductCategory] = useState('其他');

    const actors: Buyer[] = useMemo(() => [
        { id: 'player', name: userProfile.name || '我', owner: { kind: 'player' } },
        ...characters.map(character => ({ id: character.id, name: character.name, owner: { kind: 'character' as const, characterId: character.id } })),
    ], [characters, userProfile.name]);
    const actor = actors.find(item => item.id === actorId) || actors[0];
    const actorKey = marketOwnerKey(actor.owner);
    const names = useMemo(() => new Map(actors.map(item => [item.id, item.name])), [actors]);
    const ownerName = useCallback((owner: EconomyOwner) => {
        if (owner.kind === 'player') return userProfile.name || '我';
        return characters.find(character => character.id === owner.characterId)?.name || '平台商家';
    }, [characters, userProfile.name]);

    const reload = useCallback(async () => {
        await reconcileMarketOrders();
        const [state, nextStores] = await Promise.all([getMarketState(), listMarketStores(kind)]);
        setStores(nextStores);
        setOrders(state.orders.filter(order => order.kind === kind));
        setLoading(false);
    }, [kind]);

    useEffect(() => {
        let alive = true;
        const tick = () => { if (alive) void reload().catch(() => { if (alive) setLoading(false); }); };
        void tick();
        const timer = window.setInterval(tick, 1500);
        const onChanged = () => { if (alive) void reload().catch(() => {}); };
        window.addEventListener(MARKET_CHANGED, onChanged);
        return () => { alive = false; window.clearInterval(timer); window.removeEventListener(MARKET_CHANGED, onChanged); };
    }, [reload]);

    useEffect(() => {
        // 切换身份时付款方式回到钱包；否则可能带着上一角色的卡/代付授权。
        setPayment({ kind: 'wallet', channel: 'wechat' });
    }, [actorId]);

    const myStore = stores.find(store => marketOwnerKey(store.owner) === 'player');
    const selectedStore = selectedStoreId ? stores.find(store => store.id === selectedStoreId) : undefined;
    const myOrders = orders.filter(order => marketOwnerKey(order.buyer) === actorKey);
    const sellerOrders = orders.filter(order => marketOwnerKey(order.seller) === 'player');
    const visibleStores = stores.filter(store => {
        if (!search.trim()) return true;
        const needle = search.trim().toLowerCase();
        return [store.name, store.category, store.description, ...store.products.map(product => `${product.name} ${product.description}`)]
            .some(value => value.toLowerCase().includes(needle));
    });
    const cartLines = selectedStore ? selectedStore.products
        .map(product => ({ product, qty: cart[product.id] || 0 }))
        .filter(line => line.qty > 0) : [];
    const cartCount = cartLines.reduce((sum, line) => sum + line.qty, 0);
    const subtotalCents = cartLines.reduce((sum, line) => sum + line.product.priceCents * line.qty, 0);
    const deliveryFeeCents = isMeituan && cartCount > 0 ? 300 : 0;
    const totalCents = subtotalCents + deliveryFeeCents;

    const resetStoreForm = () => { setStoreOpen(false); setStoreName(''); setStoreDescription(''); };
    const resetProductForm = () => {
        setProductOpen(false); setProductName(''); setProductDescription(''); setProductPrice('');
        setProductStock('20'); setProductEmoji(isMeituan ? '🍱' : '📦'); setProductCategory('其他');
    };

    async function createStore() {
        if (busy) return;
        setBusy(true); setMessage('');
        try {
            await createUserStore(kind, { name: storeName, category: storeCategory, description: storeDescription });
            resetStoreForm();
            await reload();
            setTab('shop');
            setMessage(isMeituan ? '店铺已开张，可以上架菜品了' : '网店已开张，可以上架商品了');
        } catch (cause) { setMessage(cause instanceof Error ? cause.message : '开店失败'); }
        finally { setBusy(false); }
    }

    async function addProduct() {
        if (!myStore || busy) return;
        setBusy(true); setMessage('');
        try {
            const price = Number(productPrice);
            if (!Number.isFinite(price) || price <= 0) throw new Error('请输入有效价格');
            await addMarketProduct(myStore.id, {
                name: productName, description: productDescription,
                priceCents: Math.round(price * 100), emoji: productEmoji,
                category: productCategory, stock: Number(productStock),
            });
            resetProductForm();
            await reload();
            setMessage('商品已上架');
        } catch (cause) { setMessage(cause instanceof Error ? cause.message : '上架失败'); }
        finally { setBusy(false); }
    }

    async function removeProduct(productId: string) {
        if (!myStore || busy) return;
        setBusy(true); setMessage('');
        try { await removeMarketProduct(myStore.id, productId); await reload(); setMessage('商品已下架'); }
        catch (cause) { setMessage(cause instanceof Error ? cause.message : '下架失败'); }
        finally { setBusy(false); }
    }

    function openStore(store: MarketStore) {
        setSelectedStoreId(store.id);
        setCart({});
        setMode(initialDeliveryMode ?? 'real');
        setMessage('');
    }

    function setQuantity(productId: string, next: number) {
        const store = selectedStore;
        const product = store?.products.find(item => item.id === productId);
        if (!store || !product) return;
        const quantity = Math.max(0, Math.min(product.stock, next));
        setCart(previous => {
            const nextCart = { ...previous };
            if (quantity === 0) delete nextCart[productId];
            else nextCart[productId] = quantity;
            return nextCart;
        });
    }

    async function checkout() {
        if (!selectedStore || busy || cartCount === 0) return;
        setBusy(true); setMessage('');
        try {
            await placeMarketOrder({
                kind, storeId: selectedStore.id, buyer: actor.owner,
                items: cartLines.map(line => ({ productId: line.product.id, qty: line.qty })),
                payment, mode: isMeituan ? mode : undefined,
            });
            setCart({});
            setSelectedStoreId(null);
            setTab('orders');
            setMessage(isMeituan ? '下单成功，商家正在备餐' : '下单成功，等待卖家发货');
            await reload();
        } catch (cause) {
            const text = cause instanceof Error ? cause.message : '下单失败';
            setMessage(text.includes('余额') || text.includes('不足') ? `${text}（换一个付款方式或先给对应身份充值）` : text);
        } finally { setBusy(false); }
    }

    async function shipOrder(orderId: string) {
        if (busy) return;
        setBusy(true); setMessage('');
        try { await shipTaobaoOrder(orderId); await reload(); setMessage('已发货，快递单号已生成'); }
        catch (cause) { setMessage(cause instanceof Error ? cause.message : '发货失败'); }
        finally { setBusy(false); }
    }

    async function confirmReceipt(orderId: string) {
        if (busy) return;
        setBusy(true); setMessage('');
        try { await confirmMarketReceipt(orderId, actor.owner); await reload(); setMessage('已确认收货，款项已结算给卖家'); }
        catch (cause) { setMessage(cause instanceof Error ? cause.message : '确认收货失败'); }
        finally { setBusy(false); }
    }

    async function letCharacterOrder() {
        if (!myStore || busy || characters.length === 0) return;
        setBusy(true); setMessage('');
        try {
            for (const character of characters) {
                const buyer: EconomyOwner = { kind: 'character', characterId: character.id };
                for (const product of myStore.products) {
                    if (product.stock < 1) continue;
                    const amount = product.priceCents + (isMeituan ? 300 : 0);
                    try {
                        const rolePayment = await pickWalletPayment(buyer, amount);
                        await placeMarketOrder({
                            kind, storeId: myStore.id, buyer,
                            items: [{ productId: product.id, qty: 1 }],
                            payment: rolePayment, mode: isMeituan ? 'fast' : undefined,
                        });
                        setMessage(`${character.name} 已经下单：${product.name}`);
                        await reload();
                        return;
                    } catch { /* 余额不足/不能下单则继续找下一个角色或商品 */ }
                }
            }
            setMessage('没有角色能支付这一单，先给 TA 的钱包充值');
        } finally { setBusy(false); }
    }

    const renderHeader = () => (
        <header className="shrink-0 px-4 pb-3" style={{ background: accent, color: accentText, paddingTop: 'var(--chrome-top)' }}
            data-statusbar-tone={isMeituan ? 'dark' : 'light'}>
            <div className="flex h-12 items-center justify-between gap-3">
                <div className="min-w-0">
                    <div className="text-[20px] font-black tracking-tight">{brand}</div>
                    {!selectedStoreId && <div className="mt-0.5 truncate text-[10px] opacity-70">{isMeituan ? '附近的好味道，送到你手上' : '全新好物 · 工厂直发'}</div>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    {!isMeituan && !selectedStoreId && (
                        <button type="button" onClick={() => openApp(AppID.Secondhand)}
                            className="rounded-full bg-white/20 px-3 py-1.5 text-[11px] font-semibold">
                            卖闲置
                        </button>
                    )}
                    <select aria-label="下单身份" value={actor.id} onChange={event => setActorId(event.target.value)}
                        className="max-w-[110px] rounded-full border border-black/10 bg-white/85 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 outline-none">
                        {actors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                </div>
            </div>
            {!selectedStoreId && (
                <div className="flex items-center gap-2">
                    <div className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-full bg-white px-3 text-slate-500 shadow-sm">
                        <span className="text-sm">⌕</span>
                        <input aria-label={`${brand}搜索`} value={search} onChange={event => setSearch(event.target.value)}
                            placeholder={isMeituan ? '搜索店铺、菜品' : '搜索店铺、商品'}
                            className="min-w-0 flex-1 bg-transparent py-2 text-[13px] text-slate-700 outline-none placeholder:text-slate-400" />
                        {search && <button type="button" aria-label="清空搜索" onClick={() => setSearch('')} className="text-xs text-slate-400">✕</button>}
                    </div>
                    <button type="button" onClick={closeApp} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/10 text-sm font-bold">
                        ✕
                    </button>
                </div>
            )}
        </header>
    );

    const renderStoreCard = (store: MarketStore) => (
        <button key={store.id} type="button" onClick={() => openStore(store)}
            className="flex w-full items-center gap-3 rounded-2xl bg-white p-3.5 text-left shadow-sm active:opacity-80">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-2xl">
                {isMeituan ? '🍽️' : '🛍️'}
            </div>
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-bold text-slate-900">{store.name}</span>
                    {marketOwnerKey(store.owner) === 'player' && <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700">我的店</span>}
                </div>
                <div className="mt-1 truncate text-[11px] text-slate-400">{store.category} · {store.description}</div>
                <div className="mt-1 text-[11px] text-slate-500">
                    {store.products.length} 件商品 · {store.products[0] ? `起送 ${marketMoney(store.products[0].priceCents)}` : '尚未上架'}
                </div>
            </div>
            <span className="text-slate-300">›</span>
        </button>
    );

    const renderHome = (pickup = false) => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            {pickup && <div className="mt-3 rounded-2xl bg-[#fff8e8] px-3 py-2 text-[12px] font-semibold text-amber-800">到店自取 · 先选店铺和餐品</div>}
            {isMeituan && (
                <div className="mt-3 grid grid-cols-4 gap-2">
                    {[['🍔', '吃点什么'], ['🍜', '快餐便当'], ['🧋', '奶茶饮品'], ['🍢', '夜宵']].map(([emoji, label]) => (
                        <button key={label} type="button" onClick={() => setSearch(label === '夜宵' ? '夜宵' : label === '奶茶饮品' ? '饮品' : '')}
                            className="flex flex-col items-center gap-1 rounded-2xl bg-white py-3 text-[11px] font-medium text-slate-600 shadow-sm">
                            <span className="text-2xl">{emoji}</span>{label}
                        </button>
                    ))}
                </div>
            )}
            {!isMeituan && (
                <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => setTab('shop')} className="flex-1 rounded-2xl bg-white px-3 py-3 text-left shadow-sm">
                        <div className="text-[13px] font-bold text-slate-800">{myStore ? '管理我的网店' : '开一家网店'}</div>
                        <div className="mt-0.5 text-[10px] text-slate-400">{myStore ? `${myStore.products.length} 件商品在售` : '自己定价、自己发货'}</div>
                    </button>
                    <button type="button" onClick={() => openApp(AppID.Secondhand)} className="flex-1 rounded-2xl bg-white px-3 py-3 text-left shadow-sm">
                        <div className="text-[13px] font-bold text-slate-800">卖闲置</div>
                        <div className="mt-0.5 text-[10px] text-slate-400">去二手商店上架</div>
                    </button>
                </div>
            )}
            <div className="mt-3 flex items-center justify-between px-1">
                <h2 className="text-[14px] font-bold text-slate-800">{pickup ? '可自取商家' : isMeituan ? '附近商家' : '全新好物'}</h2>
                <span className="text-[11px] text-slate-400">{visibleStores.length} 家</span>
            </div>
            <div className="mt-2 space-y-2">
                {visibleStores.map(renderStoreCard)}
                {!loading && visibleStores.length === 0 && <div className="py-20 text-center text-sm text-slate-400">没有找到相关店铺</div>}
            </div>
        </div>
    );

    const renderStore = () => {
        if (!selectedStore) return null;
        return (
            <div className="flex min-h-0 flex-1 flex-col bg-[#f7f7f7]" data-market-store={selectedStore.id}>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-36 no-scrollbar">
                    {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
                    <div className="mt-3 rounded-2xl bg-white p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-3xl">{isMeituan ? '🍽️' : '🛍️'}</div>
                            <div className="min-w-0 flex-1">
                                <h2 className="truncate text-[18px] font-black text-slate-900">{selectedStore.name}</h2>
                                <p className="mt-1 text-[11px] text-slate-400">{selectedStore.category} · 商家 {ownerName(selectedStore.owner)}</p>
                            </div>
                            <button type="button" onClick={() => { setSelectedStoreId(null); setCart({}); }} className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] text-slate-600">返回</button>
                        </div>
                        <p className="mt-3 text-[12px] leading-5 text-slate-500">{selectedStore.description}</p>
                    </div>
                    <div className="mt-3 space-y-2">
                        {selectedStore.products.map(product => {
                            const qty = cart[product.id] || 0;
                            return (
                                <div key={product.id} className="flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm">
                                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-2xl">{product.emoji}</div>
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-[14px] font-bold text-slate-900">{product.name}</div>
                                        <div className="mt-0.5 truncate text-[11px] text-slate-400">{product.description}</div>
                                        <div className="mt-1 text-[13px] font-black text-orange-600">{marketMoney(product.priceCents)} <span className="text-[10px] font-normal text-slate-400">库存 {product.stock}</span></div>
                                    </div>
                                    {qty === 0 ? (
                                        <button type="button" disabled={product.stock < 1} onClick={() => setQuantity(product.id, 1)}
                                            className="rounded-full bg-orange-500 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">＋</button>
                                    ) : (
                                        <div className="flex items-center gap-2">
                                            <button type="button" aria-label={`减少${product.name}`} onClick={() => setQuantity(product.id, qty - 1)} className="h-7 w-7 rounded-full bg-slate-100 text-sm">−</button>
                                            <span className="w-4 text-center text-sm font-bold">{qty}</span>
                                            <button type="button" aria-label={`增加${product.name}`} disabled={qty >= product.stock} onClick={() => setQuantity(product.id, qty + 1)} className="h-7 w-7 rounded-full bg-orange-500 text-sm font-bold text-white disabled:opacity-40">＋</button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {selectedStore.products.length === 0 && <div className="rounded-2xl bg-white py-16 text-center text-sm text-slate-400">店里还没有上架商品</div>}
                    </div>
                </div>
                <div className="absolute inset-x-0 bottom-0 border-t border-black/5 bg-white px-3 pb-4 pt-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]" style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}>
                    <div className="mb-2 flex items-center justify-between text-[12px]">
                        <span className="text-slate-500">下单身份：<b className="text-slate-800">{actor.name}</b></span>
                        <span className="font-black text-slate-900">{marketMoney(totalCents)}</span>
                    </div>
                    {isMeituan && cartCount > 0 && (
                        <div className="mb-2 flex items-center gap-2 text-[11px]">
                            <span className="text-slate-500">配送时间</span>
                            <button type="button" onClick={() => setMode('real')} className={`rounded-full px-3 py-1.5 ${mode === 'real' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>真实时间</button>
                            <button type="button" onClick={() => setMode('fast')} className={`rounded-full px-3 py-1.5 ${mode === 'fast' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>加速体验</button>
                            {cartCount > 0 && <span className="ml-auto text-slate-400">{mode === 'fast' ? '约 35 秒' : '约 35 分钟'}</span>}
                        </div>
                    )}
                    {cartCount > 0 && (
                        <div className="mb-2"><EconomyPaymentPicker actorId={actor.id} payment={payment} onChange={setPayment} names={names} /></div>
                    )}
                    <button type="button" disabled={busy || cartCount === 0} onClick={() => void checkout()}
                        className="w-full rounded-xl py-3 text-sm font-black text-white disabled:opacity-40" style={{ background: accent === '#ffd100' ? '#111827' : accent }}>
                        {busy ? '处理中…' : cartCount === 0 ? '选择商品' : `提交订单 · ${marketMoney(totalCents)}`}
                    </button>
                </div>
            </div>
        );
    };

    const renderOrder = (order: MarketOrder) => (
        <article key={order.id} className="rounded-2xl bg-white p-3.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <div className="truncate text-[14px] font-bold text-slate-900">{order.storeName}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{new Date(order.createdAt).toLocaleTimeString()}</div>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{orderStatusText(order)}</span>
            </div>
            <div className="mt-2 space-y-1">
                {order.items.map(item => <div key={item.productId} className="flex justify-between text-[12px] text-slate-500"><span className="truncate">{item.name} × {item.qty}</span><span>{marketMoney(item.priceCents * item.qty)}</span></div>)}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-black/5 pt-2 text-[12px]">
                <span className="text-slate-400">买家：{ownerName(order.buyer)} {order.deliveryFeeCents > 0 ? `· 配送费 ${marketMoney(order.deliveryFeeCents)}` : ''}</span>
                <b className="text-slate-900">{marketMoney(order.totalCents)}</b>
            </div>
            {order.kind === 'meituan' && (order.status === 'preparing' || order.status === 'delivering') && (
                <div className="mt-2 rounded-xl bg-yellow-50 px-3 py-2 text-[11px] text-yellow-800">
                    {order.status === 'delivering' ? '配送中' : '商家备餐中'} · 预计 {etaText(order)} 后送达
                </div>
            )}
            {order.kind === 'taobao' && order.status === 'shipped' && (
                <div className="mt-2 rounded-xl bg-orange-50 px-3 py-2 text-[11px] text-orange-700">
                    快递运输中 · {order.tracking || '已交给快递'} · 预计 {order.deliverAt ? Math.max(0, Math.ceil((order.deliverAt - Date.now()) / 1000)) : '—'} 秒后签收
                </div>
            )}
            {order.kind === 'taobao' && marketOwnerKey(order.seller) === 'player' && order.status === 'paid' && (
                <button type="button" disabled={busy} onClick={() => void shipOrder(order.id)} className="mt-2 w-full rounded-xl bg-orange-500 py-2.5 text-[12px] font-bold text-white disabled:opacity-40">
                    商家发货
                </button>
            )}
            {order.kind === 'taobao' && marketOwnerKey(order.buyer) === actorKey && order.status === 'delivered' && !order.settledAt && (
                <button type="button" disabled={busy} onClick={() => void confirmReceipt(order.id)} className="mt-2 w-full rounded-xl bg-slate-900 py-2.5 text-[12px] font-bold text-white disabled:opacity-40">
                    确认收货
                </button>
            )}
        </article>
    );

    const renderOrders = () => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            <div className="mt-3 flex items-center justify-between px-1">
                <h2 className="text-[14px] font-bold text-slate-800">{actor.name} 的订单</h2>
                <span className="text-[11px] text-slate-400">{myOrders.length} 单</span>
            </div>
            <div className="mt-2 space-y-2">
                {myOrders.map(renderOrder)}
                {!loading && myOrders.length === 0 && <div className="rounded-2xl bg-white py-16 text-center text-sm text-slate-400">还没有订单，去首页逛逛</div>}
            </div>
            {sellerOrders.length > 0 && (
                <>
                    <div className="mt-5 flex items-center justify-between px-1">
                        <h2 className="text-[14px] font-bold text-slate-800">店铺收到的订单</h2>
                        <span className="text-[11px] text-slate-400">{sellerOrders.length} 单</span>
                    </div>
                    <div className="mt-2 space-y-2">{sellerOrders.map(renderOrder)}</div>
                </>
            )}
        </div>
    );

    const renderShop = () => (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 no-scrollbar">
            {message && <div role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{message}</div>}
            {!myStore ? (
                <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="text-[16px] font-black text-slate-900">{isMeituan ? '开一家自己的外卖店' : '开一家自己的网店'}</h2>
                    <p className="mt-1 text-[12px] leading-5 text-slate-400">
                        {isMeituan ? '上架菜品、接单、配送，角色会成为你的顾客。' : '上架商品、接单、发货；也可以去二手商店卖闲置。'}
                    </p>
                    <div className="mt-4 space-y-3">
                        <label className="block text-[12px] font-medium text-slate-600">店铺名称
                            <input aria-label="店铺名称" value={storeName} onChange={event => setStoreName(event.target.value)} maxLength={30}
                                className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none" placeholder={isMeituan ? '例如：小林的家常菜' : '例如：小林的杂货铺'} />
                        </label>
                        <label className="block text-[12px] font-medium text-slate-600">行业
                            <input aria-label="行业" value={storeCategory} onChange={event => setStoreCategory(event.target.value)} maxLength={20}
                                className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none" placeholder={isMeituan ? '快餐 / 饮品 / 夜宵' : '数码 / 家居 / 零食'} />
                        </label>
                        <label className="block text-[12px] font-medium text-slate-600">店铺介绍
                            <textarea aria-label="店铺介绍" value={storeDescription} onChange={event => setStoreDescription(event.target.value)} maxLength={160}
                                className="mt-1 min-h-20 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none" placeholder="写给顾客的一句话" />
                        </label>
                        <button type="button" disabled={busy} onClick={() => void createStore()}
                            className="w-full rounded-xl py-3 text-sm font-bold text-white disabled:opacity-40" style={{ background: accent === '#ffd100' ? '#111827' : accent }}>
                            {busy ? '开店中…' : '开店'}
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <div className="text-[11px] text-orange-600">我的店铺</div>
                                <h2 className="mt-0.5 truncate text-[18px] font-black text-slate-900">{myStore.name}</h2>
                                <p className="mt-1 text-[11px] text-slate-400">{myStore.category} · {myStore.description}</p>
                            </div>
                            <button type="button" disabled={busy || characters.length === 0} onClick={() => void letCharacterOrder()}
                                className="shrink-0 rounded-full bg-slate-900 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-40">
                                让角色来下一单
                            </button>
                        </div>
                        <button type="button" onClick={() => setProductOpen(open => !open)}
                            className="mt-3 w-full rounded-xl border border-dashed border-slate-300 py-2.5 text-[12px] font-bold text-slate-600">
                            {productOpen ? '收起上架表单' : '+ 上架商品'}
                        </button>
                        {productOpen && (
                            <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3">
                                <input aria-label="商品名称" value={productName} onChange={event => setProductName(event.target.value)} placeholder="商品名称" maxLength={40}
                                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none" />
                                <textarea aria-label="商品描述" value={productDescription} onChange={event => setProductDescription(event.target.value)} placeholder="一句描述" maxLength={160}
                                    className="min-h-16 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none" />
                                <div className="grid grid-cols-3 gap-2">
                                    <input aria-label="商品价格" type="number" min="0.01" step="0.01" value={productPrice} onChange={event => setProductPrice(event.target.value)} placeholder="价格(元)"
                                        className="min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm outline-none" />
                                    <input aria-label="商品库存" type="number" min="1" step="1" value={productStock} onChange={event => setProductStock(event.target.value)} placeholder="库存"
                                        className="min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm outline-none" />
                                    <input aria-label="商品图标" value={productEmoji} onChange={event => setProductEmoji(event.target.value)} placeholder="🍱"
                                        className="min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm outline-none" />
                                </div>
                                <input aria-label="商品分类" value={productCategory} onChange={event => setProductCategory(event.target.value)} placeholder="分类"
                                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none" />
                                <button type="button" disabled={busy} onClick={() => void addProduct()} className="w-full rounded-xl bg-orange-500 py-2.5 text-[12px] font-bold text-white disabled:opacity-40">
                                    {busy ? '保存中…' : '上架'}
                                </button>
                            </div>
                        )}
                    </div>
                    <div className="mt-3">
                        <div className="flex items-center justify-between px-1"><h3 className="text-[14px] font-bold text-slate-800">在售商品</h3><span className="text-[11px] text-slate-400">{myStore.products.length} 件</span></div>
                        <div className="mt-2 space-y-2">
                            {myStore.products.map(product => (
                                <div key={product.id} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm">
                                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-xl">{product.emoji}</div>
                                    <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-bold text-slate-800">{product.name}</div><div className="mt-0.5 text-[11px] text-orange-600">{marketMoney(product.priceCents)} · 库存 {product.stock}</div></div>
                                    <button type="button" disabled={busy} onClick={() => void removeProduct(product.id)} className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] text-slate-500">下架</button>
                                </div>
                            ))}
                            {myStore.products.length === 0 && <div className="rounded-2xl bg-white py-12 text-center text-sm text-slate-400">还没有商品，先上架一件</div>}
                        </div>
                    </div>
                    <div className="mt-5">
                        <div className="flex items-center justify-between px-1"><h3 className="text-[14px] font-bold text-slate-800">店铺订单</h3><span className="text-[11px] text-slate-400">{sellerOrders.length} 单</span></div>
                        <div className="mt-2 space-y-2">
                            {sellerOrders.map(renderOrder)}
                            {sellerOrders.length === 0 && <div className="rounded-2xl bg-white py-10 text-center text-sm text-slate-400">还没有角色来下单</div>}
                        </div>
                    </div>
                </>
            )}
        </div>
    );

    const content = selectedStoreId ? renderStore() : tab === 'home' ? renderHome() : tab === 'pickup' ? renderHome(true) : tab === 'orders' ? renderOrders() : renderShop();

    return (
        <main className="absolute inset-0 flex flex-col overflow-hidden bg-[#f7f7f7] text-slate-900" data-local-market={kind}>
            {renderHeader()}
            {content}
            {!selectedStoreId && (
                <nav aria-label={`${brand}底部导航`} className={`grid shrink-0 border-t border-black/5 bg-white ${isMeituan ? 'grid-cols-4' : 'grid-cols-3'}`} style={{ paddingBottom: 'var(--safe-bottom)' }}>
                    {(isMeituan ? [
                        { id: 'home' as const, label: '首页', icon: '🍔' },
                        { id: 'pickup' as const, label: '自取', icon: '🏃' },
                        { id: 'orders' as const, label: '订单', icon: '🧾' },
                        { id: 'profile' as const, label: '我的', icon: '👤' },
                    ] : [
                        { id: 'home' as const, label: '首页', icon: '🏠' },
                        { id: 'orders' as const, label: '订单', icon: '🧾' },
                        { id: 'shop' as const, label: '我的店铺', icon: '🏪' },
                    ]).map(item => (
                        <button key={item.id} type="button" aria-label={item.label} aria-current={item.id === tab ? 'page' : undefined}
                            onClick={() => {
                                if (item.id === 'profile') { onProfile?.(); return; }
                                setTab(item.id); setSelectedStoreId(null);
                            }}
                            className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold ${item.id === tab ? 'text-slate-900' : 'text-slate-400'}`}>
                            <span className="text-[17px]">{item.icon}</span>{item.label}
                        </button>
                    ))}
                </nav>
            )}
        </main>
    );
}
