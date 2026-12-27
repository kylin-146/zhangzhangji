import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({ rows: new Map<string, string>() }));
vi.mock('./db', () => ({
    DB: {
        getAsset: vi.fn(async (key: string) => storage.rows.get(key)),
        saveAsset: vi.fn(async (key: string, value: string) => { storage.rows.set(key, value); }),
    },
    openDB: vi.fn(),
}));
vi.mock('./xiaoshoujiEconomy', () => ({
    createEconomy: vi.fn(() => ({})),
    createIndexedDbEconomyStore: vi.fn(() => ({})),
}));
vi.mock('./xiaoshoujiProperties', () => ({
    buyProperty: vi.fn(), listProperties: vi.fn(async () => []), listHousingDecisions: vi.fn(async () => []),
}));

const player = { kind: 'player' } as const;
const landlord = { kind: 'character', characterId: '__city58_seed_owner__:river-rental' } as const;
const another = { kind: 'character', characterId: 'test-neighbor' } as const;

beforeEach(() => { storage.rows.clear(); vi.resetModules(); });

describe('58 同城消息', () => {
    it('旧版资产自动补会话字段，联系人会话去重且身份隔离', async () => {
        storage.rows.set('xiaoshouji_city58_v1', JSON.stringify({ version: 1, seeded: true, companies: [], jobs: [], applications: [], rentals: [
            { id: 'rent-a', title: '河畔一居室', owner: landlord, status: 'available' },
        ], sales: [] }));
        const city = await import('./xiaoshoujiCity58');
        expect((await city.getCity58State()).conversations).toEqual([]);
        const first = await city.openCity58Conversation('rental', 'rent-a', player);
        const repeat = await city.openCity58Conversation('rental', 'rent-a', player);
        expect(repeat.id).toBe(first.id);
        expect((await city.openCity58Conversation('rental', 'rent-a', another)).id).not.toBe(first.id);
        expect((await city.getCity58State()).conversations).toHaveLength(2);
        await expect(city.openCity58Conversation('rental', 'rent-a', landlord)).rejects.toThrow('不能联系自己');
        await expect(city.openCity58Conversation('rental', 'missing', player)).rejects.toThrow('房源已不存在');
    });

    it('发送、未读、已读持久保存；其他身份不能窥视或发消息', async () => {
        const city = await import('./xiaoshoujiCity58');
        const listing = (await city.getCity58State()).rentals[0];
        const thread = await city.openCity58Conversation('rental', listing.id, player);
        await expect(city.sendCity58Message(thread.id, player, '   ')).rejects.toThrow('请输入消息内容');
        await expect(city.sendCity58Message(thread.id, another, '插入消息')).rejects.toThrow('不在这段会话中');
        await expect(city.readCity58Conversation(thread.id, another)).rejects.toThrow('会话不存在');
        await city.sendCity58Message(thread.id, player, '  你好，周末可以看房吗？  ');
        let current = (await city.getCity58State()).conversations[0];
        expect(current.messages[0].text).toBe('你好，周末可以看房吗？');
        expect(city.city58UnreadCount(current, player)).toBe(0);
        expect(city.city58UnreadCount(current, landlord)).toBe(1);
        expect(city.city58UnreadCount(current, another)).toBe(0);
        await city.readCity58Conversation(thread.id, landlord);
        await city.sendCity58Message(thread.id, landlord, '可以，下午三点见。');
        current = (await city.getCity58State()).conversations[0];
        expect(city.city58UnreadCount(current, landlord)).toBe(0);
        expect(city.city58UnreadCount(current, player)).toBe(1);
        vi.resetModules();
        const reloaded = await import('./xiaoshoujiCity58');
        expect(reloaded.city58UnreadCount((await reloaded.getCity58State()).conversations[0], player)).toBe(1);
        await reloaded.readCity58Conversation(thread.id, player);
        expect(reloaded.city58UnreadCount((await reloaded.getCity58State()).conversations[0], player)).toBe(0);
    });
});
