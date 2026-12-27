import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../../context/OSContext';
import { AppID } from '../../types';
import {
    MARKET_CHANGED,
    getActiveMeituanOrders,
    getActiveTaobaoShipments,
    reconcileMarketOrders,
} from '../../utils/localMarket';
import type { MarketOrder } from '../../utils/localMarket';

function countdown(etaAt: number | undefined, now: number) {
    if (!etaAt) return '';
    const remaining = Math.max(0, etaAt - now);
    const minutes = Math.floor(remaining / 60_000);
    const seconds = Math.floor((remaining % 60_000) / 1000);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * 系统级灵动岛：跨 App / 桌面显示外卖配送，空闲时显示淘宝运输中。
 * 数据从 localMarket 的持久订单读取；每秒推进一次时间状态并自动结算。
 */
export default function MarketIsland() {
    const { openApp } = useOS();
    const [meituan, setMeituan] = useState<MarketOrder[]>([]);
    const [taobao, setTaobao] = useState<MarketOrder[]>([]);
    const [now, setNow] = useState(() => Date.now());
    const busy = useRef(false);

    useEffect(() => {
        let alive = true;
        const tick = async () => {
            if (busy.current) return;
            busy.current = true;
            try {
                await reconcileMarketOrders();
                const [nextMeituan, nextTaobao] = await Promise.all([getActiveMeituanOrders(), getActiveTaobaoShipments()]);
                if (alive) {
                    setMeituan(nextMeituan);
                    setTaobao(nextTaobao);
                    setNow(Date.now());
                }
            } catch { /* 读取/账务重试失败时不把主界面打断，下一轮继续 */ }
            finally { busy.current = false; }
        };
        void tick();
        const timer = window.setInterval(() => void tick(), 800);
        const onChanged = () => void tick();
        window.addEventListener(MARKET_CHANGED, onChanged);
        return () => {
            alive = false;
            window.clearInterval(timer);
            window.removeEventListener(MARKET_CHANGED, onChanged);
        };
    }, []);

    const delivering = useMemo(() => meituan.filter(order => order.status === 'delivering'), [meituan]);
    const shipment = taobao[0];
    const delivery = delivering[0];
    if (!delivery && !shipment) return null;

    const isMeituan = !!delivery;
    const label = isMeituan ? '美团外卖 · 配送中' : '淘宝 · 快递运输中';
    const detail = isMeituan
        ? `预计 ${countdown(delivery.etaAt, now)} 送达`
        : shipment.deliverAt
            ? `预计 ${countdown(shipment.deliverAt, now)} 签收`
            : '包裹运输中';
    const count = isMeituan ? delivering.length : taobao.length;
    const appId = isMeituan ? AppID.Meituan : AppID.Taobao;
    const icon = isMeituan ? '🛵' : '📦';

    return (
        <button
            type="button"
            aria-label={`${label}，${detail}，点击打开${isMeituan ? '美团外卖' : '淘宝'}`}
            data-market-island={isMeituan ? 'meituan' : 'taobao'}
            onClick={() => openApp(appId)}
            className="fixed left-1/2 z-[58] flex max-w-[86%] -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-black px-3 py-1.5 text-left text-white shadow-[0_10px_30px_rgba(0,0,0,0.35)] active:scale-[0.98]"
            style={{ top: 'calc(var(--chrome-top, var(--safe-top, 0px)) + 1px)' }}
        >
            <span className="text-[15px] leading-none">{icon}</span>
            <span className="min-w-0">
                <span className="block truncate text-[11px] font-bold leading-4">
                    {label}
                    {count > 1 ? ` · ${count} 单` : ''}
                </span>
                <span className="block truncate text-[10px] leading-4 text-white/70">{detail}</span>
            </span>
            <span className="ml-1 rounded-full bg-white/10 px-2 py-1 text-[10px] font-bold text-white/80">›</span>
        </button>
    );
}
