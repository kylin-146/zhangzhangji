import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BackButton from '../components/os/BackButton';
import EconomyPaymentPicker from '../components/EconomyPaymentPicker';
import { useOS } from '../context/OSContext';
import { DB } from '../utils/db';
import { approveSecondhandProxy, archiveSecondhand, buySecondhand, confirmSecondhandReceipt, listSecondhandListings, requestSecondhandProxy,
    publishSecondhand, shipSecondhand, type ListingWithOrder } from '../utils/xiaoshoujiMarketplace';
import type { EconomyChannel, EconomyOwner, EconomyPayment } from '../utils/xiaoshoujiEconomy';
import { AppID } from '../types';
import { trackEvent } from '../utils/analytics';

const channels: { id: EconomyChannel; label: string }[] = [
    { id: 'wechat', label: '微信' }, { id: 'alipay', label: '支付宝' }, { id: 'bank', label: '银行卡' },
];
const owner = (id: string): EconomyOwner => id === 'player' ? { kind: 'player' } : { kind: 'character', characterId: id };
const ownerId = (value: EconomyOwner) => value.kind === 'player' ? 'player' : value.characterId;
const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;

export default function SecondhandApp() {
    const { closeApp, characters, userProfile, setActiveCharacterId, openApp } = useOS();
    const [actorId, setActorId] = useState('player');
    const [rows, setRows] = useState<ListingWithOrder[]>([]);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [price, setPrice] = useState('');
    const [channel, setChannel] = useState<EconomyChannel>('wechat');
    const [payment, setPayment] = useState<EconomyPayment>({ kind: 'wallet', channel: 'wechat' });
    const [tracking, setTracking] = useState('');
    const [shareTo, setShareTo] = useState('');
    const [proxyPayerId, setProxyPayerId] = useState('');
    const [proxyChannel, setProxyChannel] = useState<EconomyChannel>('alipay');
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const names = useMemo(() => new Map([['player', userProfile.name || '我'], ...characters.map(c => [c.id, c.name] as const)]), [characters, userProfile.name]);
    const refresh = useCallback(async () => setRows(await listSecondhandListings()), []);
    useEffect(() => { void refresh().catch(() => setError('商品读取失败')); }, [refresh]);

    async function run(action: () => Promise<unknown>, label: '上架' | '购买' | '发货' | '收货' | '下架' | '申请代付' | '确认代付') {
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
        const recipientId = shareTo || characters[0]?.id;
        if (!recipientId || !characters.some(c => c.id === recipientId)) { setError('请先选择收件角色'); return; }
        try {
            await DB.saveMessageOnce(`secondhand-share:${crypto.randomUUID()}`, {
                charId: recipientId, role: 'user', type: 'text',
                content: `[我在卖 · 二手商品] ${listing.title}，价格 ${money(listing.priceCents)}。${listing.description || '暂无描述'}（商品编号 ${listing.id}）`,
                metadata: { source: 'xiaoshouji-secondhand', listingId: listing.id },
            });
            setActiveCharacterId(recipientId);
            openApp(AppID.Chat);
            trackEvent('二手商品分享到私聊');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '商品分享失败'); }
    }

    return <main className="flex h-full min-h-0 flex-col bg-amber-50 text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-amber-200 bg-white px-4"><BackButton onClick={closeApp} className="min-h-12 min-w-12" /><h1 className="text-lg font-semibold">二手商店</h1></header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <p className="text-sm text-slate-600">模拟交易使用虚拟钱包。付款先托管，买家确认收货后卖家到账。</p>
            <label className="block text-sm font-medium">当前身份<select className="mt-1 min-h-12 w-full rounded-xl border border-amber-200 bg-white px-3" value={actorId} onChange={e => { setActorId(e.target.value); setPayment({ kind: 'wallet', channel: 'wechat' }); }}>{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
            <EconomyPaymentPicker actorId={actorId} payment={payment} onChange={setPayment} names={names} />
            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm" aria-label="上架商品">
                <h2 className="font-semibold">上架商品</h2>
                <input aria-label="商品名称" className="min-h-11 w-full rounded-lg border px-3" maxLength={80} placeholder="商品名称" value={title} onChange={e => setTitle(e.target.value)} />
                <textarea aria-label="商品描述" className="w-full rounded-lg border p-3" maxLength={1000} rows={2} placeholder="描述和成色" value={description} onChange={e => setDescription(e.target.value)} />
                <input aria-label="售价（元）" className="min-h-11 w-full rounded-lg border px-3" inputMode="decimal" placeholder="售价（元）" value={price} onChange={e => setPrice(e.target.value)} />
                <label className="block text-sm">卖家收款账户<select className="mt-1 min-h-11 w-full rounded-lg border px-3" value={channel} onChange={e => setChannel(e.target.value as EconomyChannel)}>{channels.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
                <button type="button" disabled={busy} className="min-h-11 w-full rounded-lg bg-amber-600 font-medium text-white disabled:opacity-50" onClick={() => void run(async () => { await publishSecondhand({ title, description, amountYuan: price, seller: owner(actorId), payoutChannel: channel }); setTitle(''); setDescription(''); setPrice(''); }, '上架')}>发布商品</button>
            </section>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
            <section className="space-y-3" aria-label="商品列表"><h2 className="font-semibold">商品</h2>
                {rows.length === 0 && <p className="text-sm text-slate-600">还没有商品</p>}
                {rows.map(({ listing, order, proxyRequests }) => {
                    const seller = ownerId(listing.seller) === actorId;
                    const buyer = order && ownerId(order.buyer) === actorId;
                    const myRequest = proxyRequests.find(request => ownerId(request.buyer) === actorId);
                    const pendingForMe = proxyRequests.filter(request => ownerId(request.payer) === actorId && request.status === 'pending');
                    const availablePayers = [...names].filter(([id]) => id !== actorId && id !== ownerId(listing.seller));
                    const selectedPayer = availablePayers.some(([id]) => id === proxyPayerId) ? proxyPayerId : availablePayers[0]?.[0];
                    const status = listing.archived ? '已下架' : order?.status === 'settled' ? '已完成' : listing.shipment ? '已发货' : order ? '已付款，待发货' : '在售';
                    return <article key={listing.id} className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-2"><strong>{listing.title}</strong><span className="shrink-0 text-xs text-slate-600">{status}</span></div>
                        <p className="text-sm text-slate-600">{listing.description || '暂无描述'}</p>
                        <p className="font-semibold text-amber-700">{money(listing.priceCents)} <span className="text-xs font-normal text-slate-600">卖家：{names.get(ownerId(listing.seller)) ?? '角色'}</span></p>
                        {listing.shipment && <p className="text-xs text-slate-600">物流：{listing.shipment.tracking}</p>}
                        {!order && !listing.archived && !seller && <div className="space-y-2">
                            <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-amber-600 px-4 text-white disabled:opacity-50" onClick={() => void run(() => buySecondhand(listing.id, owner(actorId), payment), '购买')}>用所选方式购买</button>
                            {myRequest ? <div className="rounded-xl bg-amber-50 p-3 text-sm">
                                <p>代付人：{names.get(ownerId(myRequest.payer)) ?? '角色'} · {myRequest.status === 'pending' ? '等待确认' : myRequest.status === 'approved' ? '已同意，待付款' : '已使用'}</p>
                                {myRequest.status === 'approved' && <button type="button" disabled={busy} className="mt-2 min-h-11 rounded-lg bg-amber-600 px-4 text-white disabled:opacity-50" onClick={() => void run(() => buySecondhand(listing.id, owner(actorId), { kind: 'order-proxy', payer: myRequest.payer }), '购买')}>使用已同意代付付款</button>}
                            </div> : availablePayers.length > 0 && <div className="space-y-2 rounded-xl border border-amber-200 p-3">
                                <label className="block text-sm">代付人<select aria-label="选择代付人" className="mt-1 min-h-11 w-full rounded-lg border px-3" value={selectedPayer} onChange={e => setProxyPayerId(e.target.value)}>{availablePayers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
                                <label className="block text-sm">代付账户<select aria-label="代付账户" className="mt-1 min-h-11 w-full rounded-lg border px-3" value={proxyChannel} onChange={e => setProxyChannel(e.target.value as EconomyChannel)}>{channels.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                                <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-amber-100 px-4 text-sm font-semibold disabled:opacity-50" onClick={() => void run(() => requestSecondhandProxy(listing.id, owner(actorId), owner(selectedPayer), proxyChannel), '申请代付')}>申请此订单代付</button>
                            </div>}
                        </div>}
                        {!order && !listing.archived && pendingForMe.map(request => <div key={`${request.orderId}:${ownerId(request.buyer)}`} className="rounded-xl bg-sky-50 p-3 text-sm"><p>{names.get(ownerId(request.buyer)) ?? '角色'}申请你代付 {money(request.amountCents)}（{channels.find(item => item.id === request.channel)?.label}）</p><button type="button" disabled={busy} className="mt-2 min-h-11 rounded-lg bg-sky-600 px-4 text-white disabled:opacity-50" onClick={() => void run(() => approveSecondhandProxy(listing.id, request.buyer, owner(actorId)), '确认代付')}>同意这笔订单代付</button></div>)}
                        {!order && !listing.archived && seller && <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-slate-100 px-4 disabled:opacity-50" onClick={() => void run(() => archiveSecondhand(listing.id, owner(actorId)), '下架')}>下架</button>}
                        {order?.status === 'held' && seller && !listing.shipment && <div className="flex gap-2"><input aria-label="物流单号或配送说明" className="min-h-11 min-w-0 flex-1 rounded-lg border px-3" placeholder="物流单号或配送说明" value={tracking} onChange={e => setTracking(e.target.value)} /><button type="button" disabled={busy} className="min-h-11 rounded-lg bg-amber-600 px-4 text-white disabled:opacity-50" onClick={() => void run(async () => { await shipSecondhand(listing.id, owner(actorId), tracking); setTracking(''); }, '发货')}>发货</button></div>}
                        {order?.status === 'held' && buyer && listing.shipment && <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-amber-600 px-4 text-white disabled:opacity-50" onClick={() => void run(() => confirmSecondhandReceipt(listing.id, owner(actorId)), '收货')}>确认收货</button>}
                        {seller && listing.seller.kind === 'player' && !listing.archived && <div className="flex gap-2"><select aria-label="分享给角色" className="min-h-11 min-w-0 flex-1 rounded-lg border px-2" value={shareTo || characters[0]?.id || ''} onChange={e => setShareTo(e.target.value)}>{characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" className="min-h-11 rounded-lg bg-slate-100 px-3" onClick={() => void share(listing)}>分享到私聊</button></div>}
                    </article>;
                })}
            </section>
        </div>
    </main>;
}
