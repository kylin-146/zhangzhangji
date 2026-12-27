import { describe, expect, it } from 'vitest';
import {
    defaultRoleChatFrequency, isGoodRoleRelationship, parseRoleChatAutoSettings, resolveRoleChatFrequency,
    roleChatFrequencyConfig, roleChatPairKey,
} from './autoSettings';

const character = (id: string, other: string, affinity: number, status = 'friend') => ({
    id, name: id, phoneState: { contacts: [{ id: `${id}-${other}`, kind: 'real', linkedCharId: other, name: other, status, affinity }] },
} as any);

describe('角色私聊频率设置', () => {
    it('关系好（互相好友且双向好感 >= 60）默认高，其余默认关闭；手动值优先', () => {
        const a = character('a', 'b', 80);
        const b = character('b', 'a', 75);
        expect(isGoodRoleRelationship(a, b)).toBe(true);
        expect(defaultRoleChatFrequency(a, b)).toBe('high');
        expect(resolveRoleChatFrequency(a, b, undefined)).toEqual({ mode: 'high', overridden: false });
        expect(resolveRoleChatFrequency(a, b, 'low')).toEqual({ mode: 'low', overridden: true });
        expect(defaultRoleChatFrequency(a, character('b', 'a', 75, 'blocked'))).toBe('off');
    });

    it('频率档位有递增的间隔和每日上限，损坏数据回退', () => {
        const low = roleChatFrequencyConfig('low'), high = roleChatFrequencyConfig('high');
        expect(high.intervalMs).toBeLessThan(low.intervalMs);
        expect(high.dailyLimit).toBeGreaterThan(low.dailyLimit);
        expect(parseRoleChatAutoSettings('{broken')).toEqual({ version: 1, pairs: {}, autoCreateChat: true });
        expect(parseRoleChatAutoSettings(JSON.stringify({ pairs: { a: 'bad', b: 'high' } }))).toEqual({ version: 1, pairs: { b: 'high' }, autoCreateChat: true });
        expect(parseRoleChatAutoSettings(JSON.stringify({ autoCreateChat: false })).autoCreateChat).toBe(false);
        expect(roleChatPairKey('b', 'a')).toBe('a:b');
    });
});
