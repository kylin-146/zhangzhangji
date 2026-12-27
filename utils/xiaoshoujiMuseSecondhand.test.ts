import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { openSpaceDB } from './db';
import { commitSpaceRows } from './userSpaceData';
import { listSecondhandListings, seedMuseSecondhandListings } from './xiaoshoujiMarketplace';
import { MUSE_SECONDHAND_CATALOG } from './xiaoshoujiMuseSecondhand';

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, { assets: [], xiaoshouji_economy: [] }, true);
});

describe('Muse 预置二手闲置', () => {
    it('资料齐全，覆盖各分类，每张商品图都在包内', () => {
        expect(MUSE_SECONDHAND_CATALOG.length).toBeGreaterThanOrEqual(24);
        expect(new Set(MUSE_SECONDHAND_CATALOG.map(item => item.slug)).size).toBe(MUSE_SECONDHAND_CATALOG.length);
        expect(new Set(MUSE_SECONDHAND_CATALOG.map(item => item.title)).size).toBe(MUSE_SECONDHAND_CATALOG.length);
        expect(new Set(MUSE_SECONDHAND_CATALOG.map(item => item.category)).size).toBeGreaterThanOrEqual(7);
        for (const item of MUSE_SECONDHAND_CATALOG) {
            expect(Number(item.priceYuan)).toBeGreaterThan(0);
            expect(item.description.length).toBeGreaterThan(10);
            expect(existsSync(path.resolve(__dirname, '..', 'public', 'secondhand-muse', item.imageFile))).toBe(true);
        }
    });

    it('按现有角色卖家一次性上架，并持久化商品图', async () => {
        const owners = ['seller-a', 'seller-b'];
        const added = await seedMuseSecondhandListings(owners);
        expect(added).toBe(MUSE_SECONDHAND_CATALOG.length);
        const rows = await listSecondhandListings();
        expect(rows).toHaveLength(MUSE_SECONDHAND_CATALOG.length);
        expect(rows.every(row => row.listing.seller.kind === 'character' && owners.includes(row.listing.seller.characterId))).toBe(true);
        expect(rows.every(row => !!row.listing.image && row.listing.image.includes('secondhand-muse/'))).toBe(true);
        expect(new Set(rows.map(row => row.listing.id))).toEqual(new Set(MUSE_SECONDHAND_CATALOG.map(item => `muse-${item.slug}`)));
    });

    it('已初始化后再次打开只读标记，不重复上架', async () => {
        const owners = ['seller-a', 'seller-b'];
        await seedMuseSecondhandListings(owners);
        expect(await seedMuseSecondhandListings(owners)).toBe(0);
        expect((await listSecondhandListings()).length).toBe(MUSE_SECONDHAND_CATALOG.length);
    });

    it('还没有角色卖家时先不写，等有角色后再初始化', async () => {
        expect(await seedMuseSecondhandListings([])).toBe(0);
        expect(await listSecondhandListings()).toHaveLength(0);
        expect(await seedMuseSecondhandListings(['seller-a'])).toBe(MUSE_SECONDHAND_CATALOG.length);
    });

    it('商店接入预置初始化与商品图显示', () => {
        const source = readFileSync(path.resolve(__dirname, '../apps/SecondhandApp.tsx'), 'utf8');
        expect(source).toContain('seedMuseSecondhandListings');
        expect(source).toContain('listing.image');
        expect(source).toContain('selectedRow.listing.image');
        expect(source).toContain('Muse 已上架');
    });
});
