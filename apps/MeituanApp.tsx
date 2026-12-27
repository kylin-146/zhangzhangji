import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CaretRight, Check, Confetti, Crown, Gift, Heart, House, MapPin, Receipt, Scooter, SlidersHorizontal, Storefront, Ticket, UserCircle, Wallet } from '@phosphor-icons/react';
import LocalMarketApp from '../components/localMarket/LocalMarketApp';
import { useOS } from '../context/OSContext';
import { AppID } from '../types';
import { MARKET_CHANGED, getMarketState, marketMoney, marketOwnerKey } from '../utils/localMarket';
import type { MarketOrder, MarketStore } from '../utils/localMarket';
import { createEconomy, createIndexedDbEconomyStore } from '../utils/xiaoshoujiEconomy';
import { openDB } from '../utils/db';
import { requestSettingsFocus } from '../utils/settingsNavigation';
import {
    claimMeituanCoupon, defaultMeituanProfile, drawMeituanCoupon, readMeituanProfile,
    saveMeituanAddress, updateMeituanProfile,
} from '../utils/meituanProfile';
import type { MeituanAddress, MeituanProfileState } from '../utils/meituanProfile';
import './meituanProfile.css';

type Section = 'home' | 'pickup' | 'orders' | 'shop' | 'profile';
type Detail = 'favorites' | 'addresses' | 'coupons' | 'member' | 'draw' | 'outfit' | 'delivery' | null;
const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const couponCatalog = [
    { id: 'delivery', title: '运费券', description: '会员权益领取记录' },
    { id: 'general', title: '通用券', description: '会员权益领取记录' },
    { id: 'merchant', title: '商家券', description: '前往商家收藏与权益' },
];

export default function MeituanApp() {
    const { openApp, userProfile } = useOS();
    const [section, setSection] = useState<Section>('home');
    const [detail, setDetail] = useState<Detail>(null);
    const [profile, setProfile] = useState<MeituanProfileState>(defaultMeituanProfile);
    const [stores, setStores] = useState<MarketStore[]>([]);
    const [orders, setOrders] = useState<MarketOrder[]>([]);
    const [balanceCents, setBalanceCents] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [addressDraft, setAddressDraft] = useState<MeituanAddress | null>(null);
    const [pendingRemove, setPendingRemove] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    const refreshMarket = useCallback(async () => {
        try {
            const [market, balances] = await Promise.all([
                getMarketState(), economy.getBalances({ kind: 'player' }),
            ]);
            setStores(market.stores.filter(store => store.kind === 'meituan'));
            setOrders(market.orders.filter(order => order.kind === 'meituan'));
            setBalanceCents(balances.wechat + balances.alipay + balances.bank);
            setError('');
        } catch { setError('资料读取失败，请重试'); }
        finally { setLoading(false); }
    }, []);

    useEffect(() => {
        let active = true;
        void readMeituanProfile().then(saved => { if (active) setProfile(saved); }).catch(() => { if (active) setError('资料读取失败，请重试'); });
        void refreshMarket();
        window.addEventListener(MARKET_CHANGED, refreshMarket);
        return () => { active = false; window.removeEventListener(MARKET_CHANGED, refreshMarket); };
    }, [refreshMarket]);

    const update = async (change: (previous: MeituanProfileState) => MeituanProfileState) => {
        try { setProfile(await updateMeituanProfile(change)); setError(''); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '保存失败，请重试'); }
    };
    const navigate = (target: Section) => { setDetail(null); setAddressDraft(null); setSection(target); };
    const openDetail = (next: Detail) => { setError(''); setDetail(next); };
    const ownStore = stores.find(store => marketOwnerKey(store.owner) === 'player');
    const ownOrders = orders.filter(order => marketOwnerKey(order.buyer) === 'player');
    // The market checkout currently has no voucher input; only completed real discounts count as savings.
    const savedCents = 0;
    const currentDay = new Date().toLocaleDateString('sv-SE');

    const shareInvite = async () => {
        const text = `来和我一起逛美团外卖：${window.location.origin}${window.location.pathname}`;
        try {
            if (navigator.share) await navigator.share({ title: '美团外卖', text });
            else { await navigator.clipboard.writeText(text); setCopied(true); }
        } catch (cause) {
            if (cause instanceof DOMException && cause.name === 'AbortError') return;
            setError('分享失败，请稍后重试');
        }
    };

    const saveAddress = async () => {
        if (!addressDraft) return;
        try {
            // Validate before writing; if storage fails the draft stays open.
            const next = saveMeituanAddress(profile, addressDraft);
            setProfile(await updateMeituanProfile(() => next));
            setAddressDraft(null);
            setError('');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '地址保存失败，请重试'); }
    };

    const entry = (icon: React.ReactNode, label: string, action: () => void, note?: string) => (
        <button type="button" className="mt-row" onClick={action}>
            <span className="mt-row-icon" aria-hidden="true">{icon}</span><span className="mt-row-label">{label}</span>
            {note && <span className="mt-row-note">{note}</span>}<CaretRight size={16} weight="bold" className="mt-caret" />
        </button>
    );

    const profileHome = () => (
        <div className="mt-scroll" data-meituan-profile>
            <header className="mt-top" data-statusbar-tone="dark">
                <div className="mt-top-bar"><span className="mt-brand">NuoOS · 美团</span><button type="button" className="mt-text-button" onClick={() => openApp(AppID.Settings)}>设置</button></div>
                <button type="button" className="mt-user" onClick={() => openApp(AppID.User)}>
                    <span className="mt-avatar">{userProfile.avatar ? <img src={userProfile.avatar} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} /> : <UserCircle size={38} weight="fill" />}</span>
                    <span className="mt-user-name">{userProfile.name || '我'}</span><CaretRight size={18} />
                </button>
                <div className="mt-stats">
                    <button type="button" onClick={() => openApp(AppID.Wallet)}><b>{balanceCents === null ? '—' : marketMoney(balanceCents)}</b><span>钱包</span></button>
                    <button type="button" onClick={() => openDetail('coupons')}><b>{profile.coupons.length}</b><span>红包</span></button>
                    <button type="button" onClick={() => openDetail('coupons')}><b>{marketMoney(savedCents)}</b><span>本月已省</span></button>
                </div>
            </header>
            {error && <div className="mt-error" role="alert">{error}<button type="button" onClick={() => { void refreshMarket(); void readMeituanProfile().then(setProfile); }}>重试</button></div>}
            <section className="mt-vip" aria-label="会员权益">
                <button type="button" className="mt-vip-title" onClick={() => openDetail('member')}><Crown size={19} weight="fill" /><strong>VIP 会员权益</strong><span>会员中心 <CaretRight size={14} /></span></button>
                <div className="mt-vip-grid">
                    {[
                        { label: '运费券', icon: <Scooter size={23} />, target: 'coupons' as Detail },
                        { label: '通用券', icon: <Ticket size={23} />, target: 'coupons' as Detail },
                        { label: '商家券', icon: <Storefront size={23} />, target: 'coupons' as Detail },
                        { label: '抽奖返券', icon: <Gift size={23} />, target: 'draw' as Detail },
                    ].map(item => <button key={item.label} type="button" onClick={() => openDetail(item.target)}><span>{item.icon}</span>{item.label}</button>)}
                </div>
            </section>
            <div className="mt-shortcuts">
                {[
                    { label: '收藏', icon: <Heart size={24} weight="duotone" />, target: 'favorites' as Detail },
                    { label: '收货地址', icon: <MapPin size={24} weight="duotone" />, target: 'addresses' as Detail },
                    { label: '领券中心', icon: <Ticket size={24} weight="duotone" />, target: 'coupons' as Detail },
                ].map(item => <button key={item.label} type="button" onClick={() => openDetail(item.target)}>{item.icon}<span>{item.label}</span></button>)}
            </div>
            <div className="mt-menu">
                {entry(<Storefront size={21} />, '我开的店', () => navigate('shop'), ownStore ? ownStore.name : '去开店')}
                {entry(<Receipt size={21} />, '我的外卖店', () => navigate('shop'), ownStore ? `${ownStore.products.length} 件商品` : undefined)}
                {entry(<Gift size={21} />, '邀请好友', () => void shareInvite(), copied ? '已复制邀请链接' : undefined)}
                {entry(<Confetti size={21} />, '天天抽奖', () => openDetail('draw'), profile.drawDays.includes(currentDay) ? '今日已抽' : undefined)}
                {entry(<Scooter size={21} />, '骑手装扮', () => openDetail('outfit'))}
                {entry(<SlidersHorizontal size={21} />, '外卖专用API', () => { requestSettingsFocus('api'); openApp(AppID.Settings); })}
                {entry(<MapPin size={21} />, '配送设置', () => openDetail('delivery'), profile.deliveryMode === 'fast' ? '加速体验' : '真实时间')}
            </div>
        </div>
    );

    const detailPage = () => (
        <div className="mt-detail" data-statusbar-tone="dark" data-meituan-profile>
            <header className="mt-detail-header"><button type="button" aria-label="返回我的" onClick={() => { setDetail(null); setAddressDraft(null); setPendingRemove(null); }}><ArrowLeft size={21} /></button><h1>{({ favorites: '我的收藏', addresses: '收货地址', coupons: '领券中心', member: '会员中心', draw: '天天抽奖', outfit: '骑手装扮', delivery: '配送设置' } as const)[detail!]}</h1></header>
            <div className="mt-detail-body">
                {error && <div className="mt-error" role="alert">{error}</div>}
                {detail === 'favorites' && <>
                    <p className="mt-section-title">已收藏 {profile.favorites.length} 家 · 点击店铺可收藏或取消</p>
                    {stores.map(store => <button type="button" key={store.id} className="mt-list-card" onClick={() => void update(previous => ({ ...previous, favorites: previous.favorites.includes(store.id) ? previous.favorites.filter(id => id !== store.id) : [...previous.favorites, store.id] }))}>
                        <Storefront size={21} /><span><strong>{store.name}</strong><small>{store.category} · {store.products.length} 件商品</small></span><Heart size={21} weight={profile.favorites.includes(store.id) ? 'fill' : 'regular'} color={profile.favorites.includes(store.id) ? '#ff7a33' : '#8b8b8b'} />
                    </button>)}
                </>}
                {detail === 'addresses' && <>
                    <p className="mt-subtle">保存常用地址，供查看和编辑。当前订单暂不支持选择配送地址。</p>
                    {profile.addresses.map(address => <div className="mt-address" key={address.id}>
                        <strong>{address.recipient} · {address.phone}</strong><span>{address.detail}</span>
                        <div><button type="button" onClick={() => setAddressDraft({ ...address })}>编辑</button><button type="button" onClick={() => {
                            if (pendingRemove !== address.id) { setPendingRemove(address.id); return; }
                            void update(previous => ({ ...previous, addresses: previous.addresses.filter(item => item.id !== address.id) })); setPendingRemove(null);
                        }}>{pendingRemove === address.id ? '确认删除' : '删除'}</button></div>
                    </div>)}
                    {!addressDraft && <button type="button" className="mt-primary" onClick={() => setAddressDraft({ id: crypto.randomUUID(), recipient: '', phone: '', detail: '' })}>新增地址</button>}
                    {addressDraft && <div className="mt-form">
                        <label>收货人<input value={addressDraft.recipient} maxLength={30} onChange={event => setAddressDraft({ ...addressDraft, recipient: event.target.value })} /></label>
                        <label>联系电话<input value={addressDraft.phone} type="tel" maxLength={30} onChange={event => setAddressDraft({ ...addressDraft, phone: event.target.value })} /></label>
                        <label>详细地址<textarea value={addressDraft.detail} maxLength={160} onChange={event => setAddressDraft({ ...addressDraft, detail: event.target.value })} /></label>
                        <div className="mt-actions"><button type="button" onClick={() => setAddressDraft(null)}>取消</button><button type="button" onClick={() => void saveAddress()}>保存地址</button></div>
                    </div>}
                </>}
                {(detail === 'coupons' || detail === 'member') && <>
                    <p className="mt-subtle">已领取的会员权益会留在这里。当前订单尚未接入券抵扣。</p>
                    {couponCatalog.map(coupon => <div key={coupon.id} className="mt-list-card"><Ticket size={23} /><span><strong>{coupon.title}</strong><small>{coupon.description}</small></span><button type="button" disabled={profile.coupons.includes(coupon.id)} onClick={() => void update(previous => claimMeituanCoupon(previous, coupon.id))}>{profile.coupons.includes(coupon.id) ? '已领取' : '领取'}</button></div>)}
                    {profile.coupons.filter(id => id.startsWith('draw-')).length > 0 && <p className="mt-section-title">抽奖返券 {profile.coupons.filter(id => id.startsWith('draw-')).length} 张</p>}
                    {detail === 'member' && <button type="button" className="mt-primary" onClick={() => openDetail('draw')}>去抽奖</button>}
                </>}
                {detail === 'draw' && <div className="mt-feature"><Confetti size={52} weight="duotone" /><strong>{profile.drawDays.includes(currentDay) ? '今日已抽奖' : '今天的抽奖机会'}</strong><p>每天可领取一张抽奖返券，记录保存在领券中心。</p><button type="button" className="mt-primary" disabled={profile.drawDays.includes(currentDay)} onClick={() => void update(previous => drawMeituanCoupon(previous, currentDay))}>{profile.drawDays.includes(currentDay) ? '明天再来' : '抽取返券'}</button></div>}
                {detail === 'outfit' && <><p className="mt-section-title">选择骑手装扮</p><div className="mt-outfits">{([
                    ['yellow', '经典黄'], ['black', '夜行黑'], ['white', '清爽白'],
                ] as const).map(([id, name]) => <button type="button" key={id} aria-pressed={profile.outfit === id} onClick={() => void update(previous => ({ ...previous, outfit: id }))}><span className={`mt-outfit mt-outfit-${id}`}><Scooter size={35} weight="fill" /></span>{name}{profile.outfit === id && <Check size={16} weight="bold" />}</button>)}</div></>}
                {detail === 'delivery' && <><p className="mt-section-title">默认配送时间</p>{([
                    ['real', '真实时间', '约 35 分钟'], ['fast', '加速体验', '约 35 秒'],
                ] as const).map(([id, name, note]) => <button type="button" key={id} className="mt-list-card" aria-pressed={profile.deliveryMode === id} onClick={() => void update(previous => ({ ...previous, deliveryMode: id }))}><Scooter size={22} /><span><strong>{name}</strong><small>{note}</small></span>{profile.deliveryMode === id && <Check size={20} weight="bold" />}</button>)}<p className="mt-subtle">在店铺结算时还可以单独更改配送时间。</p></>}
            </div>
        </div>
    );

    return <div className="mt-shell">
        {section === 'profile' ? (detail ? detailPage() : profileHome()) :
            <LocalMarketApp key={section} kind="meituan" initialTab={section === 'shop' ? 'shop' : section === 'orders' ? 'orders' : section === 'pickup' ? 'pickup' : 'home'} initialDeliveryMode={profile.deliveryMode} onProfile={() => { setSection('profile'); void refreshMarket(); }} />}
        {section === 'profile' && <nav aria-label="美团底部导航" className="mt-nav">
            {([
                ['home', '首页', <House size={23} />],
                ['pickup', '自取', <Storefront size={23} />],
                ['orders', '订单', <Receipt size={23} />],
                ['profile', '我的', <UserCircle size={23} weight="fill" />],
            ] as const).map(([id, label, icon]) => <button type="button" key={id} aria-current={id === section ? 'page' : undefined} onClick={() => navigate(id)}>{icon}<span>{label}</span></button>)}
        </nav>}
        {loading && section === 'profile' && <span className="sr-only" role="status">正在读取资料</span>}
    </div>;
}
