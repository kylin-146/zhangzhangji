import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import { openDB } from '../utils/db';
import { createEconomy, createIndexedDbEconomyStore, parseAmountCents } from '../utils/xiaoshoujiEconomy';
import type { EconomyChannel, EconomyEvent, EconomyOwner, WalletPosting } from '../utils/xiaoshoujiEconomy';
import { trackEvent } from '../utils/analytics';
import { syncEconomyGiftEvent } from '../utils/xiaoshoujiEconomy/memoryBridge';
import WalletCards from './WalletCards';

const channels: { id: EconomyChannel; name: string }[] = [
    { id: 'wechat', name: '微信' }, { id: 'alipay', name: '支付宝' }, { id: 'bank', name: '银行卡' },
];
const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;
const eventNames: Record<EconomyEvent['type'], string> = {
    'balance-opened': '设置初始余额', 'transfer-posted': '账户划转', 'gift-sent': '转赠',
    'order-funded': '订单付款', 'order-settled': '确认收货', 'property-purchased': '购买房产',
    'card-issued': '发起卡授权', 'card-accepted': '接受卡授权', 'card-revoked': '撤销卡授权',
};
const player: EconomyOwner = { kind: 'player' };
const ownerKey = (owner: EconomyOwner) => owner.kind === 'player' ? 'player' : owner.characterId;
const ownerFromKey = (key: string): EconomyOwner => key === 'player' ? player : { kind: 'character', characterId: key };
const isWalletPosting = (posting: EconomyEvent['postings'][number]): posting is WalletPosting => posting.kind === 'wallet';

export default function WalletApp() {
    const { closeApp, characters } = useOS();
    const economy = useMemo(() => createEconomy(createIndexedDbEconomyStore(openDB)), []);
    const [ownerId, setOwnerId] = useState('player');
    const selectedOwner = useRef(ownerId);
    selectedOwner.current = ownerId;
    const [targetId, setTargetId] = useState('player');
    const [from, setFrom] = useState<EconomyChannel>('alipay');
    const [to, setTo] = useState<EconomyChannel>('wechat');
    const [amount, setAmount] = useState('');
    const [mode, setMode] = useState<'open' | 'transfer' | 'gift'>('transfer');
    const [balances, setBalances] = useState<Record<EconomyChannel, number>>({ wechat: 0, alipay: 0, bank: 0 });
    const [events, setEvents] = useState<EconomyEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const names = useMemo(() => new Map([['player', '我'], ...characters.map(c => [c.id, c.name] as const)]), [characters]);
    const owner = ownerFromKey(ownerId);

    const refresh = useCallback(async () => {
        const nextBalances = await economy.getBalances(ownerFromKey(ownerId));
        const nextEvents: EconomyEvent[] = [];
        let afterSequence = 0;
        while (true) {
            const page = await economy.listEvents({ afterSequence, limit: 500 });
            nextEvents.push(...page);
            if (page.length < 500) break;
            afterSequence = page[page.length - 1].sequence;
        }
        if (selectedOwner.current === ownerId) {
            setBalances(nextBalances);
            setEvents(nextEvents.filter(event => event.postings.some(posting =>
                isWalletPosting(posting) && ownerKey(posting.account.owner) === ownerId)).reverse().slice(0, 40));
        }
    }, [economy, ownerId]);

    useEffect(() => {
        let live = true;
        setLoading(true);
        setError('');
        void refresh().catch(err => { if (live) setError(err instanceof Error ? err.message : '钱包读取失败'); })
            .finally(() => { if (live) setLoading(false); });
        return () => { live = false; };
    }, [refresh]);

    async function submit() {
        if (busyRef.current) return;
        setError(''); setNotice('');
        const amountCents = parseAmountCents(amount);
        if (amountCents === null || amountCents < (mode === 'open' ? 0 : 1)) {
            setError('请输入有效金额，最多两位小数'); return;
        }
        const recipientId = targetId === ownerId ? [...names.keys()].find(id => id !== ownerId) : targetId;
        if (mode === 'gift' && (!recipientId || !names.has(recipientId))) {
            setError('请选择另一位收款人'); return;
        }
        if (mode === 'transfer' && from === to) { setError('请选择不同的转入账户'); return; }
        busyRef.current = true; setBusy(true);
        try {
            const common = { commandId: crypto.randomUUID(), at: Date.now() };
            let giftEvent: EconomyEvent | undefined;
            if (mode === 'open') {
                await economy.execute({ ...common, type: 'open-balance', account: { owner, channel: from }, amountCents });
            } else if (mode === 'transfer') {
                await economy.execute({ ...common, type: 'transfer', actor: owner, fromChannel: from,
                    to: { owner, channel: to }, amountCents });
            } else {
                giftEvent = (await economy.execute({ ...common, type: 'send-gift', actor: owner, fromChannel: from,
                    to: { owner: ownerFromKey(recipientId!), channel: to }, amountCents })).event;
            }
            await refresh();
            setAmount(''); setNotice('已记入虚拟账本');
            trackEvent('虚拟钱包操作结果', { 操作: mode, 结果: '成功' });
            if (giftEvent) {
                try { await syncEconomyGiftEvent(giftEvent); }
                catch { setNotice('转赠已记账，角色记忆稍后补齐'); }
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : '账务操作失败');
            trackEvent('虚拟钱包操作结果', { 操作: mode, 结果: '失败' });
        } finally { busyRef.current = false; setBusy(false); }
    }

    return <main className="flex h-full min-h-0 flex-col bg-slate-50 text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4">
            <BackButton onClick={closeApp} className="min-h-12 min-w-12" /><h1 className="text-lg font-semibold">虚拟钱包</h1>
        </header>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
            <p className="text-sm text-slate-600">仅用于模拟手机内的虚拟金额，不涉及真实支付。</p>
            <label className="block text-sm font-medium">查看账户
                <select className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={ownerId} onChange={e => setOwnerId(e.target.value)}>
                    {[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
            </label>
            {loading ? <p>正在读取账本…</p> : <div className="grid grid-cols-3 gap-2">
                {channels.map(channel => <div key={channel.id} className="rounded-xl bg-white p-3 shadow-sm"><div className="text-xs text-slate-600">{channel.name}</div><div className="mt-1 break-all font-semibold">{money(balances[channel.id])}</div></div>)}
            </div>}
            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm" aria-label="钱包操作">
                <div className="flex gap-2">{([['transfer', '账户划转'], ['gift', '转赠'], ['open', '初始余额']] as const).map(([id, label]) =>
                    <button key={id} type="button" aria-pressed={mode === id} className={`min-h-11 flex-1 rounded-lg text-sm ${mode === id ? 'bg-primary text-white' : 'bg-slate-100'}`} onClick={() => { setMode(id); setError(''); }}>{label}</button>)}</div>
                {mode === 'open' && <p className="text-xs text-slate-600">为当前账户设置一次初始金额；已有账务记录的账户不可再次设置。</p>}
                <label className="block text-sm">{mode === 'open' ? '账户' : '转出账户'}
                    <select className="mt-1 min-h-11 w-full rounded-lg border px-3" value={from} onChange={e => setFrom(e.target.value as EconomyChannel)}>{channels.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                </label>
                {mode === 'gift' && <label className="block text-sm">收款人<select className="mt-1 min-h-11 w-full rounded-lg border px-3" value={targetId === ownerId ? ([...names.keys()].find(id => id !== ownerId) ?? '') : targetId} onChange={e => setTargetId(e.target.value)}>{[...names].filter(([id]) => id !== ownerId).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
                {mode !== 'open' && <label className="block text-sm">转入账户<select className="mt-1 min-h-11 w-full rounded-lg border px-3" value={to} onChange={e => setTo(e.target.value as EconomyChannel)}>{channels.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
                <label className="block text-sm">金额（元）<input className="mt-1 min-h-11 w-full rounded-lg border px-3" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" /></label>
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
                <button type="button" disabled={busy || loading} className="min-h-11 w-full rounded-lg bg-primary font-medium text-white disabled:opacity-50" onClick={() => void submit()}>{busy ? '正在记账…' : '确认'}</button>
            </section>
            <section aria-label="最近流水"><h2 className="mb-2 font-semibold">最近流水</h2>
                {events.length === 0 ? <p className="text-sm text-slate-600">暂无流水</p> : <div className="space-y-2">{events.map(event => <div key={event.sequence} className="rounded-xl bg-white p-3 text-sm shadow-sm">
                    <div className="flex justify-between"><span>{eventNames[event.type]}</span><time>{new Date(event.at).toLocaleString()}</time></div>
                    {event.postings.filter(isWalletPosting).filter(p => ownerKey(p.account.owner) === ownerId).map(p => <div key={p.account.channel} className="mt-1 flex justify-between"><span>{channels.find(c => c.id === p.account.channel)?.name}</span><span>{p.deltaCents >= 0 ? '+' : '-'}{money(Math.abs(p.deltaCents))}</span></div>)}
                </div>)}</div>}
            </section>
            <WalletCards economy={economy} currentId={ownerId} names={names} />
        </div>
    </main>;
}
