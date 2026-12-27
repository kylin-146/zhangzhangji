import { describe, expect, it } from 'vitest';
import { countWeChatInteraction, resolveWeChatInteractionBadges } from './wechatInteraction';
import { DEFAULT_WECHAT_EXPERIENCE_GLOBAL } from './wechatExperienceSettings';

const message = (charId: string, role: 'user' | 'assistant', timestamp: number, type: any = 'text') => ({
    charId, role, type, content: '你好', timestamp,
}) as any;
const settings = { enabled: true, fire: true, bigFire: true, hot: true, boat: true, ship: true, bond: true, roleAware: true };
const global = { ...DEFAULT_WECHAT_EXPERIENCE_GLOBAL, interaction: { ...DEFAULT_WECHAT_EXPERIENCE_GLOBAL.interaction, hotMessagesPerDay: 2 } };

describe('微信互动标识统计', () => {
    it('按本地日期统计双方消息，连续天数与今日数量正确', () => {
        const charId = 'badge-char';
        const day1 = new Date(2026, 0, 1, 10).getTime();
        const day2 = new Date(2026, 0, 2, 10).getTime();
        const stats = countWeChatInteraction([
            message(charId, 'user', day1), message(charId, 'assistant', day1),
            message(charId, 'user', day2), message(charId, 'assistant', day2),
            message(charId, 'user', day2 + 1, 'transfer'),
        ], charId, day2 + 1000);
        expect(stats.currentStreak).toBe(2);
        expect(stats.longestStreak).toBe(2);
        expect(stats.todayUser).toBe(1);
        expect(stats.todayCharacter).toBe(1);
        expect(stats.mutualDays).toBe(2);
    });

    it('当天未聊不立即归零，只有昨天完成连续记录', () => {
        const charId = 'badge-yesterday';
        const day1 = new Date(2026, 0, 1, 10).getTime();
        const day2 = new Date(2026, 0, 2, 10).getTime();
        const stats = countWeChatInteraction([
            message(charId, 'user', day1), message(charId, 'assistant', day1),
        ], charId, day2 + 1000);
        expect(stats.currentStreak).toBe(1);
        expect(stats.todayUser + stats.todayCharacter).toBe(0);
    });

    it('总开关和单项开关控制标识，支持自定义图标', () => {
        const stats = countWeChatInteraction([
            message('badge-render', 'user', new Date(2026, 0, 1, 10).getTime()),
            message('badge-render', 'assistant', new Date(2026, 0, 1, 10).getTime()),
        ], 'badge-render', new Date(2026, 0, 1, 12).getTime());
        const badges = resolveWeChatInteractionBadges(stats, { ...settings, bigFire: false, hot: false, boat: false, ship: false, bond: false }, global, { fire: 'blobref:icon' });
        expect(badges.map(item => item.id)).toEqual(['fire']);
        expect(badges[0].image).toBe('blobref:icon');
        expect(resolveWeChatInteractionBadges(stats, { ...settings, enabled: false }, global)).toEqual([]);
    });
});
