import React, { useCallback, useEffect, useState } from 'react';
import type { SecondhandOrder } from '../../utils/xiaoshoujiEconomy';
import { getSecondhandListing, getSecondhandOrder, SECONDHAND_CHANGED, type SecondhandListing } from '../../utils/xiaoshoujiMarketplace';
import type { SecondhandCardMetadata } from '../../utils/xiaoshoujiSecondhandShare';
import { inferSecondhandCategory, isSecondhandCategory } from '../../utils/xiaoshoujiSecondhandCategories';
import { SECONDHAND_CATEGORY_ART } from '../secondhand/categoryArt';

const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;

function statusOf(listing: SecondhandListing, order: SecondhandOrder | undefined): string {
    if (listing.archived) return '已下架';
    if (order?.status === 'settled') return '已完成';
    if (listing.shipment) return '已发货';
    if (order) return listing.packedAt ? '已打包，待发货' : '已付款，待打包';
    return '在售';
}

/**
 * A shared "我在卖" card. The message metadata is a snapshot; the live listing
 * and order are consulted so packing/logistics/settlement changes are visible.
 */
export default function SecondhandCard({ metadata, fallbackText }: {
    metadata: SecondhandCardMetadata;
    fallbackText?: string;
}) {
    const snapshot = metadata.secondhandCard;
    const [listing, setListing] = useState<SecondhandListing | undefined>(undefined);
    const [order, setOrder] = useState<SecondhandOrder | undefined>(undefined);
    const [missing, setMissing] = useState(false);

    const refresh = useCallback(async () => {
        try {
            const current = await getSecondhandListing(metadata.listingId);
            if (!current) { setMissing(true); return; }
            setMissing(false);
            setListing(current);
            setOrder(await getSecondhandOrder(metadata.listingId));
        } catch { /* keep the last good card */ }
    }, [metadata.listingId]);

    useEffect(() => {
        void refresh();
        if (typeof window === 'undefined') return;
        const reload = () => { void refresh(); };
        window.addEventListener(SECONDHAND_CHANGED, reload);
        return () => window.removeEventListener(SECONDHAND_CHANGED, reload);
    }, [refresh]);

    if (missing && !snapshot) {
        return <div className="sully-chat-card-face rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs text-amber-700">
            {fallbackText || '商品已不存在'}
        </div>;
    }
    if (!snapshot && !listing) {
        return <div className="sully-chat-card-face rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs text-amber-700">
            {fallbackText || '二手商品卡'}
        </div>;
    }

    const title = listing?.title ?? snapshot?.title ?? '二手商品';
    const description = listing?.description ?? snapshot?.description ?? '';
    const priceCents = listing?.priceCents ?? snapshot?.priceCents ?? 0;
    const sellerName = snapshot?.sellerName ?? (listing?.seller.kind === 'player' ? '我' : '角色');
    const status = listing ? statusOf(listing, order) : snapshot ? '分享的商品卡' : '商品已不存在';
    const rawCategory = listing?.category ?? snapshot?.category;
    const category = isSecondhandCategory(rawCategory) ? rawCategory : inferSecondhandCategory(title, description);

    return <div className="sully-chat-card-face w-64 overflow-hidden rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white shadow-sm" aria-label="二手商品卡">
        <div className="flex items-start gap-2 px-3 pt-3">
            <img src={SECONDHAND_CATEGORY_ART[category]} alt="" className="h-9 w-9 shrink-0 object-contain" />
            <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-slate-800">{title}</div>
                <div className="text-[10px] text-slate-400">二手商店 · 卖家 {sellerName}</div>
            </div>
            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-medium text-amber-700">{status}</span>
        </div>
        {description && <p className="mt-2 line-clamp-3 px-3 text-[11px] leading-relaxed text-slate-500">{description}</p>}
        <div className="mt-2 flex items-baseline justify-between px-3">
            <span className="text-base font-black text-amber-600">{money(priceCents)}</span>
            <span className="truncate pl-2 text-[9px] text-slate-400">编号 {metadata.listingId.slice(0, 8)}</span>
        </div>
        {(listing?.packedAt || listing?.shipment) && <div className="mt-2 border-t border-amber-100 px-3 py-2 text-[10px] text-slate-500">
            {listing?.packedAt ? '卖家已打包' : '卖家未打包'}
            {listing?.shipment ? ` · 物流：${listing.shipment.tracking}` : ''}
        </div>}
        {order?.status === 'settled' && <div className="mt-2 border-t border-emerald-100 px-3 py-2 text-[10px] text-emerald-600">买家已确认收货，货款已结算</div>}
    </div>;
}
