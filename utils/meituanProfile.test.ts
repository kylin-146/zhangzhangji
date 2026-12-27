import { beforeEach, describe, expect, it, vi } from 'vitest';

const assets = new Map<string, string>();
vi.mock('./db', () => ({ DB: {
    getAsset: vi.fn(async (id: string) => assets.get(id) ?? null),
    saveAsset: vi.fn(async (id: string, data: string) => { assets.set(id, data); }),
} }));

import {
    MEITUAN_PROFILE_KEY, claimMeituanCoupon, defaultMeituanProfile, drawMeituanCoupon,
    normalizeMeituanProfile, readMeituanProfile, saveMeituanAddress, updateMeituanProfile,
} from './meituanProfile';

beforeEach(() => assets.clear());

describe('美团我的资料', () => {
    it('旧档和异常字段按安全默认值恢复', () => {
        expect(normalizeMeituanProfile({ favorites: ['s1', null], addresses: [null], deliveryMode: 'wrong', outfit: 'wrong' })).toEqual({
            ...defaultMeituanProfile(), favorites: ['s1'],
        });
        expect(normalizeMeituanProfile(null)).toEqual(defaultMeituanProfile());
    });

    it('收藏、地址、权益和配送设置保存在同一资产中，重读可恢复', async () => {
        await updateMeituanProfile(previous => saveMeituanAddress({ ...previous, favorites: ['market-1'], deliveryMode: 'fast' }, {
            id: 'address-1', recipient: ' 小林 ', phone: ' 13800138000 ', detail: ' 第一街 10 号 ',
        }));
        await updateMeituanProfile(previous => claimMeituanCoupon(previous, 'delivery'));
        const saved = await readMeituanProfile();
        expect(saved.addresses[0]).toMatchObject({ recipient: '小林', phone: '13800138000', detail: '第一街 10 号' });
        expect(saved).toMatchObject({ favorites: ['market-1'], deliveryMode: 'fast', coupons: ['delivery'] });
        expect(assets.has(MEITUAN_PROFILE_KEY)).toBe(true);
    });

    it('每日抽奖只领一张，隔天可以再次领取', () => {
        const first = drawMeituanCoupon(defaultMeituanProfile(), '2026-12-26');
        expect(drawMeituanCoupon(first, '2026-12-26')).toEqual(first);
        expect(drawMeituanCoupon(first, '2026-12-27').coupons).toEqual(['draw-2026-12-26', 'draw-2026-12-27']);
    });

    it('地址缺项或无效电话时拒绝保存', () => {
        expect(() => saveMeituanAddress(defaultMeituanProfile(), { id: '1', recipient: '', phone: '123456', detail: '街道' })).toThrow('收货人');
        expect(() => saveMeituanAddress(defaultMeituanProfile(), { id: '1', recipient: '甲', phone: 'abc', detail: '街道' })).toThrow('联系电话');
    });
});
