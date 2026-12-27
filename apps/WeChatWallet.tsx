import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowsLeftRight, CaretRight, Gift, Receipt, WarningCircle } from '@phosphor-icons/react';
import BackButton from '../components/os/BackButton';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { openDB } from '../utils/db';
import {
    createEconomy, createIndexedDbEconomyStore, ECONOMY_CHANGED_EVENT, parseAmountCents,
    type EconomyEvent, type EconomyOwner,
} from '../utils/xiaoshoujiEconomy';
import {
    formatWeChatWalletBalance, formatWeChatWalletSignedAmount, listWeChatWalletMovements,
} from '../utils/wechatWalletView';

type WalletPanel = 'recharge' | 'withdraw' | 'fund' | 'faq' | null;
type WalletScreen = 'overview' | 'details';

const player: EconomyOwner = { kind: 'player' };

function movementTime(at: number): string {
    const date = new Date(at);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function MovementGlyph({ category }: { category: 'transfer' | 'packet' | 'other' }) {
    if (category === 'packet') return <Gift size={20} weight="regular" />;
    if (category === 'transfer') return <ArrowsLeftRight size={20} weight="regular" />;
    return <Receipt size={20} weight="regular" />;
}

/** 「我 → 服务」打开的独立微信零钱，只读取玩家自己的 wechat 账户。 */
export default function WeChatWallet({ onBack }: { onBack: () => void }) {
    const { addToast } = useOS();
    const economy = useMemo(() => createEconomy(createIndexedDbEconomyStore(openDB)), []);
    const [balanceCents, setBalanceCents] = useState(0);
    const [movements, setMovements] = useState<ReturnType<typeof listWeChatWalletMovements>>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [screen, setScreen] = useState<WalletScreen>('overview');
    const [panel, setPanel] = useState<WalletPanel>(null);
    const [amount, setAmount] = useState('');
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);

    const refresh = useCallback(async (showLoading = false) => {
        if (showLoading) setLoading(true);
        try {
            const balance = await economy.getBalance({ owner: player, channel: 'wechat' });
            const events: EconomyEvent[] = [];
            let afterSequence = 0;
            while (true) {
                const page = await economy.listEvents({ afterSequence, limit: 500 });
                events.push(...page);
                if (page.length < 500) break;
                afterSequence = page[page.length - 1].sequence;
            }
            setBalanceCents(balance);
            setMovements(listWeChatWalletMovements(events));
            setLoadError('');
        } catch (cause) {
            setLoadError(cause instanceof Error ? cause.message : '零钱读取失败');
        } finally {
            setLoading(false);
        }
    }, [economy]);

    useEffect(() => {
        void refresh(true);
        const onRefresh = () => { void refresh(); };
        const onVisibility = () => { if (document.visibilityState === 'visible') onRefresh(); };
        window.addEventListener('focus', onRefresh);
        window.addEventListener(ECONOMY_CHANGED_EVENT, onRefresh);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.removeEventListener('focus', onRefresh);
            window.removeEventListener(ECONOMY_CHANGED_EVENT, onRefresh);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [refresh]);

    const closePanel = () => {
        if (busyRef.current) return;
        setPanel(null);
        setAmount('');
        setActionError('');
    };

    const openPanel = (next: WalletPanel) => {
        setActionError('');
        setAmount('');
        setPanel(next);
    };

    useLocalBackHandler(() => {
        if (panel) { closePanel(); return true; }
        if (screen === 'details') { setScreen('overview'); return true; }
        onBack();
        return true;
    }, 30, true);

    const submitTransfer = async () => {
        if (busyRef.current || (panel !== 'recharge' && panel !== 'withdraw')) return;
        const amountCents = parseAmountCents(amount);
        if (amountCents === null || amountCents < 1) {
            setActionError('请输入有效金额，最多两位小数');
            return;
        }
        const recharge = panel === 'recharge';
        busyRef.current = true;
        setBusy(true);
        setActionError('');
        try {
            await economy.execute({
                type: 'transfer',
                actor: player,
                fromChannel: recharge ? 'bank' : 'wechat',
                to: { owner: player, channel: recharge ? 'wechat' : 'bank' },
                amountCents,
                commandId: crypto.randomUUID(),
                at: Date.now(),
            });
            await refresh();
            window.dispatchEvent(new Event(ECONOMY_CHANGED_EVENT));
            busyRef.current = false;
            setBusy(false);
            setPanel(null);
            setAmount('');
            addToast(recharge ? '充值成功' : '提现成功', 'success');
        } catch (cause) {
            setActionError(cause instanceof Error ? cause.message : recharge ? '充值失败' : '提现失败');
        } finally {
            busyRef.current = false;
            setBusy(false);
        }
    };

    const header = <header className="relative flex h-12 shrink-0 items-center justify-between px-3">
        {screen === 'details'
            ? <BackButton aria-label="返回零钱" onClick={() => setScreen('overview')} className="min-h-12 min-w-10" />
            : <BackButton aria-label="返回微信" onClick={onBack} className="min-h-12 min-w-10" />}
        {screen === 'details' && <h1 className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[17px] font-semibold text-[#191919]">零钱明细</h1>}
        {screen === 'overview'
            ? <button type="button" onClick={() => setScreen('details')} className="min-h-12 px-2 text-[15px] text-[#191919] active:opacity-60">零钱明细</button>
            : <span className="h-11 w-10" aria-hidden="true" />}
    </header>;

    if (screen === 'details') {
        return <main className="relative flex h-full min-h-0 flex-col bg-[#f5f5f5] text-[#191919]" data-wechat-wallet="details" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
            {header}
            <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="flex items-baseline justify-between bg-white px-4 py-4">
                    <span className="text-sm text-slate-500">当前零钱</span>
                    <span className="text-xl font-semibold tabular-nums" data-wechat-wallet-detail-balance>{loading ? '¥ --' : formatWeChatWalletBalance(balanceCents)}</span>
                </div>
                {loadError && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
                {loading && movements.length === 0
                    ? <p className="py-14 text-center text-sm text-slate-400">正在读取零钱明细…</p>
                    : movements.length === 0
                        ? <div className="flex flex-col items-center py-16 text-center"><Receipt size={40} className="text-slate-300" /><p className="mt-3 text-sm text-slate-500">暂无零钱明细</p></div>
                        : <div className="mx-4 mt-3 overflow-hidden rounded-2xl bg-white">
                            {movements.map((movement, index) => (
                                <div key={movement.sequence} className={`flex items-center gap-3 px-4 py-3.5 ${index === 0 ? '' : 'border-t border-black/[0.04]'}`}>
                                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f7f7f7] text-[#59606a]"><MovementGlyph category={movement.category} /></span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[15px] text-[#191919]">{movement.title}</span>
                                        <span className="mt-0.5 block truncate text-xs text-slate-400">{movement.note || movementTime(movement.at)}</span>
                                        {movement.note && <span className="mt-0.5 block text-[11px] text-slate-400">{movementTime(movement.at)}</span>}
                                    </span>
                                    <span className={`shrink-0 text-[15px] font-medium tabular-nums ${movement.deltaCents > 0 ? 'text-[#07c160]' : 'text-[#191919]'}`}>{formatWeChatWalletSignedAmount(movement.deltaCents)}</span>
                                </div>
                            ))}
                        </div>}
            </div>
        </main>;
    }

    const panelTitle = panel === 'recharge' ? '充值' : panel === 'withdraw' ? '提现' : panel === 'fund' ? '零钱通' : panel === 'faq' ? '常见问题' : '';
    return <main className="relative flex h-full min-h-0 flex-col bg-white text-[#191919]" data-wechat-wallet="overview" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <h1 className="sr-only">微信钱包</h1>
        {header}
        <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex min-h-full flex-col px-6 pb-2">
                <div className="flex flex-col items-center pt-[8vh]">
                    <div aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-[#FFD04A] text-[28px] font-bold leading-none text-white shadow-[0_1px_2px_rgba(0,0,0,0.05)]">¥</div>
                    <p className="mt-7 text-[16px] font-medium leading-6 text-[#191919]">我的零钱</p>
                    {loading
                        ? <span className="mt-3.5 text-[40px] font-semibold leading-[52px] tracking-tight text-slate-300" aria-label="正在读取零钱余额">¥ --</span>
                        : <p data-wechat-wallet-balance className="mt-3.5 whitespace-nowrap text-[40px] font-semibold leading-[52px] tracking-tight tabular-nums text-[#111111]">{formatWeChatWalletBalance(balanceCents)}</p>}
                </div>

                {loadError && <div role="alert" className="mt-5 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                    <WarningCircle size={18} className="shrink-0" /><span className="min-w-0 flex-1">{loadError}</span>
                    <button type="button" onClick={() => void refresh(true)} className="shrink-0 font-medium">重试</button>
                </div>}

                <section aria-label="零钱通" className="mt-9 border-y border-[#ECECEC]">
                    <button type="button" onClick={() => openPanel('fund')} className="flex w-full items-center gap-3 py-4 text-left active:bg-[#fafafa]">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#F7F7F7]">
                            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
                                <path d="M12 3 4 9l8 12 8-12-8-6Z" fill="#FFD04A" />
                                <path d="m4 9 5.2 1.4L12 21 4 9Zm16 0-5.2 1.4L12 21l8-12ZM8.2 6h7.6L12 3 8.2 6Z" fill="#FFE69A" opacity=".85" />
                            </svg>
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[15px] leading-6 text-[#191919]">转入零钱通，能赚又能花</span>
                            <span className="mt-0.5 block text-xs leading-5 text-[#4d4d4d]">零钱通七日年化1.10%</span>
                        </span>
                        <CaretRight size={20} className="shrink-0 text-[#B2B2B2]" />
                    </button>
                </section>

                <div className="mt-auto pt-12">
                    <div className="flex flex-col items-center gap-3">
                        <button type="button" onClick={() => openPanel('recharge')} className="min-h-12 w-[42%] min-w-[148px] max-w-[190px] rounded-[5px] bg-[#45B85C] text-[17px] font-medium text-white active:brightness-95">充值</button>
                        <button type="button" onClick={() => openPanel('withdraw')} className="min-h-12 w-[42%] min-w-[148px] max-w-[190px] rounded-[5px] bg-[#F2F2F2] text-[17px] font-medium text-[#191919] active:bg-[#e9e9e9]">提现</button>
                    </div>
                    <button type="button" onClick={() => openPanel('faq')} className="mx-auto mt-10 block px-4 py-2 text-[14px] leading-6 text-[#576B95] active:opacity-60">常见问题</button>
                </div>
            </div>
        </div>

        {panel && <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/35" role="dialog" aria-modal="true" aria-label={panelTitle} onClick={closePanel}>
            <div className="w-full max-w-sm rounded-t-[28px] bg-white px-5 pb-8 pt-5 text-[#191919] shadow-2xl" onClick={event => event.stopPropagation()}>
                <h2 className="text-center text-lg font-semibold">{panelTitle}</h2>
                {(panel === 'recharge' || panel === 'withdraw') && <>
                    <p className="mt-1 text-center text-xs text-slate-400">{panel === 'recharge' ? '从银行卡转入零钱' : '从零钱提现到银行卡'}</p>
                    <label className="mt-5 block text-sm text-slate-600">金额（元）
                        <input autoFocus inputMode="decimal" value={amount} onChange={event => { setAmount(event.target.value); setActionError(''); }} aria-label={`${panelTitle}金额`} placeholder="0.00" className="mt-2 min-h-12 w-full rounded-xl border border-[#e5e5e5] px-3 text-xl font-semibold tabular-nums outline-none placeholder:text-slate-300 focus:border-[#07c160]" />
                    </label>
                    {actionError && <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"><WarningCircle size={18} className="mt-0.5 shrink-0" />{actionError}</p>}
                    <button type="button" disabled={busy} onClick={() => void submitTransfer()} className="mt-5 min-h-12 w-full rounded-xl bg-[#07c160] font-semibold text-white disabled:opacity-50">{busy ? '处理中…' : `确认${panelTitle}`}</button>
                    <button type="button" disabled={busy} onClick={closePanel} className="mt-2 min-h-11 w-full rounded-xl bg-slate-100 text-sm text-slate-600 disabled:opacity-50">取消</button>
                </>}
                {panel === 'fund' && <>
                    <p className="mt-4 text-sm leading-7 text-slate-600">零钱通暂未开通，当前零钱可直接用于微信内的转账、红包和消费。</p>
                    <button type="button" onClick={closePanel} className="mt-5 min-h-12 w-full rounded-xl bg-slate-100 font-medium text-slate-700">知道了</button>
                </>}
                {panel === 'faq' && <>
                    <div className="mt-4 space-y-4 text-sm leading-6">
                        <div><p className="font-medium">支付宝的钱怎么转到零钱？</p><p className="mt-0.5 text-slate-500">在支付宝的「转账」→「账户互转」中选择支付宝转出、微信转入，成功后金额会显示在这里的零钱余额里。</p></div>
                        <div><p className="font-medium">零钱能用来做什么？</p><p className="mt-0.5 text-slate-500">可用于微信内的转账、红包和消费，也可以在「提现」里转回银行卡。</p></div>
                    </div>
                    <button type="button" onClick={closePanel} className="mt-5 min-h-12 w-full rounded-xl bg-slate-100 font-medium text-slate-700">知道了</button>
                </>}
            </div>
        </div>}
    </main>;
}
