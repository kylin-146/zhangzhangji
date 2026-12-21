import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BackButton from '../components/os/BackButton';
import EconomyPaymentPicker from '../components/EconomyPaymentPicker';
import { useOS } from '../context/OSContext';
import type { EconomyOwner, EconomyPayment } from '../utils/xiaoshoujiEconomy';
import { addCustomProperty, buyProperty, listProperties, removeCustomProperty } from '../utils/xiaoshoujiProperties';
import type { HousingProperty } from '../utils/xiaoshoujiPropertyCatalog';
import { trackEvent } from '../utils/analytics';

type HouseRow = { property: HousingProperty; ownership?: Awaited<ReturnType<typeof listProperties>>[number]['ownership'] };
const owner = (id: string): EconomyOwner => id === 'player' ? { kind: 'player' } : { kind: 'character', characterId: id };
const money = (value: number) => `¥${(value / 100).toFixed(2)}`;

export default function CityHousingApp() {
    const { closeApp, characters, userProfile } = useOS();
    const [actorId, setActorId] = useState('player');
    const [payment, setPayment] = useState<EconomyPayment>({ kind: 'wallet', channel: 'wechat' });
    const [rows, setRows] = useState<HouseRow[]>([]);
    const [viewingId, setViewingId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [city, setCity] = useState('');
    const [area, setArea] = useState('');
    const [name, setName] = useState('');
    const [amountYuan, setAmountYuan] = useState('');
    const [description, setDescription] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const names = useMemo(() => new Map([['player', userProfile.name || '我'], ...characters.map(char => [char.id, char.name] as const)]), [characters, userProfile.name]);
    const refresh = useCallback(async () => setRows(await listProperties()), []);
    useEffect(() => { void refresh().catch(() => setError('房源读取失败')); }, [refresh]);

    async function add() {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            await addCustomProperty({ city, area, name, description, amountYuan });
            await refresh();
            setFormOpen(false); setCity(''); setArea(''); setName(''); setAmountYuan(''); setDescription('');
            setNotice('楼盘已添加，可在房源列表中查看');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '房源添加失败'); }
        finally { setBusy(false); }
    }

    async function remove(propertyId: string) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            await removeCustomProperty(propertyId);
            await refresh();
            setViewingId(null);
            setNotice('房源已删除');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '房源删除失败'); }
        finally { setBusy(false); }
    }

    async function purchase(propertyId: string) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            await buyProperty(propertyId, owner(actorId), payment);
            await refresh();
            setViewingId(null);
            setNotice('购房成功，产权与账本已更新');
            trackEvent('同城购房结果', { 结果: '成功' });
        } catch (cause) { setError(cause instanceof Error ? cause.message : '购房失败'); trackEvent('同城购房结果', { 结果: '失败' }); }
        finally { setBusy(false); }
    }

    return <main className="flex h-full min-h-0 flex-col bg-sky-50 text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-sky-200 bg-white px-4"><BackButton onClick={closeApp} className="min-h-12 min-w-12" /><h1 className="text-lg font-semibold">同城 · 房源</h1></header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <label className="block text-sm font-medium">看房人<select className="mt-1 min-h-12 w-full rounded-xl border border-sky-200 bg-white px-3" value={actorId} onChange={e => { setActorId(e.target.value); setPayment({ kind: 'wallet', channel: 'wechat' }); setViewingId(null); }}>{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
            <EconomyPaymentPicker actorId={actorId} payment={payment} onChange={setPayment} names={names} />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
            <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="添加房源">
                <button type="button" className="min-h-11 w-full rounded-lg bg-sky-100 px-4 font-medium text-sky-900" aria-expanded={formOpen} onClick={() => setFormOpen(value => !value)}>{formOpen ? '收起新增楼盘' : '新增楼盘'}</button>
                {formOpen && <div className="mt-3 space-y-2">
                    <label className="block text-sm">城市<input className="mt-1 min-h-11 w-full rounded-lg border border-sky-200 px-3" maxLength={30} value={city} onChange={event => setCity(event.target.value)} placeholder="例如：杭州" /></label>
                    <label className="block text-sm">地点<input className="mt-1 min-h-11 w-full rounded-lg border border-sky-200 px-3" maxLength={60} value={area} onChange={event => setArea(event.target.value)} placeholder="例如：西湖区湖边路" /></label>
                    <label className="block text-sm">楼盘名称<input className="mt-1 min-h-11 w-full rounded-lg border border-sky-200 px-3" maxLength={60} value={name} onChange={event => setName(event.target.value)} placeholder="例如：云栖公寓" /></label>
                    <label className="block text-sm">价格（元）<input className="mt-1 min-h-11 w-full rounded-lg border border-sky-200 px-3" inputMode="decimal" value={amountYuan} onChange={event => setAmountYuan(event.target.value)} placeholder="例如：5200" /></label>
                    <label className="block text-sm">房源介绍<textarea className="mt-1 min-h-20 w-full rounded-lg border border-sky-200 px-3 py-2" maxLength={500} value={description} onChange={event => setDescription(event.target.value)} placeholder="户型、周边或屋内介绍" /></label>
                    <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-sky-700 px-4 text-white disabled:opacity-50" onClick={() => void add()}>{busy ? '保存中…' : '保存楼盘'}</button>
                </div>}
            </section>
            <section className="space-y-3" aria-label="房源列表">
                {rows.map(({ property, ownership }) => <article key={property.id} className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-2"><strong>{property.name}</strong><span className="shrink-0 text-xs text-slate-600">{ownership ? '已售' : '在售'}</span></div>
                    <p className="text-sm font-medium text-sky-800">{property.city} · {property.area}</p>
                    <p className="text-sm text-slate-600">{property.description}</p>
                    <p className="font-semibold text-sky-700">{money(property.priceCents)}</p>
                    {ownership ? <p className="text-sm text-slate-600">产权人：{ownership.owner.kind === 'player' ? names.get('player') : names.get(ownership.owner.characterId) ?? '角色'}</p>
                        : viewingId !== property.id ? <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-lg bg-sky-100 px-4 text-sky-900" onClick={() => { setViewingId(property.id); setNotice(''); setError(''); }}>去看房</button>{property.custom && <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-white px-4 text-slate-600" onClick={() => void remove(property.id)}>删除房源</button>}</div>
                        : <div className="space-y-2 rounded-xl bg-sky-50 p-3"><p className="text-sm">{names.get(actorId)}走进{property.name}，看了看{property.area}的街景和屋内的布置。{property.description}要把这里变成自己的家，需要用所选付款方式支付 {money(property.priceCents)}。</p><div className="flex gap-2"><button type="button" disabled={busy} className="min-h-11 rounded-lg bg-sky-700 px-4 text-white disabled:opacity-50" onClick={() => void purchase(property.id)}>确认购买</button><button type="button" className="min-h-11 rounded-lg bg-white px-4" onClick={() => setViewingId(null)}>再看看</button></div></div>}
                </article>)}
            </section>
        </div>
    </main>;
}
