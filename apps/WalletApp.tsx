import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BackButton from '../components/os/BackButton';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { AppID } from '../types';
import { openDB } from '../utils/db';
import { createEconomy, createIndexedDbEconomyStore, ECONOMY_CHANGED_EVENT, parseAmountCents } from '../utils/xiaoshoujiEconomy';
import type { EconomyChannel, EconomyEvent, EconomyOwner, EconomySavings } from '../utils/xiaoshoujiEconomy';
import { syncEconomyGiftEvent } from '../utils/xiaoshoujiEconomy/memoryBridge';
import { trackEvent } from '../utils/analytics';
import {
    WALLET_CHANNELS,
    WALLET_EVENT_LABELS,
    summarizeWalletEvent,
    walletEventChannels,
    walletEventNote,
    type WalletEventSummary,
} from '../utils/walletView';
import WalletCards from './WalletCards';
import {
    ArrowDown,
    ArrowUp,
    ArrowsLeftRight,
    At,
    CaretDown,
    CaretRight,
    ChartLineUp,
    ChatTeardrop,
    Compass,
    CreditCard,
    Eye,
    EyeSlash,
    Gift,
    House,
    HouseLine,
    MagnifyingGlass,
    PiggyBank,
    Receipt,
    SpinnerGap,
    Storefront,
    UserCircle,
    Wallet,
    WarningCircle,
    X,
} from '@phosphor-icons/react';

type Tab = 'home' | 'wealth' | 'life' | 'me';
type Page = 'bills' | 'transfer' | 'account' | 'cards' | null;
type TransferIntent = 'transfer' | 'recharge' | 'withdraw';
type BillFilter = 'all' | 'income' | 'expense' | 'transfer';

const player: EconomyOwner = { kind: 'player' };
const ownerFromKey = (key: string): EconomyOwner => key === 'player' ? player : { kind: 'character', characterId: key };
const yuan = (cents: number) => `¥${(cents / 100).toFixed(2)}`;
const channelName = (channel: EconomyChannel) => WALLET_CHANNELS.find(item => item.id === channel)?.name ?? channel;
const notifyEconomyChanged = () => window.dispatchEvent(new Event(ECONOMY_CHANGED_EVENT));

function dateKey(value: number): string {
    const date = new Date(value);
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function dayLabel(value: number): string {
    const date = new Date(value);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (dateKey(value) === dateKey(today.getTime())) return '今天';
    if (dateKey(value) === dateKey(yesterday.getTime())) return '昨天';
    return date.toLocaleDateString('zh-CN', { year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric', month: 'long', day: 'numeric' });
}

function timeLabel(value: number): string {
    return new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function dateTimeLabel(value: number): string {
    return new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function EventGlyph({ summary }: { summary: WalletEventSummary }) {
    const type = summary.event.type;
    if (type === 'gift-sent') return <Gift />;
    if (type === 'transfer-posted') return <ArrowsLeftRight />;
    if (type === 'property-purchased') return <House />;
    if (type.startsWith('savings-')) return <PiggyBank />;
    if (type.startsWith('card-')) return <CreditCard />;
    if (type.startsWith('packet-')) return <Gift />;
    if (type === 'balance-opened') return <Wallet />;
    return <Receipt />;
}

function EventIcon({ summary }: { summary: WalletEventSummary }) {
    const color = summary.kind === 'income'
        ? 'bg-emerald-50 text-emerald-600'
        : summary.kind === 'expense'
            ? 'bg-orange-50 text-orange-500'
            : 'bg-blue-50 text-[#1677FF]';
    return <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${color}`}><EventGlyph summary={summary} /></span>;
}

function Amount({ summary, hidden }: { summary: WalletEventSummary; hidden: boolean }) {
    const isIncome = summary.kind === 'income';
    const isTransfer = summary.kind === 'transfer';
    return (
        <span className={`tabular-nums text-sm font-semibold ${isIncome ? 'text-emerald-600' : isTransfer ? 'text-slate-700' : 'text-slate-900'}`}>
            {hidden ? '¥••••' : `${isIncome ? '+' : isTransfer ? '' : '-'}${yuan(summary.amountCents)}`}
        </span>
    );
}

function BillRow({ summary, hidden, onClick, showTime }: { summary: WalletEventSummary; hidden: boolean; onClick: () => void; showTime?: boolean }) {
    const title = WALLET_EVENT_LABELS[summary.event.type];
    const channel = walletEventChannels(summary).join(' · ');
    const note = walletEventNote(summary);
    return (
        <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-50">
            <EventIcon summary={summary} />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-slate-900">{title}</span>
                <span className="mt-0.5 block truncate text-[11px] text-slate-400">{note || channel}{showTime ? ` · ${timeLabel(summary.event.at)}` : ''}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1"><Amount summary={summary} hidden={hidden} /><CaretRight className="text-slate-300" /></span>
        </button>
    );
}

export default function WalletApp() {
    const { closeApp, openApp, characters, addToast } = useOS();
    const economy = useMemo(() => createEconomy(createIndexedDbEconomyStore(openDB)), []);
    const [ownerId, setOwnerId] = useState('player');
    const selectedOwner = useRef(ownerId);
    selectedOwner.current = ownerId;
    const [tab, setTab] = useState<Tab>('home');
    const [page, setPage] = useState<Page>(null);
    const [transferIntent, setTransferIntent] = useState<TransferIntent>('transfer');
    const [transferMode, setTransferMode] = useState<'gift' | 'transfer'>('gift');
    const [targetId, setTargetId] = useState('player');
    const [from, setFrom] = useState<EconomyChannel>('alipay');
    const [to, setTo] = useState<EconomyChannel>('wechat');
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [initialChannel, setInitialChannel] = useState<EconomyChannel>('alipay');
    const [initialAmount, setInitialAmount] = useState('');
    const [savingsAmount, setSavingsAmount] = useState('');
    const [balances, setBalances] = useState<Record<EconomyChannel, number>>({ wechat: 0, alipay: 0, bank: 0 });
    const [savings, setSavings] = useState<EconomySavings | null>(null);
    const [events, setEvents] = useState<EconomyEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [billFilter, setBillFilter] = useState<BillFilter>('all');
    const [billChannel, setBillChannel] = useState<'all' | EconomyChannel>('all');
    const [billMonth, setBillMonth] = useState('all');
    const [billQuery, setBillQuery] = useState('');
    const [detail, setDetail] = useState<WalletEventSummary | null>(null);
    const [hidden, setHidden] = useState(() => {
        try { return localStorage.getItem('wallet-hide-amount-v1') === '1'; } catch { return false; }
    });

    const names = useMemo(() => new Map([['player', '我'], ...characters.map(character => [character.id, character.name] as const)]), [characters]);
    const ownerName = names.get(ownerId) || '我';
    const owner = ownerFromKey(ownerId);

    const refresh = useCallback(async () => {
        const current = ownerFromKey(ownerId);
        let nextSavings = await economy.getSavings(current);
        if (nextSavings.principalCents > 0 && nextSavings.lastDay < Math.floor(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 86400000)) {
            await economy.execute({ type: 'accrue-savings', actor: current, commandId: crypto.randomUUID(), at: Date.now() });
            nextSavings = await economy.getSavings(current);
        }
        const nextBalances = await economy.getBalances(current);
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
            setSavings(nextSavings);
            setEvents(nextEvents.filter(event => summarizeWalletEvent(event, ownerId)).reverse());
        }
    }, [economy, ownerId]);

    useEffect(() => {
        let live = true;
        setLoading(true);
        setError('');
        void refresh().catch(cause => { if (live) setError(cause instanceof Error ? cause.message : '钱包读取失败'); })
            .finally(() => { if (live) setLoading(false); });
        return () => { live = false; };
    }, [refresh]);

    useEffect(() => {
        try { localStorage.setItem('wallet-hide-amount-v1', hidden ? '1' : '0'); } catch { /* 本机存储不可用不影响钱包读取 */ }
    }, [hidden]);

    const summaries = useMemo(() => events.map(event => summarizeWalletEvent(event, ownerId)).filter((item): item is WalletEventSummary => !!item), [events, ownerId]);
    const totalCents = balances.wechat + balances.alipay + balances.bank + (savings?.principalCents ?? 0);
    const thisMonth = new Date();
    const monthlyIncome = summaries.filter(summary => summary.kind === 'income' && new Date(summary.event.at).getMonth() === thisMonth.getMonth() && new Date(summary.event.at).getFullYear() === thisMonth.getFullYear()).reduce((sum, summary) => sum + summary.amountCents, 0);
    const monthlyExpense = summaries.filter(summary => summary.kind === 'expense' && new Date(summary.event.at).getMonth() === thisMonth.getMonth() && new Date(summary.event.at).getFullYear() === thisMonth.getFullYear()).reduce((sum, summary) => sum + summary.amountCents, 0);
    const billMonths = useMemo(() => {
        const months = new Map<string, string>();
        for (const summary of summaries) {
            const date = new Date(summary.event.at);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            if (!months.has(key)) months.set(key, `${date.getFullYear()}年${date.getMonth() + 1}月`);
        }
        return [...months.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    }, [summaries]);
    useEffect(() => { setBillMonth('all'); }, [ownerId]);
    const visibleSummaries = useMemo(() => summaries.filter(summary => {
        if (billFilter === 'income' && summary.kind !== 'income') return false;
        if (billFilter === 'expense' && summary.kind !== 'expense') return false;
        if (billFilter === 'transfer' && summary.kind !== 'transfer') return false;
        if (billChannel !== 'all' && !summary.postings.some(posting => posting.account.channel === billChannel)) return false;
        if (billMonth !== 'all') {
            const date = new Date(summary.event.at);
            if (`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` !== billMonth) return false;
        }
        const query = billQuery.trim().toLowerCase();
        if (!query) return true;
        return [WALLET_EVENT_LABELS[summary.event.type], walletEventNote(summary), ...walletEventChannels(summary)]
            .join(' ').toLowerCase().includes(query);
    }), [summaries, billFilter, billChannel, billMonth, billQuery]);
    const groupedBills = useMemo(() => {
        const groups = new Map<string, WalletEventSummary[]>();
        for (const summary of visibleSummaries) {
            const key = dayLabel(summary.event.at);
            const list = groups.get(key) || [];
            list.push(summary);
            groups.set(key, list);
        }
        return [...groups.entries()];
    }, [visibleSummaries]);
    const recipients = useMemo(() => [...names].filter(([id]) => id !== ownerId), [names, ownerId]);
    const selectedRecipient = recipients.some(([id]) => id === targetId) ? targetId : (recipients[0]?.[0] ?? '');
    const pageTitle = page === 'bills' ? '账单' : page === 'account' ? '账户管理' : page === 'cards' ? '卡包' : transferIntent === 'recharge' ? '充值' : transferIntent === 'withdraw' ? '提现' : '转账';

    useLocalBackHandler(() => {
        if (detail) { setDetail(null); return true; }
        if (page) { setPage(null); return true; }
        if (tab !== 'home') { setTab('home'); return true; }
        closeApp();
        return true;
    }, 30, true);

    const hide = (cents: number) => hidden ? '••••••' : yuan(cents);

    function openTransfer(intent: TransferIntent) {
        setError(''); setNotice(''); setAmount(''); setNote('');
        setTransferIntent(intent);
        if (intent === 'recharge') { setTransferMode('transfer'); setFrom('bank'); setTo('alipay'); }
        else if (intent === 'withdraw') { setTransferMode('transfer'); setFrom('alipay'); setTo('bank'); }
        else { setTransferMode('gift'); setFrom('alipay'); setTo('wechat'); }
        setPage('transfer');
    }

    async function submitSavings(direction: 'deposit' | 'withdraw') {
        if (busyRef.current) return;
        const amountCents = parseAmountCents(savingsAmount);
        if (amountCents === null || amountCents < 1) { setError('请输入有效金额，最多两位小数'); return; }
        busyRef.current = true; setBusy(true); setError(''); setNotice('');
        try {
            await economy.execute({ type: direction === 'deposit' ? 'deposit-savings' : 'withdraw-savings', actor: owner, amountCents, commandId: crypto.randomUUID(), at: Date.now() });
            await refresh(); notifyEconomyChanged(); setSavingsAmount(''); setNotice(direction === 'deposit' ? '已转入余额宝' : '已转回支付宝');
            trackEvent('虚拟钱包余额宝操作结果', { 操作: direction, 结果: '成功' });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '余额宝操作失败');
            trackEvent('虚拟钱包余额宝操作结果', { 操作: direction, 结果: '失败' });
        } finally { busyRef.current = false; setBusy(false); }
    }

    async function submitInitial() {
        if (busyRef.current) return;
        const amountCents = parseAmountCents(initialAmount);
        if (amountCents === null || amountCents < 0) { setError('请输入有效金额，最多两位小数'); return; }
        busyRef.current = true; setBusy(true); setError(''); setNotice('');
        try {
            await economy.execute({ type: 'open-balance', account: { owner, channel: initialChannel }, amountCents, commandId: crypto.randomUUID(), at: Date.now() });
            await refresh(); notifyEconomyChanged(); setInitialAmount(''); setNotice('初始余额已保存');
            addToast('初始余额已保存', 'success');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '设置初始余额失败'); }
        finally { busyRef.current = false; setBusy(false); }
    }

    async function submitTransfer() {
        if (busyRef.current) return;
        setError(''); setNotice('');
        const amountCents = parseAmountCents(amount);
        if (amountCents === null || amountCents < 1) { setError('请输入有效金额，最多两位小数'); return; }
        if (transferMode === 'gift') {
            if (!selectedRecipient) { setError('请选择收款人'); return; }
        } else if (from === to) { setError('请选择不同的转出和转入账户'); return; }
        busyRef.current = true; setBusy(true);
        try {
            const common = { commandId: crypto.randomUUID(), at: Date.now() };
            let giftEvent: EconomyEvent | undefined;
            if (transferMode === 'transfer') {
                await economy.execute({ ...common, type: 'transfer', actor: owner, fromChannel: from, to: { owner, channel: to }, amountCents });
            } else {
                giftEvent = (await economy.execute({ ...common, type: 'send-gift', actor: owner, fromChannel: from,
                    to: { owner: ownerFromKey(selectedRecipient), channel: to }, amountCents, note: note.trim() || undefined })).event;
            }
            await refresh();
            notifyEconomyChanged();
            setAmount(''); setNote('');
            trackEvent('虚拟钱包操作结果', { 操作: transferMode === 'gift' ? '转账' : transferIntent, 结果: '成功' });
            if (giftEvent) {
                try { await syncEconomyGiftEvent(giftEvent); }
                catch { addToast('转账已记账，角色记忆稍后补齐', 'info'); }
            }
            addToast(
                transferMode === 'gift' ? '转账成功' : transferIntent === 'recharge' ? '充值成功' : transferIntent === 'withdraw' ? '提现成功' : '账户互转成功',
                'success',
            );
            setPage(null);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '账务操作失败');
            trackEvent('虚拟钱包操作结果', { 操作: transferMode === 'gift' ? '转账' : transferIntent, 结果: '失败' });
        } finally { busyRef.current = false; setBusy(false); }
    }

    function renderHeader() {
        if (page) {
            return <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3">
                <BackButton onClick={() => { setPage(null); setError(''); setNotice(''); }} className="min-h-12 min-w-10" />
                <h1 className="text-lg font-semibold">{pageTitle}</h1>
            </header>;
        }
        if (tab === 'home') {
            return <header className="shrink-0 bg-[linear-gradient(150deg,#1677FF_0%,#3D8FFF_100%)] px-4 pb-5 pt-3 text-white">
                <div className="flex items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/20 text-sm font-semibold">{ownerName.slice(0, 1)}</span>
                        <span className="relative min-w-0">
                            <select aria-label="当前账户" value={ownerId} onChange={event => setOwnerId(event.target.value)} className="max-w-[9.5rem] appearance-none truncate bg-transparent pr-5 text-[15px] font-semibold text-white focus:outline-none">
                                {[...names].map(([id, name]) => <option key={id} value={id} className="text-slate-900">{name}</option>)}
                            </select>
                            <CaretDown className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-white/80" size={14} />
                        </span>
                    </div>
                    <button type="button" aria-label="搜索账单" onClick={() => setPage('bills')} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 active:bg-white/25"><MagnifyingGlass size={21} /></button>
                    <button type="button" aria-label={hidden ? '显示金额' : '隐藏金额'} onClick={() => setHidden(value => !value)} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 active:bg-white/25">{hidden ? <EyeSlash size={21} /> : <Eye size={21} />}</button>
                </div>
                <div className="mt-5">
                    <p className="text-xs text-white/70">支付宝 · 总资产（元）</p>
                    <p className="mt-1 text-[34px] font-semibold leading-none tracking-tight tabular-nums">{hide(totalCents)}</p>
                    <p className="mt-2 text-xs text-white/70">余额宝累计收益 {hide(savings?.earnedCents ?? 0)}</p>
                </div>
                <div className="mt-4 flex gap-2">
                    {WALLET_CHANNELS.map(channel => <div key={channel.id} className="min-w-0 flex-1 rounded-xl bg-white/13 px-2.5 py-2 backdrop-blur-sm">
                        <p className="text-[10px] text-white/70">{channel.name}</p>
                        <p className="mt-0.5 truncate text-xs font-semibold tabular-nums">{hide(balances[channel.id])}</p>
                    </div>)}
                </div>
            </header>;
        }
        return <header className="shrink-0 bg-[linear-gradient(150deg,#1677FF_0%,#3D8FFF_100%)] px-4 pb-5 pt-3 text-white">
            <div className="flex items-center justify-between">
                <div>
                    <p className="text-[11px] text-white/70">{tab === 'wealth' ? '财富中心' : tab === 'life' ? '生活服务' : '我的账户'}</p>
                    <h1 className="mt-1 text-xl font-semibold">{tab === 'wealth' ? '理财' : tab === 'life' ? '生活' : '我的'}</h1>
                </div>
                <label className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1.5 text-sm">
                    <select aria-label="当前账户" value={ownerId} onChange={event => setOwnerId(event.target.value)} className="max-w-[8.5rem] appearance-none bg-transparent font-medium text-white focus:outline-none">
                        {[...names].map(([id, name]) => <option key={id} value={id} className="text-slate-900">{name}</option>)}
                    </select>
                    <CaretDown size={13} />
                </label>
            </div>
            {tab === 'wealth' && <div className="mt-5 flex items-end justify-between rounded-2xl bg-white/12 px-4 py-3">
                <div><p className="text-[11px] text-white/70">余额宝存款</p><p className="mt-1 text-2xl font-semibold tabular-nums">{hide(savings?.principalCents ?? 0)}</p></div>
                <div className="text-right"><p className="text-[11px] text-white/70">累计收益</p><p className="mt-1 text-sm font-semibold tabular-nums">{hide(savings?.earnedCents ?? 0)}</p></div>
            </div>}
        </header>;
    }

    const quickActions = [
        { label: '转账', icon: <ArrowsLeftRight size={22} />, onClick: () => openTransfer('transfer') },
        { label: '充值', icon: <ArrowDown size={22} />, onClick: () => openTransfer('recharge') },
        { label: '提现', icon: <ArrowUp size={22} />, onClick: () => openTransfer('withdraw') },
        { label: '余额宝', icon: <PiggyBank size={22} />, onClick: () => setTab('wealth') },
        { label: '卡包', icon: <CreditCard size={22} />, onClick: () => setPage('cards') },
        { label: '账单', icon: <Receipt size={22} />, onClick: () => setPage('bills') },
        { label: '账户管理', icon: <Wallet size={22} />, onClick: () => setPage('account') },
    ];

    function renderHome() {
        return <div className="space-y-4 px-4 pb-6 pt-4">
            <section className="rounded-2xl bg-white p-3 shadow-sm" aria-label="常用功能">
                <div className="grid grid-cols-4 gap-y-4">
                    {quickActions.map(action => <button key={action.label} type="button" onClick={action.onClick} aria-label={action.label} className="flex flex-col items-center gap-2 rounded-xl py-1 text-xs font-medium text-slate-700 active:bg-slate-50">
                        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#EAF3FF] text-[#1677FF]">{action.icon}</span>
                        {action.label}
                    </button>)}
                    {quickActions.length % 4 !== 0 && <div aria-hidden="true" />}
                </div>
            </section>
            <section className="overflow-hidden rounded-2xl bg-white shadow-sm" aria-label="最近账单">
                <div className="flex items-center justify-between px-4 pb-2 pt-4">
                    <h2 className="font-semibold">最近账单</h2>
                    <button type="button" onClick={() => setPage('bills')} className="flex items-center text-xs text-slate-500">全部账单 <CaretRight size={15} /></button>
                </div>
                {summaries.length === 0 ? <p className="px-4 pb-5 pt-2 text-sm text-slate-400">暂无账单</p> : <div className="divide-y divide-slate-100">
                    {summaries.slice(0, 3).map(summary => <BillRow key={summary.event.sequence} summary={summary} hidden={hidden} onClick={() => setDetail(summary)} />)}
                </div>}
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="余额宝概览">
                <button type="button" onClick={() => setTab('wealth')} className="flex w-full items-center gap-3 text-left">
                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-50 text-amber-500"><PiggyBank size={23} /></span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">余额宝</span><span className="mt-1 block text-xs text-slate-400">虚拟年化 2% · 收益每日计入</span></span>
                    <span className="text-right"><span className="block text-sm font-semibold tabular-nums">{hide(savings?.principalCents ?? 0)}</span><CaretRight className="ml-auto text-slate-300" size={16} /></span>
                </button>
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="本月收支">
                <h2 className="font-semibold">本月收支</h2>
                <div className="mt-3 grid grid-cols-2 gap-3">
                    <div><p className="text-xs text-slate-400">收入</p><p className="mt-1 text-lg font-semibold tabular-nums text-emerald-600">{hide(monthlyIncome)}</p></div>
                    <div><p className="text-xs text-slate-400">支出</p><p className="mt-1 text-lg font-semibold tabular-nums text-orange-500">{hide(monthlyExpense)}</p></div>
                </div>
            </section>
        </div>;
    }

    function renderBills() {
        const filters: { id: BillFilter; label: string }[] = [{ id: 'all', label: '全部' }, { id: 'income', label: '收入' }, { id: 'expense', label: '支出' }, { id: 'transfer', label: '转账' }];
        return <div className="min-h-0 flex-1 overflow-y-auto pb-6" data-wallet-page="bills">
            <div className="bg-white px-4 pb-4 pt-3">
                <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2">
                    <MagnifyingGlass size={18} className="text-slate-400" />
                    <input value={billQuery} onChange={event => setBillQuery(event.target.value)} placeholder="搜索账单" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400" />
                    {billQuery && <button type="button" aria-label="清空搜索" onClick={() => setBillQuery('')}><X size={17} className="text-slate-400" /></button>}
                </div>
                <div className="mt-3 flex gap-2">{filters.map(filter => <button key={filter.id} type="button" onClick={() => setBillFilter(filter.id)} className={`rounded-full px-4 py-1.5 text-xs ${billFilter === filter.id ? 'bg-[#1677FF] text-white' : 'bg-slate-100 text-slate-600'}`}>{filter.label}</button>)}</div>
                <div className="mt-2 flex gap-2">
                    <select aria-label="筛选账单渠道" value={billChannel} onChange={event => setBillChannel(event.target.value as 'all' | EconomyChannel)} className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600">
                        <option value="all">全部渠道</option>
                        {WALLET_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                    <select aria-label="筛选账单月份" value={billMonth} onChange={event => setBillMonth(event.target.value)} className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600">
                        <option value="all">全部月份</option>
                        {billMonths.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </div>
            </div>
            {loading ? <p className="px-4 py-6 text-sm text-slate-500">正在读取账单…</p> : groupedBills.length === 0 ? <div className="px-4 py-10 text-center"><Receipt size={38} className="mx-auto text-slate-300" /><p className="mt-3 text-sm text-slate-400">没有符合条件的账单</p></div> : <div className="space-y-3 px-4 pt-3">
                {groupedBills.map(([day, items]) => <section key={day} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                    <h2 className="px-4 pb-1 pt-3 text-xs text-slate-400">{day}</h2>
                    <div className="divide-y divide-slate-100">{items.map(summary => <BillRow key={summary.event.sequence} summary={summary} hidden={hidden} onClick={() => setDetail(summary)} showTime />)}</div>
                </section>)}
            </div>}
        </div>;
    }

    function renderTransfer() {
        const accountTransferOnly = transferIntent !== 'transfer';
        return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4" data-wallet-page="transfer">
            {!accountTransferOnly && <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="转账方式">
                <button type="button" aria-pressed={transferMode === 'gift'} onClick={() => setTransferMode('gift')} className={`rounded-lg py-2 text-sm ${transferMode === 'gift' ? 'bg-white font-semibold text-[#1677FF] shadow-sm' : 'text-slate-500'}`}>转给角色</button>
                <button type="button" aria-pressed={transferMode === 'transfer'} onClick={() => setTransferMode('transfer')} className={`rounded-lg py-2 text-sm ${transferMode === 'transfer' ? 'bg-white font-semibold text-[#1677FF] shadow-sm' : 'text-slate-500'}`}>账户互转</button>
            </div>}
            <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
                {transferMode === 'gift' ? <>
                    <label className="block text-sm text-slate-600">收款人
                        <select value={selectedRecipient} onChange={event => setTargetId(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">
                            {recipients.length === 0 ? <option value="">暂无其他角色</option> : recipients.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                        </select>
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                        <label className="block text-sm text-slate-600">转出账户
                            <select value={from} onChange={event => setFrom(event.target.value as EconomyChannel)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{WALLET_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                        </label>
                        <label className="block text-sm text-slate-600">到账账户
                            <select value={to} onChange={event => setTo(event.target.value as EconomyChannel)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{WALLET_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                        </label>
                    </div>
                </> : <div className="grid grid-cols-2 gap-3">
                    <label className="block text-sm text-slate-600">转出账户
                        <select value={from} onChange={event => setFrom(event.target.value as EconomyChannel)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{WALLET_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                    </label>
                    <label className="block text-sm text-slate-600">转入账户
                        <select value={to} onChange={event => setTo(event.target.value as EconomyChannel)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{WALLET_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                    </label>
                </div>}
                <label className="block text-sm text-slate-600">金额（元）
                    <input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-lg font-semibold tabular-nums text-slate-900 outline-none focus:border-[#1677FF]" />
                </label>
                <div className="flex gap-2">{['10', '50', '100', '500'].map(value => <button key={value} type="button" onClick={() => setAmount(value)} className="flex-1 rounded-lg bg-slate-100 py-1.5 text-xs text-slate-600 active:bg-slate-200">¥{value}</button>)}</div>
                <label className="block text-sm text-slate-600">备注（可选）
                    <input value={note} onChange={event => setNote(event.target.value)} maxLength={80} placeholder={transferMode === 'gift' ? '转账备注' : '例如：转到支付宝日常使用'} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900" />
                </label>
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-500">
                    {transferMode === 'gift' ? `从${channelName(from)}转出，记入${names.get(selectedRecipient) ?? '对方'}的${channelName(to)}账户。` : transferIntent === 'recharge' ? '把银行卡余额转到支付宝账户，方便日常使用。' : transferIntent === 'withdraw' ? '把支付宝余额转到银行卡账户。' : '在自己的三类账户之间划转，不会产生外部收支。'}
                </div>
                {error && <p role="alert" className="flex items-start gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"><WarningCircle size={18} className="mt-0.5 shrink-0" />{error}</p>}
                {notice && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
                <button type="button" disabled={busy || loading || (transferMode === 'gift' && !selectedRecipient)} onClick={() => void submitTransfer()} className="min-h-12 w-full rounded-2xl bg-[#1677FF] font-semibold text-white disabled:opacity-50">{busy ? '正在记账…' : transferIntent === 'recharge' && transferMode === 'transfer' ? '确认充值' : transferIntent === 'withdraw' && transferMode === 'transfer' ? '确认提现' : transferMode === 'gift' ? '确认转账' : '确认互转'}</button>
            </section>
        </div>;
    }

    function renderAccount() {
        return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4" data-wallet-page="account">
            <p className="mb-4 text-sm leading-6 text-slate-500">初始余额只在第一次设置时写入；已经产生账务记录的账户不能重复设置。充值、提现和账户互转请从首页快捷入口进入。</p>
            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="font-semibold">当前账户余额</h2>
                <div className="grid grid-cols-3 gap-2">{WALLET_CHANNELS.map(channel => <div key={channel.id} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-400">{channel.name}</p><p className="mt-1 break-all text-sm font-semibold tabular-nums">{hide(balances[channel.id])}</p></div>)}</div>
            </section>
            <section className="mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="font-semibold">设置初始余额</h2>
                <label className="block text-sm text-slate-600">账户
                    <select value={initialChannel} onChange={event => setInitialChannel(event.target.value as EconomyChannel)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900">{WALLET_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                </label>
                <label className="block text-sm text-slate-600">金额（元）
                    <input inputMode="decimal" value={initialAmount} onChange={event => setInitialAmount(event.target.value)} placeholder="0.00" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900" />
                </label>
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
                <button type="button" disabled={busy || loading} onClick={() => void submitInitial()} className="min-h-11 w-full rounded-xl bg-[#1677FF] font-medium text-white disabled:opacity-50">{busy ? '正在保存…' : '保存初始余额'}</button>
            </section>
        </div>;
    }

    function renderCards() {
        return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4" data-wallet-page="cards"><div className="rounded-2xl bg-white p-4 shadow-sm"><WalletCards economy={economy} currentId={ownerId} names={names} /></div></div>;
    }

    function renderWealth() {
        return <div className="space-y-4 px-4 pb-6 pt-4" data-wallet-page="wealth">
            <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="余额宝">
                <div className="flex items-center justify-between"><h2 className="font-semibold">余额宝</h2><span className="text-xs text-slate-400">虚拟年化 2%</span></div>
                <div className="mt-3 flex items-end justify-between border-b border-slate-100 pb-3"><div><p className="text-xs text-slate-400">存款余额</p><p className="mt-1 text-2xl font-semibold tabular-nums">{hide(savings?.principalCents ?? 0)}</p></div><div className="text-right"><p className="text-xs text-slate-400">累计收益</p><p className="mt-1 font-medium tabular-nums text-[#1677FF]">{hide(savings?.earnedCents ?? 0)}</p></div></div>
                <label className="mt-3 block text-sm text-slate-600">金额（元）
                    <input inputMode="decimal" value={savingsAmount} onChange={event => setSavingsAmount(event.target.value)} placeholder="0.00" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-900" />
                </label>
                <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" disabled={busy || loading} className="min-h-11 rounded-xl bg-[#1677FF] text-sm font-semibold text-white disabled:opacity-50" onClick={() => void submitSavings('deposit')}>支付宝转入</button><button type="button" disabled={busy || loading} className="min-h-11 rounded-xl bg-slate-100 text-sm text-slate-700 disabled:opacity-50" onClick={() => void submitSavings('withdraw')}>转回支付宝</button></div>
                {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
                {notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="本月收支">
                <h2 className="font-semibold">本月收支</h2>
                <p className="mt-1 text-xs text-slate-400">{new Date().getFullYear()} 年 {thisMonth.getMonth() + 1} 月 · 当前账户</p>
                <div className="mt-4 grid grid-cols-2 gap-3"><div><p className="text-xs text-slate-400">收入</p><p className="mt-1 text-xl font-semibold tabular-nums text-emerald-600">{hide(monthlyIncome)}</p></div><div><p className="text-xs text-slate-400">支出</p><p className="mt-1 text-xl font-semibold tabular-nums text-orange-500">{hide(monthlyExpense)}</p></div></div>
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm" aria-label="理财说明">
                <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-50 text-amber-500"><ChartLineUp size={21} /></span><div><h2 className="font-semibold">余额宝说明</h2><p className="mt-1 text-xs leading-5 text-slate-400">当前仅支持余额宝这一种理财；收益按虚拟年化 2% 计算，每日打开钱包时结算并计入本金。</p></div></div>
            </section>
        </div>;
    }

    function renderLife() {
        const services = [
            { id: AppID.Secondhand, label: '二手商店', description: '闲置交易与订单', icon: <Storefront size={23} />, color: 'bg-orange-50 text-orange-500' },
            { id: AppID.CityHousing, label: '58同城', description: '工作、房子与公司', icon: <HouseLine size={23} />, color: 'bg-orange-50 text-orange-500' },
            { id: AppID.Bank, label: '存钱罐', description: '记账与预算', icon: <PiggyBank size={23} />, color: 'bg-emerald-50 text-emerald-500' },
            { id: AppID.WeChat, label: '微信', description: '好友与群聊', icon: <ChatTeardrop size={23} />, color: 'bg-green-50 text-green-500' },
            { id: AppID.FriendFeed, label: '微博', description: '好友圈动态', icon: <At size={23} />, color: 'bg-red-50 text-red-400' },
            { id: AppID.XiaoshoujiLive, label: '哔哩哔哩', description: '视频与直播', icon: <Compass size={23} />, color: 'bg-pink-50 text-pink-500' },
        ];
        return <div className="space-y-4 px-4 pb-6 pt-4" data-wallet-page="life">
            <section className="rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="font-semibold">生活服务</h2>
                <p className="mt-1 text-xs text-slate-400">这里的入口直接打开手机里的对应 App，所有消费仍记入当前虚拟账户。</p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                    {services.map(service => <button key={service.label} type="button" onClick={() => openApp(service.id)} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left active:bg-slate-100">
                        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${service.color}`}>{service.icon}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-800">{service.label}</span><span className="mt-1 block truncate text-[11px] text-slate-400">{service.description}</span></span>
                    </button>)}
                </div>
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm"><h2 className="font-semibold">校园与创作</h2><div className="mt-3 space-y-1">
                {[{ id: AppID.Fanworks, label: '同人创作', description: '看作品、投稿与评论' }, { id: AppID.Forum, label: '论坛', description: '逛帖子与发帖' }, { id: AppID.LifeRecord, label: '生活记录', description: '饮食、锻炼、记账与日常' }].map(item => <button key={item.label} type="button" onClick={() => openApp(item.id)} className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left active:bg-slate-50"><span className="grid h-8 w-8 place-items-center rounded-xl bg-slate-100 text-slate-500"><CaretRight size={17} /></span><span className="min-w-0 flex-1"><span className="block text-sm text-slate-700">{item.label}</span><span className="text-[11px] text-slate-400">{item.description}</span></span><CaretRight className="text-slate-300" /></button>)}
            </div></section>
        </div>;
    }

    function renderMe() {
        return <div className="space-y-4 px-4 pb-6 pt-4" data-wallet-page="me">
            <section className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#EAF3FF] text-[#1677FF]"><UserCircle size={34} /></span>
                <div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold">{ownerName}</h2><p className="mt-1 text-xs text-slate-400">当前虚拟账户 · 余额 {hide(totalCents)}</p></div>
            </section>
            <section className="overflow-hidden rounded-2xl bg-white shadow-sm">
                {[
                    { label: '卡包', description: '亲属卡与双人卡', icon: <CreditCard size={21} />, onClick: () => setPage('cards') },
                    { label: '全部账单', description: '全部收入、支出和转账', icon: <Receipt size={21} />, onClick: () => setPage('bills') },
                    { label: '余额宝', description: '存款与收益明细', icon: <PiggyBank size={21} />, onClick: () => setTab('wealth') },
                    { label: '账户管理', description: '初始余额与三类账户', icon: <Wallet size={21} />, onClick: () => setPage('account') },
                ].map(item => <button key={item.label} type="button" onClick={item.onClick} className="flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-b-0 active:bg-slate-50"><span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-500">{item.icon}</span><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{item.label}</span><span className="mt-0.5 block text-[11px] text-slate-400">{item.description}</span></span><CaretRight className="text-slate-300" /></button>)}
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm">
                <button type="button" onClick={() => setHidden(value => !value)} className="flex w-full items-center justify-between text-left"><span className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-500">{hidden ? <EyeSlash size={21} /> : <Eye size={21} />}</span><span><span className="block text-sm font-medium">隐藏金额</span><span className="text-[11px] text-slate-400">首页与账单不显示具体数字</span></span></span><span className={`h-6 w-11 rounded-full p-0.5 transition ${hidden ? 'bg-[#1677FF]' : 'bg-slate-200'}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition ${hidden ? 'translate-x-5' : ''}`} /></span></button>
            </section>
            <p className="px-1 text-xs leading-5 text-slate-400">支付宝（虚拟钱包）仅用于手机内的模拟金额，不涉及真实支付；所有操作都会记入本地账本，可在账单中查看。</p>
        </div>;
    }

    function renderTabs() {
        if (tab === 'home') return renderHome();
        if (tab === 'wealth') return renderWealth();
        if (tab === 'life') return renderLife();
        return renderMe();
    }

    const navItems: { id: Tab; label: string; icon: React.ReactNode }[] = [
        { id: 'home', label: '首页', icon: <House size={23} /> },
        { id: 'wealth', label: '理财', icon: <ChartLineUp size={23} /> },
        { id: 'life', label: '生活', icon: <Compass size={23} /> },
        { id: 'me', label: '我的', icon: <UserCircle size={23} /> },
    ];

    return <main className="flex h-full min-h-0 flex-col bg-[#F5F6F8] text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        {renderHeader()}
        {loading && !page ? <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-400"><SpinnerGap className="animate-spin" size={20} />正在读取账本…</div> : page === 'bills' ? renderBills() : page === 'transfer' ? renderTransfer() : page === 'account' ? renderAccount() : page === 'cards' ? renderCards() : <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto w-full max-w-3xl">{renderTabs()}</div></div>}
        {error && !page && <div className="mx-4 mb-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{error}</div>}
        {!page && <nav className="grid shrink-0 grid-cols-4 border-t border-slate-200 bg-white/95 px-2 pb-1 pt-1" aria-label="钱包主导航">
            {navItems.map(item => <button key={item.id} type="button" aria-current={tab === item.id ? 'page' : undefined} onClick={() => setTab(item.id)} className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] ${tab === item.id ? 'font-semibold text-[#1677FF]' : 'text-slate-400'}`}>{item.icon}{item.label}</button>)}
        </nav>}
        {detail && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/35 p-0" role="dialog" aria-modal="true" aria-label="账单详情" onClick={() => setDetail(null)}>
            <div className="w-full max-w-lg rounded-t-[28px] bg-white px-5 pb-8 pt-5 shadow-2xl" onClick={event => event.stopPropagation()}>
                <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{WALLET_EVENT_LABELS[detail.event.type]}</h2><button type="button" aria-label="关闭账单详情" onClick={() => setDetail(null)} className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-500"><X size={18} /></button></div>
                <div className="mt-4 flex items-center gap-3"><EventIcon summary={detail} /><div><p className="text-2xl font-semibold tabular-nums">{detail.kind === 'income' ? '+' : detail.kind === 'transfer' ? '' : '-'}{hide(detail.amountCents)}</p><p className="mt-1 text-xs text-slate-400">{dateTimeLabel(detail.event.at)}</p></div></div>
                <dl className="mt-5 space-y-3 rounded-2xl bg-slate-50 p-4 text-sm">
                    <div className="flex justify-between gap-4"><dt className="text-slate-400">账户</dt><dd className="text-right text-slate-700">{walletEventChannels(detail).join(' / ') || '—'}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-400">类型</dt><dd className="text-right text-slate-700">{detail.kind === 'income' ? '收入' : detail.kind === 'expense' ? '支出' : '转账'}</dd></div>
                    {walletEventNote(detail) && <div className="flex justify-between gap-4"><dt className="shrink-0 text-slate-400">备注</dt><dd className="break-all text-right text-slate-700">{walletEventNote(detail)}</dd></div>}
                    <div className="flex justify-between gap-4"><dt className="text-slate-400">流水号</dt><dd className="text-right text-[11px] text-slate-500">#{detail.event.sequence}</dd></div>
                </dl>
                <div className="mt-4 space-y-1 rounded-2xl border border-slate-100 p-4 text-xs text-slate-500">{detail.postings.map((posting, index) => <div key={`${posting.account.channel}-${index}`} className="flex justify-between"><span>{channelName(posting.account.channel)}</span><span className="tabular-nums">{posting.deltaCents >= 0 ? '+' : '-'}{yuan(Math.abs(posting.deltaCents))}</span></div>)}</div>
            </div>
        </div>}
    </main>;
}
