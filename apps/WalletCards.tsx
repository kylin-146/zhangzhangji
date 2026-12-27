import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createEconomy, parseAmountCents } from '../utils/xiaoshoujiEconomy';
import type { EconomyCard, EconomyCardKind, EconomyChannel, EconomyOwner } from '../utils/xiaoshoujiEconomy';
import { trackEvent } from '../utils/analytics';

type Economy = ReturnType<typeof createEconomy>;
const owner = (id: string): EconomyOwner => id === 'player' ? { kind: 'player' } : { kind: 'character', characterId: id };
const ownerId = (value: EconomyOwner) => value.kind === 'player' ? 'player' : value.characterId;
const channels: { id: EconomyChannel; name: string }[] = [
    { id: 'wechat', name: '微信' }, { id: 'alipay', name: '支付宝' }, { id: 'bank', name: '银行卡' },
];
const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;

export default function WalletCards({ economy, currentId, names }: { economy: Economy; currentId: string; names: Map<string, string> }) {
    const [cards, setCards] = useState<EconomyCard[]>([]);
    const [kind, setKind] = useState<EconomyCardKind>('family');
    const [recipientId, setRecipientId] = useState('');
    const [channel, setChannel] = useState<EconomyChannel>('alipay');
    const [limit, setLimit] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const others = useMemo(() => [...names].filter(([id]) => id !== currentId), [names, currentId]);
    const refresh = useCallback(async () => setCards((await economy.listCards()).filter(card =>
        ownerId(card.issuer) === currentId || ownerId(card.recipient) === currentId)), [economy, currentId]);
    useEffect(() => { void refresh().catch(() => setError('卡片读取失败')); }, [refresh]);

    async function run(action: () => Promise<unknown>, label: '发卡' | '确认' | '撤销') {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError(''); setNotice('');
        try {
            await action();
            await refresh();
            setNotice(`${label}已保存`);
            trackEvent('虚拟卡授权结果', { 操作: label, 结果: '成功' });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '卡片操作失败');
            trackEvent('虚拟卡授权结果', { 操作: label, 结果: '失败' });
        } finally { busyRef.current = false; setBusy(false); }
    }

    function terms() {
        const limitCents = parseAmountCents(limit);
        if (limitCents === null || limitCents < 1) throw new Error('请输入大于零的授权额度');
        return { channel, limitCents };
    }

    function issue() {
        const recipient = recipientId && recipientId !== currentId && names.has(recipientId) ? recipientId : others[0]?.[0];
        if (!recipient) { setError('请先创建另一位角色'); return; }
        let authorization: ReturnType<typeof terms>;
        try { authorization = terms(); } catch (cause) { setError((cause as Error).message); return; }
        void run(() => economy.execute({ type: 'issue-card', actor: owner(currentId), cardId: crypto.randomUUID(), kind,
            recipient: owner(recipient), terms: authorization, commandId: crypto.randomUUID(), at: Date.now() }), '发卡');
    }

    function accept(card: EconomyCard) {
        let authorization: ReturnType<typeof terms> | undefined;
        if (card.kind === 'couple') {
            try { authorization = terms(); } catch (cause) { setError((cause as Error).message); return; }
        }
        void run(() => economy.execute({ type: 'accept-card', actor: owner(currentId), cardId: card.cardId,
            ...(authorization && { terms: authorization }), commandId: crypto.randomUUID(), at: Date.now() }), '确认');
    }

    return <section className="space-y-3" aria-label="虚拟卡授权">
        <h2 className="font-semibold">亲属卡与双人卡</h2>
        <p className="text-xs text-slate-600">额度由出资账户承担；受邀方确认后才可使用。双人卡确认时还须设定自己的出资账户和额度。</p>
        <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex gap-2">{([['family', '亲属卡'], ['couple', '双人卡']] as const).map(([id, text]) =>
                <button type="button" key={id} aria-pressed={kind === id} className={`min-h-11 flex-1 rounded-lg text-sm ${kind === id ? 'bg-[#1677FF] text-white' : 'bg-slate-100'}`} onClick={() => setKind(id)}>{text}</button>)}</div>
            <label className="block text-sm">受邀方<select className="mt-1 min-h-11 w-full rounded-lg border px-3" value={others.some(([id]) => id === recipientId) ? recipientId : (others[0]?.[0] ?? '')} onChange={e => setRecipientId(e.target.value)}>
                {others.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <label className="block text-sm">我的出资账户<select className="mt-1 min-h-11 w-full rounded-lg border px-3" value={channel} onChange={e => setChannel(e.target.value as EconomyChannel)}>{channels.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block text-sm">累计授权额度（元）<input className="mt-1 min-h-11 w-full rounded-lg border px-3" inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} placeholder="100.00" /></label>
            <button type="button" disabled={busy || !others.length} className="min-h-11 w-full rounded-lg bg-[#1677FF] font-medium text-white disabled:opacity-50" onClick={issue}>发起授权</button>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
        </div>
        {cards.length === 0 ? <p className="text-sm text-slate-600">暂无虚拟卡</p> : cards.map(card => {
            const incoming = ownerId(card.recipient) === currentId;
            return <article key={card.cardId} className="space-y-2 rounded-xl bg-white p-3 text-sm shadow-sm">
                <div className="flex justify-between"><strong>{card.kind === 'family' ? '亲属卡' : '双人卡'}</strong><span>{card.status === 'pending' ? '待确认' : card.status === 'active' ? '使用中' : '已撤销'}</span></div>
                <p>{names.get(ownerId(card.issuer)) ?? '发卡方'} → {names.get(ownerId(card.recipient)) ?? '受邀方'}</p>
                {card.authorizations.map(auth => <p key={ownerId(auth.account.owner)} className="text-xs text-slate-600">{names.get(ownerId(auth.account.owner)) ?? '出资方'} · {channels.find(c => c.id === auth.account.channel)?.name}：已用 {money(auth.usedCents)} / {money(auth.limitCents)}</p>)}
                {card.status === 'pending' && incoming && <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-[#1677FF] px-4 text-white disabled:opacity-50" onClick={() => accept(card)}>确认授权</button>}
                {card.status !== 'revoked' && <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-slate-100 px-4 disabled:opacity-50" onClick={() => void run(() => economy.execute({ type: 'revoke-card', actor: owner(currentId), cardId: card.cardId, commandId: crypto.randomUUID(), at: Date.now() }), '撤销')}>撤销</button>}
            </article>;
        })}
    </section>;
}
