import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, ChatCircleDots, House, Plus, ShoppingCart, UserCircle, X } from '@phosphor-icons/react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import BackButton from '../components/os/BackButton';
import { useOS } from '../context/OSContext';
import { approveSecondhandProxy, archiveSecondhand, buySecondhand, confirmSecondhandReceipt, listSecondhandListings, packSecondhand, requestSecondhandProxy,
    publishSecondhand, seedMuseSecondhandListings, shipSecondhand, SECONDHAND_CHANGED, type ListingWithOrder } from '../utils/xiaoshoujiMarketplace';
import { shareSecondhandCard } from '../utils/xiaoshoujiSecondhandShare';
import { readSecondhandCart, saveSecondhandCart } from '../utils/xiaoshoujiSecondhandCart';
import { DB } from '../utils/db';
import type { EconomyChannel, EconomyOwner } from '../utils/xiaoshoujiEconomy';
import { AppID } from '../types';
import { trackEvent } from '../utils/analytics';
import { SECONDHAND_CATEGORY_OPTIONS, inferSecondhandCategory, isSecondhandCategory, type SecondhandCategory } from '../utils/xiaoshoujiSecondhandCategories';
import { aiJsonText, generateAiText, parseAiJsonArray } from '../utils/aiTextGeneration';
import { SECONDHAND_CATEGORY_ART } from '../components/secondhand/categoryArt';
import secondhandArt from '../assets/art/secondhand.webp';

const channels: { id: EconomyChannel; label: string }[] = [
    { id: 'wechat', label: '微信' }, { id: 'alipay', label: '支付宝' }, { id: 'bank', label: '银行卡' },
];
const owner = (id: string): EconomyOwner => id === 'player' ? { kind: 'player' } : { kind: 'character', characterId: id };
const ownerId = (value: EconomyOwner) => value.kind === 'player' ? 'player' : value.characterId;
const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;

export default function SecondhandApp() {
    const { closeApp, characters, groups, userProfile, setActiveCharacterId, openApp, apiConfig } = useOS();
    const [actorId, setActorId] = useState('player');
    const [rows, setRows] = useState<ListingWithOrder[]>([]);
    const [query, setQuery] = useState('');
    const [filterCategory, setFilterCategory] = useState<'all' | SecondhandCategory>('all');
    const [sellOpen, setSellOpen] = useState(false);
    const [tab, setTab] = useState<'home' | 'local' | 'messages' | 'mine' | 'cart'>('home');
    const [cartIds, setCartIds] = useState<string[]>([]);
    const [chatPreviews, setChatPreviews] = useState<{ id: string; name: string; preview: string }[]>([]);
    const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
    const [aiIdea, setAiIdea] = useState('');
    const [aiBusy, setAiBusy] = useState(false);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [price, setPrice] = useState('');
    const [category, setCategory] = useState<SecondhandCategory>('other');
    const [channel, setChannel] = useState<EconomyChannel>('wechat');
    const [tracking, setTracking] = useState('');
    const [shareTarget, setShareTarget] = useState('');
    const [proxyPayerId, setProxyPayerId] = useState('');
    const [proxyChannel, setProxyChannel] = useState<EconomyChannel>('alipay');
    const [selfChannel, setSelfChannel] = useState<EconomyChannel>('wechat');
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const names = useMemo(() => new Map([['player', userProfile.name || '我'], ...characters.map(c => [c.id, c.name] as const)]), [characters, userProfile.name]);
    const refresh = useCallback(async () => setRows(await listSecondhandListings()), []);
    const characterSignature = characters.map(character => character.id).join('\u001f');
    useEffect(() => { void readSecondhandCart().then(setCartIds).catch(() => setError('购物车读取失败')); }, []);
    useEffect(() => {
        if (tab !== 'messages') return;
        let active = true;
        void Promise.all(characters.map(async character => {
            const messages = await DB.getMessagesByCharId(character.id, true);
            const cardMessages = messages.filter(message => message.metadata?.source === 'xiaoshouji-secondhand');
            const latest = cardMessages.at(-1);
            return latest ? { id: character.id, name: character.name, preview: latest.content } : null;
        })).then(items => { if (active) setChatPreviews(items.filter((item): item is NonNullable<typeof item> => item !== null)); })
            .catch(() => { if (active) setError('会话读取失败'); });
        return () => { active = false; };
    }, [tab, characters]);
    useEffect(() => {
        let active = true;
        void (async () => {
            try {
                const characterIds = characterSignature ? characterSignature.split('\u001f') : [];
                const seeded = characterIds.length ? await seedMuseSecondhandListings(characterIds) : 0;
                const next = await listSecondhandListings();
                if (!active) return;
                setRows(next);
                if (seeded > 0) {
                    setNotice(`Muse 已上架 ${seeded} 件精选闲置`);
                    trackEvent('二手 Muse 预置上架', { 数量: seeded });
                }
            } catch {
                if (active) setError('商品读取失败');
            }
        })();
        return () => { active = false; };
    }, [characterSignature]);

    useEffect(() => {
        const onChange = () => { void refresh().catch(() => setError('商品读取失败')); };
        window.addEventListener(SECONDHAND_CHANGED, onChange);
        return () => window.removeEventListener(SECONDHAND_CHANGED, onChange);
    }, [refresh]);

    const updateCart = async (id: string) => {
        try {
            const next = await saveSecondhandCart(cartIds.includes(id) ? cartIds.filter(item => item !== id) : [...cartIds, id]);
            setCartIds(next);
            setNotice(next.includes(id) ? '已加入购物车' : '已移出购物车');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '购物车保存失败'); }
    };
    const openConversation = (characterId: string) => { setActiveCharacterId(characterId); openApp(AppID.Chat); };
    const myRows = rows.filter(({ listing, order, proxyRequests }) => ownerId(listing.seller) === actorId ||
        (order && ownerId(order.buyer) === actorId) || proxyRequests.some(request => ownerId(request.buyer) === actorId || ownerId(request.payer) === actorId));
    const cartRows = rows.filter(({ listing }) => cartIds.includes(listing.id) && !listing.archived);
    const shareTargets = useMemo(() => [
        ...characters.map(character => ({ id: `char:${character.id}`, label: `私聊 · ${character.name}` })),
        ...groups.map(group => ({ id: `group:${group.id}`, label: `群聊 · ${group.name}` })),
    ], [characters, groups]);
    const listingCategoryOf = (listing: ListingWithOrder['listing']) => isSecondhandCategory(listing.category) ? listing.category : inferSecondhandCategory(listing.title, listing.description);
    const listingStatusOf = (listing: ListingWithOrder['listing'], order: ListingWithOrder['order']) => listing.archived ? '已下架' : order?.status === 'settled' ? '已完成' : listing.shipment ? '已发货' : order ? (listing.packedAt ? '已打包，待发货' : '已付款，待打包') : '在售';
    const visibleRows = useMemo(() => rows.filter(({ listing }) => {
        if (filterCategory !== 'all' && listingCategoryOf(listing) !== filterCategory) return false;
        const needle = query.trim().toLowerCase();
        return !needle || `${listing.title} ${listing.description}`.toLowerCase().includes(needle);
    }), [rows, filterCategory, query]);
    const selectedRow = selectedListingId ? rows.find(row => row.listing.id === selectedListingId) : undefined;

    async function run(action: () => Promise<unknown>, label: '上架' | '购买' | '打包' | '发货' | '收货' | '下架' | '申请代付' | '确认代付') {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError(''); setNotice('');
        try {
            await action();
            await refresh();
            setNotice(`${label}已保存`);
            trackEvent('二手交易操作结果', { 操作: label, 结果: '成功' });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : `${label}失败`);
            trackEvent('二手交易操作结果', { 操作: label, 结果: '失败' });
        } finally { busyRef.current = false; setBusy(false); }
    }

    async function share(listing: ListingWithOrder['listing']) {
        if (listing.seller.kind !== 'player') { setError('当前只支持分享我在卖的商品'); return; }
        const targetId = shareTargets.some(item => item.id === shareTarget) ? shareTarget : shareTargets[0]?.id;
        if (!targetId) { setError('请先添加角色或群聊再分享商品卡'); return; }
        const [kind, id] = targetId.split(':');
        try {
            setError(''); setNotice('');
            await shareSecondhandCard({
                listingId: listing.id,
                target: kind === 'group' ? { kind: 'group', groupId: id } : { kind: 'character', characterId: id },
                sellerName: userProfile.name || '我',
            });
            if (kind === 'group') openApp(AppID.GroupChat);
            else { setActiveCharacterId(id); openApp(AppID.Chat); }
            setNotice('商品卡已分享');
            trackEvent('二手商品分享', { 目标: kind === 'group' ? '群聊' : '私聊' });
        } catch (cause) { setError(cause instanceof Error ? cause.message : '商品分享失败'); }
    }

    async function generateBatchProducts() {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setAiBusy(true); setError(''); setNotice('');
        try {
            const categoryHint = SECONDHAND_CATEGORY_OPTIONS.map(option => `${option.id}（${option.label}）`).join('、');
            const raw = await generateAiText(apiConfig,
                '你是二手交易平台的卖家助手，只写真实可上架的生活闲置，不写虚拟物品或违法商品。只输出一个 JSON 数组，不要说明文字。',
                `卖家：${names.get(actorId) || '我'}\n上架想法：${aiIdea.trim() || '请生成 4 件常见的生活闲置，各不相同'}\n可用的 category 只能是：${categoryHint}\n请生成 4 件商品。每件输出 {"title":"不超过80字","description":"1到2句成色和转手原因，不超过1000字","priceYuan":"5到500之间的数字","category":"上面的分类id"}。不要重复，不要 Markdown，不写解释。`,
                { maxTokens: 1600 });
            const generated = parseAiJsonArray(raw);
            if (!generated.length) throw new Error('AI 没有返回商品列表，请重试。');
            const items = generated.slice(0, 5).map((entry: any) => {
                const nextTitle = aiJsonText(entry?.title, 80);
                const nextDescription = aiJsonText(entry?.description, 1000);
                const rawPrice = typeof entry?.priceYuan === 'number' ? entry.priceYuan : typeof entry?.price === 'number' ? entry.price : String(entry?.priceYuan ?? entry?.price ?? '');
                return {
                    title: nextTitle,
                    description: nextDescription,
                    price: String(rawPrice).trim(),
                    category: isSecondhandCategory(entry?.category) ? entry.category : inferSecondhandCategory(nextTitle, nextDescription),
                };
            });
            if (items.some(item => !item.title || !item.description || !(Number(item.price) > 0))) throw new Error('AI 返回的商品信息不完整，请重试。');
            for (const item of items) {
                await publishSecondhand({ title: item.title, description: item.description, amountYuan: item.price, seller: owner(actorId), payoutChannel: channel, category: item.category });
            }
            await refresh();
            setNotice(`AI 已批量上架 ${items.length} 件商品`);
            setAiIdea('');
            trackEvent('二手 AI 批量上架', { 数量: items.length });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'AI 批量生成失败，请检查对话模型设置后重试。');
        } finally { busyRef.current = false; setBusy(false); setAiBusy(false); }
    }

    const renderOrderActions = ({ listing, order, proxyRequests }: ListingWithOrder) => {
        const seller = ownerId(listing.seller) === actorId;
        const buyer = order && ownerId(order.buyer) === actorId;
        const myRequest = proxyRequests.find(request => ownerId(request.buyer) === actorId);
        const pendingForMe = proxyRequests.filter(request => ownerId(request.payer) === actorId && request.status === 'pending');
        const availablePayers = [...names].filter(([id]) => id !== 'player' && id !== actorId && id !== ownerId(listing.seller));
        const selectedPayer = availablePayers.some(([id]) => id === proxyPayerId) ? proxyPayerId : availablePayers[0]?.[0];
        const sellerCharacterId = listing.seller.kind === 'character' ? listing.seller.characterId : null;
        return <div className="space-y-3">
            {listing.packedAt && !listing.shipment && <p className="text-xs text-slate-600">卖家已打包，等待发货</p>}
            {listing.shipment && <p className="text-xs text-slate-600">物流：{listing.shipment.tracking}</p>}
            {order && <div className="rounded-xl bg-[#fff8e2] p-3 text-xs leading-6 text-slate-700"><p>买家：{names.get(ownerId(order.buyer)) ?? '买家'} · 卖家：{names.get(ownerId(listing.seller)) ?? '卖家'}</p><p>订单：{listingStatusOf(listing, order)} · {money(listing.priceCents)}</p></div>}
            {sellerCharacterId && actorId !== sellerCharacterId && <button type="button" className="min-h-11 w-full rounded-xl border border-amber-300 bg-white text-sm font-semibold" onClick={() => openConversation(sellerCharacterId)}>联系卖家沟通</button>}
            <button type="button" className="min-h-11 w-full rounded-xl bg-slate-100 text-sm font-semibold text-slate-700" onClick={() => void updateCart(listing.id)}>{cartIds.includes(listing.id) ? '移出购物车' : '加入购物车'}</button>
            {!order && !listing.archived && !seller && actorId === 'player' && <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3">
                <p className="text-sm font-semibold text-slate-800">自己付款</p>
                <label className="block text-sm">付款账户<select aria-label="玩家付款账户" className="mt-1 min-h-11 w-full rounded-lg border bg-white px-3" value={selfChannel} onChange={e => setSelfChannel(e.target.value as EconomyChannel)}>{channels.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                <button type="button" disabled={busy} className="min-h-11 w-full rounded-lg bg-amber-600 px-4 text-sm font-semibold text-white disabled:opacity-50" onClick={() => void run(() => buySecondhand(listing.id, owner('player'), selfChannel), '购买')}>我自己付款 · {money(listing.priceCents)}</button>
                <p className="text-[11px] text-slate-500">从你的钱包直接支付；也可以继续让角色代付。</p>
            </div>}
            {!order && !listing.archived && !seller && <div className="space-y-2">
                {myRequest ? <div className="rounded-xl bg-amber-50 p-3 text-sm">
                    <p>代付人：{names.get(ownerId(myRequest.payer)) ?? '角色'} · {myRequest.status === 'pending' ? '等待确认' : myRequest.status === 'approved' ? '已同意，待付款' : '已使用'}</p>
                    {myRequest.status === 'approved' && <button type="button" disabled={busy} className="mt-2 min-h-11 rounded-lg bg-amber-600 px-4 text-white disabled:opacity-50" onClick={() => void run(() => buySecondhand(listing.id, owner(actorId), { kind: 'order-proxy', payer: myRequest.payer }), '购买')}>由{names.get(ownerId(myRequest.payer)) ?? '角色'}代付下单</button>}
                </div> : availablePayers.length > 0 && <div className="space-y-2 rounded-xl border border-amber-200 p-3">
                    <label className="block text-sm">代付人<select aria-label="选择代付人" className="mt-1 min-h-11 w-full rounded-lg border px-3" value={selectedPayer} onChange={e => setProxyPayerId(e.target.value)}>{availablePayers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
                    <label className="block text-sm">代付账户<select aria-label="代付账户" className="mt-1 min-h-11 w-full rounded-lg border px-3" value={proxyChannel} onChange={e => setProxyChannel(e.target.value as EconomyChannel)}>{channels.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                    <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-amber-100 px-4 text-sm font-semibold disabled:opacity-50" onClick={() => void run(() => requestSecondhandProxy(listing.id, owner(actorId), owner(selectedPayer), proxyChannel), '申请代付')}>申请此订单代付</button>
                </div>}
            </div>}
            {!order && !listing.archived && pendingForMe.map(request => <div key={`${request.orderId}:${ownerId(request.buyer)}`} className="rounded-xl bg-sky-50 p-3 text-sm"><p>{names.get(ownerId(request.buyer)) ?? '角色'}申请你代付 {money(request.amountCents)}（{channels.find(item => item.id === request.channel)?.label}）</p><button type="button" disabled={busy} className="mt-2 min-h-11 rounded-lg bg-sky-600 px-4 text-white disabled:opacity-50" onClick={() => void run(() => approveSecondhandProxy(listing.id, request.buyer, owner(actorId)), '确认代付')}>同意这笔订单代付</button></div>)}
            {!order && !listing.archived && seller && <button type="button" disabled={busy} className="min-h-11 w-full rounded-lg bg-slate-100 px-4 disabled:opacity-50" onClick={() => void run(() => archiveSecondhand(listing.id, owner(actorId)), '下架')}>下架</button>}
            {order?.status === 'held' && seller && !listing.packedAt && <button type="button" disabled={busy} className="min-h-11 w-full rounded-lg bg-amber-100 px-4 text-sm font-semibold disabled:opacity-50" onClick={() => void run(() => packSecondhand(listing.id, owner(actorId)), '打包')}>打包</button>}
            {order?.status === 'held' && seller && listing.packedAt && !listing.shipment && <div className="flex gap-2"><input aria-label="物流单号或配送说明" className="min-h-11 min-w-0 flex-1 rounded-lg border px-3" placeholder="物流单号或配送说明" value={tracking} onChange={e => setTracking(e.target.value)} /><button type="button" disabled={busy} className="min-h-11 shrink-0 rounded-lg bg-amber-600 px-4 text-white disabled:opacity-50" onClick={() => void run(async () => { await shipSecondhand(listing.id, owner(actorId), tracking); setTracking(''); }, '发货')}>发货</button></div>}
            {order?.status === 'held' && buyer && listing.shipment && <button type="button" disabled={busy} className="min-h-11 w-full rounded-lg bg-amber-600 px-4 text-white disabled:opacity-50" onClick={() => void run(() => confirmSecondhandReceipt(listing.id, owner(actorId)), '收货')}>确认收货</button>}
            {seller && listing.seller.kind === 'player' && !listing.archived && <div className="flex gap-2"><select aria-label="分享商品卡" className="min-h-11 min-w-0 flex-1 rounded-lg border px-2" value={shareTargets.some(item => item.id === shareTarget) ? shareTarget : shareTargets[0]?.id || ''} onChange={e => setShareTarget(e.target.value)}>{shareTargets.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select><button type="button" disabled={busy} className="min-h-11 shrink-0 rounded-lg bg-slate-100 px-3 text-sm" onClick={() => void share(listing)}>分享商品卡</button></div>}
        </div>;
    };

    const closeSelected = () => setSelectedListingId(null);

    return <main className="relative flex h-full min-h-0 flex-col bg-[#f5f5f5] text-slate-900" style={{ paddingBottom: 'var(--safe-bottom)' }}>
        <header className={`shrink-0 px-4 pb-3 ${tab === 'home' || tab === 'local' ? 'bg-[#ffdf39]' : 'bg-white'}`} style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="flex items-center gap-2 pt-2">
                <BackButton onClick={() => selectedRow ? closeSelected() : tab === 'home' ? closeApp() : setTab('home')} className="min-h-10 min-w-10 text-slate-900" />
                {tab === 'home' || tab === 'local' ? <div className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-full bg-white px-3 shadow-sm"><MagnifyingGlass size={16} className="shrink-0 text-slate-500" /><input aria-label="搜索闲置" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜一搜闲置好物" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></div> : <h1 className="min-w-0 flex-1 text-lg font-black">{tab === 'messages' ? '消息' : tab === 'cart' ? '购物车' : '我的闲鱼'}</h1>}
                {(tab === 'home' || tab === 'local') && <button type="button" onClick={() => setTab('cart')} aria-label="打开购物车" className="relative flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/70"><ShoppingCart size={22} />{cartRows.length > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-[#ff663f] px-1.5 text-[10px] text-white">{cartRows.length}</span>}</button>}
            </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
            {(tab === 'home' || tab === 'local') && <>
            <div className="bg-[#ffdf39] px-4 pb-3"><div className="flex items-center justify-between"><strong className="text-lg tracking-tight">{tab === 'local' ? '石家庄 · 同城闲置' : '猜你喜欢'}</strong><button type="button" onClick={() => setTab(tab === 'local' ? 'home' : 'local')} className="rounded-full bg-white/65 px-2.5 py-1 text-[11px]">{tab === 'local' ? '回推荐' : '同城闲置 ›'}</button></div></div>
            <div className="grid grid-cols-4 gap-3 bg-white px-4 py-3 text-center">{SECONDHAND_CATEGORY_OPTIONS.map(option => <button type="button" key={option.id} onClick={() => setFilterCategory(option.id)} className="flex min-w-0 flex-col items-center gap-1 text-xs"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff7e2]"><img src={SECONDHAND_CATEGORY_ART[option.id]} alt="" className="h-9 w-9 object-contain" /></span><span className="truncate">{option.label}</span></button>)}</div>
            <div className="flex gap-2 overflow-x-auto px-4 pb-2 pt-3 no-scrollbar">
                <button type="button" onClick={() => setFilterCategory('all')} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${filterCategory === 'all' ? 'bg-amber-400 text-slate-950' : 'bg-white text-slate-500'}`}>全部</button>
                {SECONDHAND_CATEGORY_OPTIONS.map(option => <button key={option.id} type="button" onClick={() => setFilterCategory(option.id)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${filterCategory === option.id ? 'bg-amber-400 text-slate-950' : 'bg-white text-slate-500'}`}>{option.label}</button>)}
            </div>
            {sellOpen && <section className="mx-4 mt-3 space-y-3 rounded-2xl bg-white p-4 shadow-sm" aria-label="上架商品">
                <div className="flex items-center justify-between gap-2"><h2 className="font-bold">卖闲置</h2><span className="text-[11px] text-slate-400">AI 或手动上架</span></div>
                <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
                    <label htmlFor="secondhand-ai-idea" className="block text-xs font-semibold text-amber-900">AI 批量生成商品</label>
                    <input id="secondhand-ai-idea" aria-label="AI 商品想法" className="min-h-10 w-full rounded-xl border border-amber-200 bg-white px-3 text-sm" maxLength={200} placeholder="想卖什么？例如：搬家闲置、数码小物" value={aiIdea} onChange={e => setAiIdea(e.target.value)} disabled={busy || aiBusy} />
                    <button type="button" disabled={busy || aiBusy} className="min-h-10 w-full rounded-xl bg-amber-500 px-3 text-sm font-bold text-white disabled:opacity-50" onClick={() => void generateBatchProducts()}>{aiBusy ? 'AI 正在生成并上架…' : 'AI 批量上架 4 件'}</button>
                    <p className="text-[10px] leading-relaxed text-amber-800">会用当前对话模型一次生成多件二手商品并直接上架；生成结果同样使用虚拟钱包和多身份交易规则。</p>
                </div>
                <div>
                    <div className="text-sm">商品分类</div>
                    <div className="mt-2 grid grid-cols-4 gap-2">
                        {SECONDHAND_CATEGORY_OPTIONS.map(option => {
                            const selected = category === option.id;
                            return <button key={option.id} type="button" disabled={busy || aiBusy} aria-pressed={selected} onClick={() => setCategory(option.id)} className={`flex min-h-[4rem] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 ${selected ? 'border-amber-500 bg-amber-100 text-amber-900' : 'border-amber-100 bg-amber-50/60 text-slate-600'}`}>
                                <img src={SECONDHAND_CATEGORY_ART[option.id]} alt="" className="h-9 w-9 object-contain" aria-hidden="true" />
                                <span className="text-[11px] leading-none">{option.label}</span>
                            </button>;
                        })}
                    </div>
                </div>
                <input aria-label="商品名称" disabled={busy || aiBusy} className="min-h-11 w-full rounded-lg border px-3" maxLength={80} placeholder="商品名称" value={title} onChange={e => setTitle(e.target.value)} />
                <textarea aria-label="商品描述" disabled={busy || aiBusy} className="w-full rounded-lg border p-3" maxLength={1000} rows={2} placeholder="描述和成色" value={description} onChange={e => setDescription(e.target.value)} />
                <input aria-label="售价（元）" disabled={busy || aiBusy} className="min-h-11 w-full rounded-lg border px-3" inputMode="decimal" placeholder="售价（元）" value={price} onChange={e => setPrice(e.target.value)} />
                <label className="block text-sm">卖家收款账户<select disabled={busy || aiBusy} className="mt-1 min-h-11 w-full rounded-lg border px-3" value={channel} onChange={e => setChannel(e.target.value as EconomyChannel)}>{channels.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
                <button type="button" disabled={busy || aiBusy} className="min-h-11 w-full rounded-lg bg-amber-600 font-medium text-white disabled:opacity-50" onClick={() => void run(async () => { await publishSecondhand({ title, description, amountYuan: price, seller: owner(actorId), payoutChannel: channel, category }); setTitle(''); setDescription(''); setPrice(''); setCategory('other'); }, '上架')}>发布商品</button>
            </section>}
            {error && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="mx-4 mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
            <section aria-label="商品列表" className="px-4 pb-5 pt-4">
                <div className="mb-3 flex items-end justify-between"><div><h2 className="text-base font-black">推荐闲置</h2><p className="text-[11px] text-slate-500">二手好物 · 只卖闲置 · 角色代付</p></div><span className="text-[11px] text-slate-500">{visibleRows.length} 件</span></div>
                {visibleRows.length === 0 ? <div className="flex flex-col items-center gap-3 rounded-2xl bg-white p-6 text-center shadow-sm"><img src={secondhandArt} alt="" className="w-32 max-w-full rounded-2xl" /><p className="text-sm text-slate-500">{rows.length ? '没有找到匹配的商品' : '还没有商品，点右上角卖闲置'}</p></div> :
                    <div className="grid grid-cols-2 gap-3">{visibleRows.map(({ listing, order }) => {
                        const status = listingStatusOf(listing, order);
                        const listingCategory = listingCategoryOf(listing);
                        return <button type="button" key={listing.id} aria-label={`查看商品 ${listing.title}`} onClick={() => setSelectedListingId(listing.id)} className="flex min-w-0 flex-col overflow-hidden rounded-2xl bg-white text-left shadow-sm transition active:scale-[0.99]">
                            <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden bg-gradient-to-br from-amber-50 to-amber-100">
                                <img src={SECONDHAND_CATEGORY_ART[listingCategory]} alt="" className="h-24 w-24 object-contain" />
                                {listing.image && <img src={listing.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={event => { event.currentTarget.style.display = 'none'; }} />}
                            </div>
                            <div className="flex min-h-0 flex-1 flex-col p-3">
                                <strong className="line-clamp-2 text-sm leading-5">{listing.title}</strong>
                                <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-slate-400">{listing.description || '暂无描述'}</p>
                                <div className="mt-2 flex items-baseline justify-between gap-1"><span className="font-black text-amber-700">{money(listing.priceCents)}</span><span className="truncate text-[10px] text-slate-400">{names.get(ownerId(listing.seller)) ?? '卖家'}</span></div>
                                <div className="mt-2 flex items-center justify-between gap-1"><span className="truncate text-[10px] text-slate-400">{status}</span><span className="shrink-0 text-[10px] font-semibold text-amber-600">查看交易 ›</span></div>
                            </div>
                        </button>;
                    })}</div>}
            </section>
            </>}
            {tab === 'messages' && <section className="space-y-3 px-4 py-4" aria-label="二手消息">
                <label className="flex min-h-12 items-center gap-3 rounded-2xl bg-white px-4 text-sm">查看身份<select aria-label="消息交易身份" value={actorId} onChange={event => setActorId(event.target.value)} className="min-w-0 flex-1 bg-transparent text-right outline-none">{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
                <div className="grid grid-cols-4 gap-2 rounded-2xl bg-white p-4 text-center text-xs font-semibold">
                    {(['通知', '互动', '精选', '卖家'] as const).map((label, index) => <button key={label} type="button" className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl bg-[#fff8e4]" onClick={() => setNotice(index === 3 ? `当前有 ${myRows.length} 笔相关交易` : `${label}消息已查看`)}><Bell size={19} className="text-[#d49812]" />{label}</button>)}
                </div>
                <button type="button" onClick={() => setTab('mine')} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white p-3 text-left"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ffdf39]"><Bell size={20} /></span><span><strong className="block text-sm">闲鱼小助手</strong><small className="text-slate-500">查看我的交易与服务</small></span></button>
                <div className="overflow-hidden rounded-2xl bg-white">
                    <button type="button" className="flex min-h-14 w-full items-center gap-3 border-b border-slate-100 px-3 text-left" onClick={() => setNotice(`有 ${myRows.filter(row => row.proxyRequests.length > 0).length} 笔交易需要关注`)}><span className="grid h-9 w-9 place-items-center rounded-full bg-orange-50 text-orange-500"><Bell size={18} /></span><span className="min-w-0 flex-1"><strong className="block text-sm">交易提醒</strong><small className="block truncate text-xs text-slate-500">买卖、代付和发货进度会在这里通知</small></span></button>
                    <button type="button" className="flex min-h-14 w-full items-center gap-3 border-b border-slate-100 px-3 text-left" onClick={() => setNotice(`我的关注/交易涉及 ${myRows.length} 件商品`)}><span className="grid h-9 w-9 place-items-center rounded-full bg-pink-50 text-pink-500"><ChatCircleDots size={18} /></span><span className="min-w-0 flex-1"><strong className="block text-sm">互动消息</strong><small className="block truncate text-xs text-slate-500">卖家回复和商品卡消息</small></span></button>
                    <button type="button" className="flex min-h-14 w-full items-center gap-3 px-3 text-left" onClick={() => setNotice('二手商品只支持角色代付，平台不会从玩家钱包扣款')}><span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-50 text-emerald-600"><ShoppingCart size={18} /></span><span className="min-w-0 flex-1"><strong className="block text-sm">平台公告</strong><small className="block truncate text-xs text-slate-500">二手交易仅支持角色代付</small></span></button>
                </div>
                <h2 className="px-1 text-sm font-bold">交易与会话</h2>
                {myRows.map(({ listing, order, proxyRequests }) => {
                    const pending = proxyRequests.find(request => ownerId(request.payer) === actorId && request.status === 'pending');
                    const mine = proxyRequests.find(request => ownerId(request.buyer) === actorId);
                    return <button key={listing.id} type="button" onClick={() => setSelectedListingId(listing.id)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fff4d1]"><ShoppingCart size={23} /></span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{listing.title}</strong><span className="block truncate text-xs text-slate-500">{pending ? `${names.get(ownerId(pending.buyer)) ?? '买家'}申请你代付` : mine?.status === 'approved' && !order ? '代付已同意，等待下单' : mine?.status === 'pending' ? '等待角色同意代付' : listingStatusOf(listing, order)}</span></span><span className="text-xs text-[#b47700]">查看</span></button>;
                })}
                {chatPreviews.map(chat => <button key={chat.id} type="button" onClick={() => openConversation(chat.id)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fff4d1]"><ChatCircleDots size={23} /></span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{chat.name}</strong><span className="block truncate text-xs text-slate-500">{chat.preview}</span></span></button>)}
                {myRows.length === 0 && chatPreviews.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500">暂时没有交易消息</p>}
            </section>}
            {tab === 'mine' && <section className="space-y-4 px-4 py-4" aria-label="我的闲鱼">
                <div className="rounded-2xl bg-white p-4"><div className="flex items-center gap-3"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#ffdf39]"><UserCircle size={35} /></span><div className="min-w-0 flex-1"><strong className="block truncate text-lg">{names.get(actorId) ?? '我'}</strong><span className="text-xs text-slate-500">鱼力值 · 我的闲置</span></div></div><div className="mt-4 grid grid-cols-3 border-t pt-3 text-center text-xs"><span><b className="block text-base">{rows.filter(row => ownerId(row.listing.seller) === actorId).length}</b>我发布的</span><span><b className="block text-base">{rows.filter(row => row.order && ownerId(row.order.buyer) === actorId).length}</b>我买到的</span><span><b className="block text-base">{cartIds.length}</b>购物车</span></div></div>
                <div className="rounded-2xl bg-white p-4"><h2 className="mb-3 text-sm font-bold">我的交易</h2><div className="grid grid-cols-3 gap-2 text-center text-xs">{(['我发布的', '我买到的', '代付请求'] as const).map(label => <button type="button" key={label} className="min-h-14 rounded-xl bg-[#fff8e4]" onClick={() => setTab('messages')}>{label}</button>)}</div></div>
                <div className="rounded-2xl bg-white p-4"><label className="flex items-center gap-3 text-sm font-semibold">当前交易身份<select aria-label="当前交易身份" className="min-h-11 min-w-0 flex-1 rounded-xl bg-slate-50 px-2 text-sm" value={actorId} onChange={e => setActorId(e.target.value)}>{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
                <div className="grid grid-cols-2 gap-3"><button type="button" className="rounded-2xl bg-white p-5 text-left text-sm font-semibold" onClick={() => setTab('messages')}>交易服务 · 订单进度</button><button type="button" className="rounded-2xl bg-white p-5 text-left text-sm font-semibold" onClick={() => setTab('cart')}>购物车 · {cartIds.length} 件</button></div>
                <div className="rounded-2xl bg-[#fff2c2] p-5"><h2 className="text-sm font-bold">{new Date().getFullYear()} 闲置年报</h2><p className="mt-2 text-xs leading-5 text-slate-700">今年发布 {rows.filter(row => ownerId(row.listing.seller) === actorId && new Date(row.listing.createdAt).getFullYear() === new Date().getFullYear()).length} 件 · 累计买到 {rows.filter(row => row.order && ownerId(row.order.buyer) === actorId).length} 件</p></div>
            </section>}
            {tab === 'cart' && <section className="space-y-3 px-4 py-4" aria-label="二手购物车"><h2 className="text-sm font-bold">收藏的闲置 · {cartRows.length} 件</h2>{cartRows.map(({ listing, order }) => <div key={listing.id} className="flex gap-3 rounded-2xl bg-white p-3"><button type="button" aria-label={`查看商品 ${listing.title}`} onClick={() => setSelectedListingId(listing.id)} className="flex min-w-0 flex-1 gap-3 text-left"><img src={listing.image || SECONDHAND_CATEGORY_ART[listingCategoryOf(listing)]} alt="" className="h-20 w-20 shrink-0 rounded-xl bg-amber-50 object-cover" onError={event => { event.currentTarget.src = SECONDHAND_CATEGORY_ART[listingCategoryOf(listing)]; }} /><span className="min-w-0 flex-1"><strong className="line-clamp-2 text-sm">{listing.title}</strong><span className="mt-2 block text-sm font-bold text-[#b47700]">{money(listing.priceCents)}</span><small className="text-slate-500">{listingStatusOf(listing, order)}</small></span></button><button type="button" aria-label={`移出购物车 ${listing.title}`} className="self-start p-2 text-slate-500" onClick={() => void updateCart(listing.id)}><X size={18} /></button></div>)}{cartRows.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500">购物车还没有闲置商品，下面这些可以看看。</p>}{cartRows.length > 0 && <button type="button" className="min-h-11 w-full rounded-xl bg-[#ffdf39] text-sm font-bold text-slate-900" onClick={() => setSelectedListingId(cartRows[0].listing.id)}>去申请角色代付</button>}<div className="pt-2"><h2 className="mb-2 text-sm font-bold">更多闲置</h2><div className="grid grid-cols-2 gap-3">{visibleRows.filter(({ listing }) => !cartIds.includes(listing.id)).slice(0, 6).map(({ listing }) => <button key={listing.id} type="button" onClick={() => setSelectedListingId(listing.id)} className="overflow-hidden rounded-2xl bg-white text-left shadow-sm"><img src={listing.image || SECONDHAND_CATEGORY_ART[listingCategoryOf(listing)]} alt="" className="aspect-square w-full bg-amber-50 object-cover" onError={event => { event.currentTarget.src = SECONDHAND_CATEGORY_ART[listingCategoryOf(listing)]; }} /><span className="block truncate p-2 text-xs font-semibold">{listing.title}</span><span className="block px-2 pb-2 text-xs font-black text-[#b47700]">{money(listing.priceCents)}</span></button>)}</div>{visibleRows.filter(({ listing }) => !cartIds.includes(listing.id)).length === 0 && <p className="rounded-2xl bg-white p-5 text-center text-xs text-slate-400">暂时没有更多推荐</p>}</div></section>}
            {notice && tab !== 'home' && tab !== 'local' && <p role="status" className="mx-4 rounded-xl bg-amber-50 p-3 text-xs">{notice}</p>}
            {error && tab !== 'home' && tab !== 'local' && <p role="alert" className="mx-4 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
        </div>
        <nav aria-label="二手商店导航" className="grid shrink-0 grid-cols-5 border-t border-slate-100 bg-white py-1 text-[10px] font-semibold">
            {([{ id: 'home', label: '首页', icon: House }, { id: 'cart', label: '购物车', icon: ShoppingCart }, { id: 'sell', label: '发布', icon: Plus }, { id: 'messages', label: '消息', icon: ChatCircleDots }, { id: 'mine', label: '我的', icon: UserCircle }] as const).map(item => <button key={item.id} type="button" aria-label={item.label} aria-current={tab === item.id ? 'page' : undefined} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 ${tab === item.id ? 'text-[#b47700]' : 'text-slate-600'}`} onClick={() => { if (item.id === 'sell') { setTab('home'); setSellOpen(true); } else { setSellOpen(false); setTab(item.id); } }}><item.icon size={item.id === 'sell' ? 25 : 22} weight={tab === item.id ? 'fill' : 'regular'} />{item.label}</button>)}
        </nav>
        {selectedRow && <div className="absolute inset-0 z-30 flex items-end bg-black/35 p-2" role="presentation" onClick={closeSelected}>
            <section role="dialog" aria-modal="true" aria-label={`商品交易 ${selectedRow.listing.title}`} className="max-h-[88%] w-full overflow-y-auto rounded-3xl bg-white p-4 shadow-2xl" onClick={event => event.stopPropagation()}>
                <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><h2 className="break-words text-lg font-bold">{selectedRow.listing.title}</h2><p className="mt-1 text-xs text-slate-400">{listingStatusOf(selectedRow.listing, selectedRow.order)} · 卖家：{names.get(ownerId(selectedRow.listing.seller)) ?? '卖家'}</p></div><button type="button" aria-label="关闭商品交易" onClick={closeSelected} className="min-h-9 shrink-0 rounded-full bg-slate-100 px-3 text-xs text-slate-500">关闭</button></div>
                {selectedRow.listing.image && <div className="relative mt-3 flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-amber-50">
                    <img src={SECONDHAND_CATEGORY_ART[listingCategoryOf(selectedRow.listing)]} alt="" className="h-28 w-28 object-contain" />
                    <img src={selectedRow.listing.image} alt="" className="absolute inset-0 h-full w-full object-cover" onError={event => { event.currentTarget.style.display = 'none'; }} />
                </div>}
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{selectedRow.listing.description || '暂无描述'}</p>
                <p className="mt-3 text-xl font-black text-amber-700">{money(selectedRow.listing.priceCents)}</p>
                <div className="mt-3 border-t border-slate-100 pt-3">{renderOrderActions(selectedRow)}</div>
            </section>
        </div>}
    </main>;
}
