import React, { useEffect, useMemo, useState } from 'react';
import { openDB } from '../utils/db';
import { createEconomy, createIndexedDbEconomyStore } from '../utils/xiaoshoujiEconomy';
import type { EconomyCard, EconomyPayment } from '../utils/xiaoshoujiEconomy';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const ownerId = (owner: EconomyCard['issuer']) => owner.kind === 'player' ? 'player' : owner.characterId;
const channels = [{ id: 'wechat', name: '微信' }, { id: 'alipay', name: '支付宝' }, { id: 'bank', name: '银行卡' }] as const;

export default function EconomyPaymentPicker({ actorId, payment, onChange, names }: {
    actorId: string; payment: EconomyPayment; onChange: (payment: EconomyPayment) => void; names: Map<string, string>;
}) {
    const [cards, setCards] = useState<EconomyCard[]>([]);
    const [error, setError] = useState('');
    useEffect(() => { let alive = true; void economy.listCards().then(rows => { if (alive) { setCards(rows); setError(''); } })
        .catch(() => { if (alive) setError('卡片读取失败'); }); return () => { alive = false; }; }, [actorId]);
    const choices = useMemo(() => {
        const wallets = channels.map(channel => ({ key: `wallet:${channel.id}`, label: channel.name,
            payment: { kind: 'wallet', channel: channel.id } as EconomyPayment }));
        const authorized = cards.filter(card => card.status === 'active' &&
            (ownerId(card.issuer) === actorId || ownerId(card.recipient) === actorId))
            .flatMap(card => card.authorizations.filter(auth => ownerId(auth.account.owner) !== actorId)
                .map(auth => ({ key: `card:${card.cardId}:${ownerId(auth.account.owner)}`,
                    label: `${card.kind === 'family' ? '亲属卡' : '双人卡'} · ${names.get(ownerId(auth.account.owner)) ?? '出资方'}（剩余 ¥${((auth.limitCents - auth.usedCents) / 100).toFixed(2)}）`,
                    payment: { kind: 'card', cardId: card.cardId, payer: auth.account.owner } as EconomyPayment })));
        return [...wallets, ...authorized];
    }, [actorId, cards, names]);
    const selected = payment.kind === 'wallet' ? `wallet:${payment.channel}` : `card:${payment.cardId}:${ownerId(payment.payer)}`;
    return <label className="block text-sm font-medium">付款方式<select className="mt-1 min-h-12 w-full rounded-xl border border-sky-200 bg-white px-3" value={selected} onChange={event => {
        const choice = choices.find(item => item.key === event.target.value); if (choice) onChange(choice.payment);
    }}>{choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}</select>{error && <span className="mt-1 block text-red-700">{error}</span>}</label>;
}
