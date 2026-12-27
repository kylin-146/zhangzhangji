import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BackButton from '../components/os/BackButton';
import EconomyPaymentPicker from '../components/EconomyPaymentPicker';
import { useOS } from '../context/OSContext';
import type { EconomyPayment } from '../utils/xiaoshoujiEconomy';
import { createLocalId } from '../utils/localId';
import {
    addCustomProperty, applyHousingDecision, buyProperty, listHousingDecisions, listHousingResults, listProperties,
    processPendingHousingDecisions, removeCustomProperty, retryHousingDecision,
} from '../utils/xiaoshoujiProperties';
import type { HousingDecisionRecord, HousingResult } from '../utils/xiaoshoujiProperties';
import type { HousingProperty } from '../utils/xiaoshoujiPropertyCatalog';
import { trackEvent } from '../utils/analytics';

type HouseRow = { property: HousingProperty; ownership?: Awaited<ReturnType<typeof listProperties>>[number]['ownership'] };
const money = (value: number) => `¥${(value / 100).toFixed(2)}`;
const decisionStatus: Record<HousingDecisionRecord['status'], string> = {
    pending: '待恢复', 'insufficient-funds': '余额不足未成交', purchased: '已成交', failed: '未成交',
};

export default function CityHousingApp() {
    const { closeApp, characters, userProfile } = useOS();
    const [actorId, setActorId] = useState('player');
    const [payment, setPayment] = useState<EconomyPayment>({ kind: 'wallet', channel: 'wechat' });
    const [rows, setRows] = useState<HouseRow[]>([]);
    const [viewingId, setViewingId] = useState<string | null>(null);
    const [decision, setDecision] = useState<{ propertyId: string; eventId: string; at: number } | null>(null);
    const [decisions, setDecisions] = useState<HousingDecisionRecord[]>([]);
    const [results, setResults] = useState<HousingResult[]>([]);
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
    const refresh = useCallback(async () => {
        const [nextRows, nextDecisions, nextResults] = await Promise.all([listProperties(), listHousingDecisions(), listHousingResults()]);
        setRows(nextRows);
        setDecisions(nextDecisions.slice(0, 12));
        setResults(nextResults);
    }, []);
    useEffect(() => {
        let alive = true;
        void (async () => {
            // A decision saved before a crash/restart resumes before the page renders its records.
            try { await processPendingHousingDecisions(); }
            catch { if (alive) setError('购房决定恢复失败'); }
            if (!alive) return;
            try { await refresh(); }
            catch { if (alive) setError('房源读取失败'); }
        })();
        return () => { alive = false; };
    }, [refresh]);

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

    function startViewing(propertyId: string) {
        setViewingId(propertyId);
        setDecision(actorId === 'player' ? null : {
            propertyId, eventId: `city-housing:${createLocalId()}`, at: Date.now(),
        });
        setNotice(''); setError('');
    }

    async function purchase(propertyId: string) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            if (actorId === 'player') {
                await buyProperty(propertyId, { kind: 'player' }, payment);
                setNotice('购房成功，产权与账本已更新');
            } else {
                // The character's decision is an actual viewing event with a stable ID. Reusing
                // this ID on a retry returns the committed purchase instead of charging twice.
                const active = decision?.propertyId === propertyId
                    ? decision
                    : { propertyId, eventId: `city-housing:${createLocalId()}`, at: Date.now() };
                if (active !== decision) setDecision(active);
                const outcome = await applyHousingDecision({ eventId: active.eventId, characterId: actorId,
                    propertyId, payment, at: active.at, source: 'city_housing_viewing' });
                if (outcome.decision.status === 'insufficient-funds') {
                    setNotice('余额不足：没有扣款，没有登记产权，也没有写入购房记忆');
                    setError(outcome.error?.message ?? '所选账户余额不足');
                    await refresh();
                    trackEvent('同城购房结果', { 结果: '失败' });
                    return;
                }
                if (outcome.decision.status === 'pending' && outcome.ownership) {
                    setNotice('购房已记账，剧情与角色记忆待补写；可重试同一事件或重开应用补齐');
                    setError(outcome.error?.message ?? '');
                    await refresh();
                    return;
                }
                if (outcome.decision.status !== 'purchased' || !outcome.result) {
                    throw new Error(outcome.error?.message ?? '购房未成交');
                }
                setNotice(`购房成功：${outcome.result.narrative}`);
                setDecision(null);
            }
            await refresh();
            setViewingId(null);
            trackEvent('同城购房结果', { 结果: '成功' });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '购房失败');
            setNotice('未成交：余额、产权与角色记忆均未改变');
            await refresh().catch(() => {});
            trackEvent('同城购房结果', { 结果: '失败' });
        }
        finally { setBusy(false); }
    }

    async function retry(eventId: string) {
        if (busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            const outcome = await retryHousingDecision(eventId);
            if (outcome.decision.status === 'purchased' && outcome.result) {
                setNotice(`购房成功：${outcome.result.narrative}`);
                trackEvent('同城购房结果', { 结果: '成功' });
            } else if (outcome.decision.status === 'pending' && outcome.ownership) {
                setNotice('购房已记账，剧情与角色记忆补写仍待恢复');
                setError(outcome.error?.message ?? '');
            } else {
                setError(outcome.error?.message ?? '购房未成交');
                setNotice(outcome.decision.status === 'insufficient-funds'
                    ? '余额不足：没有扣款，没有登记产权，也没有写入购房记忆'
                    : '未成交：余额、产权与角色记忆均未改变');
                trackEvent('同城购房结果', { 结果: '失败' });
            }
            await refresh();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '购房重试失败');
            await refresh().catch(() => {});
        } finally { setBusy(false); }
    }

    return <main className="flex h-full min-h-0 flex-col bg-sky-50 text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-sky-200 bg-white px-4"><BackButton onClick={closeApp} className="min-h-12 min-w-12" /><h1 className="text-lg font-semibold">同城 · 房源</h1></header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <label className="block text-sm font-medium">看房人<select className="mt-1 min-h-12 w-full rounded-xl border border-sky-200 bg-white px-3" value={actorId} onChange={e => { setActorId(e.target.value); setPayment({ kind: 'wallet', channel: 'wechat' }); setViewingId(null); setDecision(null); }}>{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
            <EconomyPaymentPicker actorId={actorId} payment={payment} onChange={next => { setPayment(next); setDecision(null); }} names={names} />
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
                    <p className="text-xs text-slate-500">房源编号：{property.id}</p>
                    <p className="text-sm text-slate-600">{property.description}</p>
                    <p className="font-semibold text-sky-700">{money(property.priceCents)}</p>
                    {ownership ? <p className="text-sm text-slate-600">产权人：{ownership.owner.kind === 'player' ? names.get('player') : names.get(ownership.owner.characterId) ?? '角色'}</p>
                        : viewingId !== property.id ? <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-lg bg-sky-100 px-4 text-sky-900" onClick={() => startViewing(property.id)}>去看房</button>{property.custom && <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-white px-4 text-slate-600" onClick={() => void remove(property.id)}>删除房源</button>}</div>
                        : <div className="space-y-2 rounded-xl bg-sky-50 p-3"><p className="text-sm">{names.get(actorId)}走进{property.name}，看了看{property.area}的街景和屋内的布置。{property.description}要把这里变成自己的家，需要用所选付款方式支付 {money(property.priceCents)}。</p><div className="flex gap-2"><button type="button" disabled={busy} className="min-h-11 rounded-lg bg-sky-700 px-4 text-white disabled:opacity-50" onClick={() => void purchase(property.id)}>{actorId === 'player' ? '确认购买' : '让角色决定买下'}</button><button type="button" className="min-h-11 rounded-lg bg-white px-4" onClick={() => { setViewingId(null); setDecision(null); }}>再看看</button></div></div>}
                </article>)}
            </section>
            {decisions.length > 0 && <section className="space-y-3" aria-label="角色购房决定">
                <h2 className="text-sm font-semibold text-slate-700">角色购房决定</h2>
                {decisions.map(item => {
                    const result = results.find(entry => entry.commandId === item.commandId);
                    const property = rows.find(row => row.property.id === item.propertyId)?.property;
                    return <article key={item.eventId} className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-2"><strong>{names.get(item.characterId) ?? '角色'}</strong><span className="shrink-0 text-xs text-slate-600">{decisionStatus[item.status]}</span></div>
                        <p className="text-sm text-slate-700">{property ? `${property.city} · ${property.area} · ${property.name}` : item.propertyId}</p>
                        {result && <p className="text-sm text-sky-900">{result.narrative}</p>}
                        {item.error && item.status !== 'purchased' && <p className="text-sm text-red-700">{item.error}</p>}
                        {item.status !== 'purchased' && <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-sky-100 px-4 text-sky-900 disabled:opacity-50" onClick={() => void retry(item.eventId)}>{busy ? '处理中…' : '重试同一事件'}</button>}
                    </article>;
                })}
            </section>}
        </div>
    </main>;
}
