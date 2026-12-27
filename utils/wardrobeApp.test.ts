import { describe, expect, it } from 'vitest';
import { currentWardrobe, hashWardrobeSeed, outfitWardrobeSlots, pickDailyOutfit, starterOutfits, todayKey, wardrobeOwnerKey } from './wardrobeApp';

describe('wardrobeApp', () => {
    it('给每个身份准备三套初始搭配', () => {
        const outfits = starterOutfits();
        expect(outfits.map(outfit => outfit.id)).toEqual(['starter-original', 'starter-sailor', 'starter-summer']);
        expect(new Set(outfits.map(outfit => outfit.id)).size).toBe(outfits.length);
        expect(outfits.every(outfit => outfitWardrobeSlots(outfit).length > 0)).toBe(true);
    });

    it('角色同一天的自主搭配是稳定的', () => {
        const outfits = starterOutfits();
        const first = pickDailyOutfit(outfits, 'character:xiaolin', '2026-12-25');
        const second = pickDailyOutfit(outfits, 'character:xiaolin', '2026-12-25');
        expect(first?.id).toBe(second?.id);
        expect(first).toBeTruthy();
        expect(pickDailyOutfit([], 'player', '2026-12-25')).toBeNull();
    });

    it('不同日期/身份可以抽到不同搭配', () => {
        const outfits = starterOutfits();
        const keys = new Set(Array.from({ length: 30 }, (_, index) =>
            pickDailyOutfit(outfits, 'character:a', `2026-12-${String(index + 1).padStart(2, '0')}`)?.id,
        ));
        expect(keys.size).toBeGreaterThan(1);
        expect(hashWardrobeSeed('abc')).toBe(hashWardrobeSeed('abc'));
    });

    it('生成可比较的日期与稳定的主人键', () => {
        expect(todayKey(new Date(2026, 11, 25))).toBe('2026-12-25');
        expect(wardrobeOwnerKey({ kind: 'player' })).toBe('player');
        expect(wardrobeOwnerKey({ kind: 'character', characterId: 'a' })).toBe('character:a');
        expect(currentWardrobe(undefined).top).toBe('original-hoodie');
    });
});
