import { describe, expect, it } from 'vitest';
import { DEFAULT_WECHAT_EXPERIENCE, parseWeChatExperienceGlobal, resolveWeChatExperienceSettings, weChatExperiencePreset } from './wechatExperienceSettings';

describe('微信玩法设置兼容', () => {
    it('旧角色默认保留已有日程和音乐能力，新增自动玩法默认关闭', () => {
        const value = resolveWeChatExperienceSettings(undefined);
        expect(value.autonomy.ownSchedule).toBe(true);
        expect(value.autonomy.musicShare).toBe(true);
        expect(value.autonomy.innerVoice).toBe(true);
        expect(value.scene.npcLink).toBe(true);
        expect(value.scene.privateToGroup).toBe(false);
        expect(value.relationship.friendGate).toBe(false);
    });
    it('只接受明确的布尔设置和有效 NPC 档位', () => {
        const value = resolveWeChatExperienceSettings({ scene: { npcMode: 'independent', subtext: true }, autonomy: { musicShare: false } });
        expect(value.scene.npcMode).toBe('independent');
        expect(value.scene.subtext).toBe(true);
        expect(value.autonomy.musicShare).toBe(false);
        expect(value.autonomy.ownSchedule).toBe(true);
    });
    it('预设不会修改默认对象', () => {
        expect(weChatExperiencePreset('active').scene.privateToGroup).toBe(true);
        expect(weChatExperiencePreset('quiet').scene.autoRoleChat).toBe(false);
        expect(DEFAULT_WECHAT_EXPERIENCE.scene.privateToGroup).toBe(false);
    });
    it('损坏的全局配置按安全默认恢复，阈值有界', () => {
        expect(parseWeChatExperienceGlobal('{')).toEqual(parseWeChatExperienceGlobal(null));
        expect(parseWeChatExperienceGlobal(null).relationship.allowStrangerRequests).toBe(true);
        expect(parseWeChatExperienceGlobal(JSON.stringify({ relationship: { allowStrangerRequests: false } })).relationship.allowStrangerRequests).toBe(false);
        const value = parseWeChatExperienceGlobal(JSON.stringify({ relationship: { newChatsRequireFriend: true }, interaction: { hotMessagesPerDay: -30, thresholds: { fire: 999999 } } }));
        expect(value.relationship.newChatsRequireFriend).toBe(true);
        expect(value.interaction.hotMessagesPerDay).toBe(1);
        expect(value.interaction.thresholds.fire).toBe(3650);
    });
});
