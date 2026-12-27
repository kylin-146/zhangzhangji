import { DB } from './db';
import type { MarketDeliveryMode } from './localMarket';

export const MEITUAN_PROFILE_KEY = 'xiaoshouji_meituan_profile_v1';

export interface MeituanAddress {
    id: string;
    recipient: string;
    phone: string;
    detail: string;
}

export interface MeituanProfileState {
    version: 1;
    favorites: string[];
    addresses: MeituanAddress[];
    coupons: string[];
    drawDays: string[];
    outfit: 'yellow' | 'black' | 'white';
    deliveryMode: MarketDeliveryMode;
}

export const defaultMeituanProfile = (): MeituanProfileState => ({
    version: 1, favorites: [], addresses: [], coupons: [], drawDays: [], outfit: 'yellow', deliveryMode: 'real',
});

export function normalizeMeituanProfile(raw: unknown): MeituanProfileState {
    const fallback = defaultMeituanProfile();
    if (!raw || typeof raw !== 'object') return fallback;
    const value = raw as Partial<MeituanProfileState>;
    return {
        version: 1,
        favorites: Array.isArray(value.favorites) ? value.favorites.filter((item): item is string => typeof item === 'string').slice(0, 300) : [],
        addresses: Array.isArray(value.addresses) ? value.addresses.filter((item): item is MeituanAddress =>
            !!item && typeof item.id === 'string' && typeof item.recipient === 'string' && typeof item.phone === 'string' && typeof item.detail === 'string').slice(0, 30) : [],
        coupons: Array.isArray(value.coupons) ? value.coupons.filter((item): item is string => typeof item === 'string').slice(0, 100) : [],
        drawDays: Array.isArray(value.drawDays) ? value.drawDays.filter((item): item is string => typeof item === 'string').slice(-365) : [],
        outfit: value.outfit === 'black' || value.outfit === 'white' ? value.outfit : 'yellow',
        deliveryMode: value.deliveryMode === 'fast' ? 'fast' : 'real',
    };
}

let queue: Promise<unknown> = Promise.resolve();

export async function readMeituanProfile(): Promise<MeituanProfileState> {
    const saved = await DB.getAsset(MEITUAN_PROFILE_KEY);
    if (!saved) return defaultMeituanProfile();
    try { return normalizeMeituanProfile(JSON.parse(saved)); }
    catch { return defaultMeituanProfile(); }
}

export function updateMeituanProfile(change: (previous: MeituanProfileState) => MeituanProfileState): Promise<MeituanProfileState> {
    const next = queue.then(async () => {
        const previous = await readMeituanProfile();
        const state = normalizeMeituanProfile(change(previous));
        await DB.saveAsset(MEITUAN_PROFILE_KEY, JSON.stringify(state));
        return state;
    });
    queue = next.then(() => undefined, () => undefined);
    return next;
}

export function saveMeituanAddress(state: MeituanProfileState, address: MeituanAddress): MeituanProfileState {
    const recipient = address.recipient.trim().slice(0, 30);
    const phone = address.phone.trim().slice(0, 30);
    const detail = address.detail.trim().slice(0, 160);
    if (!recipient || !phone || !detail) throw new Error('请填写收货人、电话和详细地址');
    if (!/^[-+\d\s()]{5,30}$/.test(phone)) throw new Error('请填写有效的联系电话');
    const saved = { id: address.id, recipient, phone, detail };
    return { ...state, addresses: [...state.addresses.filter(item => item.id !== saved.id), saved] };
}

export function claimMeituanCoupon(state: MeituanProfileState, id: string): MeituanProfileState {
    return state.coupons.includes(id) ? state : { ...state, coupons: [...state.coupons, id] };
}

export function drawMeituanCoupon(state: MeituanProfileState, day: string): MeituanProfileState {
    if (state.drawDays.includes(day)) return state;
    return { ...claimMeituanCoupon(state, `draw-${day}`), drawDays: [...state.drawDays, day].slice(-365) };
}
