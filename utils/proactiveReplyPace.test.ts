import { describe, expect, it } from 'vitest';
import { DEFAULT_PROACTIVE_REPLY_DELAY_MS, proactiveReplyDelayMs, resolveProactiveReplyDelayMs } from './proactiveReplyPace';
import type { CharacterProfile } from '../types';

const character = (patch: Partial<Pick<CharacterProfile, 'systemPrompt' | 'description' | 'worldview' | 'definedRelationships'>> = {}): Pick<CharacterProfile, 'systemPrompt' | 'description' | 'worldview' | 'definedRelationships'> => ({
    systemPrompt: '', description: '', worldview: '',
    ...patch,
});

describe('proactive reply pace', () => {
    it('returns the default delay when there is no character', () => {
        expect(resolveProactiveReplyDelayMs(null)).toBe(DEFAULT_PROACTIVE_REPLY_DELAY_MS);
        expect(resolveProactiveReplyDelayMs(undefined)).toBe(DEFAULT_PROACTIVE_REPLY_DELAY_MS);
    });

    it('replies faster for close relationships and slower for distant ones', () => {
        const neutral = proactiveReplyDelayMs(character());
        const close = proactiveReplyDelayMs(character({ definedRelationships: { toPlayer: '恋人', fromPlayer: '挚友' } }));
        const distant = proactiveReplyDelayMs(character({ definedRelationships: { toPlayer: '陌生人', fromPlayer: '戒备' } }));
        expect(close).toBeLessThan(neutral);
        expect(distant).toBeGreaterThan(neutral);
    });

    it('replies faster for outgoing personalities and slower for reserved ones', () => {
        const neutral = proactiveReplyDelayMs(character());
        const fast = proactiveReplyDelayMs(character({ systemPrompt: '性格热情开朗，自来熟。' }));
        const slow = proactiveReplyDelayMs(character({ description: '慢热内向，容易害羞。' }));
        expect(fast).toBeLessThan(neutral);
        expect(slow).toBeGreaterThan(neutral);
    });

    it('keeps every judgment inside a usable 1–20 second window', () => {
        const samples = [
            character({ definedRelationships: { toPlayer: '恋人' }, systemPrompt: '热情活泼' }),
            character({ definedRelationships: { toPlayer: '敌人' }, description: '高冷慢热' }),
            character({ worldview: '对谁都冷冰冰，警惕心很强。' }),
        ];
        for (const sample of samples) {
            const delay = proactiveReplyDelayMs(sample);
            expect(delay).toBeGreaterThanOrEqual(1000);
            expect(delay).toBeLessThanOrEqual(20000);
        }
    });
});
