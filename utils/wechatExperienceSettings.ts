import type { CharacterProfile, WeChatExperienceSettings } from '../types';
import { DB } from './db';

export type WeChatAutonomyKey = keyof NonNullable<WeChatExperienceSettings['autonomy']>;
export type WeChatSceneKey = Exclude<keyof NonNullable<WeChatExperienceSettings['scene']>, 'npcMode'>;
export type WeChatInteractionKey = keyof NonNullable<WeChatExperienceSettings['interaction']>;

export const WECHAT_EXPERIENCE_GLOBAL_KEY = 'wechat_experience_global_v1';
export const WECHAT_EXPERIENCE_GLOBAL_CHANGED = 'wechat-experience-global-changed';
export interface WeChatExperienceGlobal {
    version: 1;
    relationship: { newChatsRequireFriend: boolean; allowStrangerRequests: boolean };
    interaction: { hotMessagesPerDay: number; thresholds: { fire: number; bigFire: number; boat: number; ship: number; bond: number } };
}
export const DEFAULT_WECHAT_EXPERIENCE_GLOBAL: WeChatExperienceGlobal = {
    version: 1,
    relationship: { newChatsRequireFriend: false, allowStrangerRequests: true },
    interaction: { hotMessagesPerDay: 20, thresholds: { fire: 1, bigFire: 7, boat: 30, ship: 60, bond: 100 } },
};

/** Legacy-on permissions preserve the behaviour of existing characters after upgrade. */
export const DEFAULT_WECHAT_EXPERIENCE: Required<{ [K in keyof WeChatExperienceSettings]: Required<NonNullable<WeChatExperienceSettings[K]>> }> = {
    scene: {
        onlineAction: false,
        npcLink: true,
        autoRoleChat: true,
        npcMode: 'merged',
        privateToGroup: false,
        phoneFollowsChat: true,
        offlineInvitation: false,
        sendCard: false,
        subtext: false,
    },
    autonomy: {
        ownSchedule: true,
        userSchedule: true,
        videoCall: false,
        emojiReaction: false,
        forumPost: true,
        innerVoice: true,
        takeout: false,
        keyboardSensing: false,
        socialCircle: false,
        musicShare: true,
        momentsDm: false,
        blockPlayer: false,
        lockConversation: false,
    },
    relationship: { friendGate: false, allowBlock: false, allowLock: false },
    interaction: { enabled: false, fire: true, bigFire: true, hot: true, boat: true, ship: true, bond: true, roleAware: false },
};

const boolSection = <T extends Record<string, unknown>>(defaults: T, input: unknown): T => {
    const value = input && typeof input === 'object' ? input as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
        [key, typeof fallback === 'boolean' && typeof value[key] === 'boolean' ? value[key] : fallback])) as T;
};
export function resolveWeChatExperienceSettings(input: WeChatExperienceSettings | null | undefined): typeof DEFAULT_WECHAT_EXPERIENCE {
    return {
        scene: {
            ...boolSection(DEFAULT_WECHAT_EXPERIENCE.scene, input?.scene),
            npcMode: input?.scene?.npcMode === 'independent' ? 'independent' : 'merged',
        },
        autonomy: boolSection(DEFAULT_WECHAT_EXPERIENCE.autonomy, input?.autonomy),
        relationship: boolSection(DEFAULT_WECHAT_EXPERIENCE.relationship, input?.relationship),
        interaction: boolSection(DEFAULT_WECHAT_EXPERIENCE.interaction, input?.interaction),
    };
}
export function weChatExperiencePreset(preset: 'standard' | 'active' | 'quiet'): typeof DEFAULT_WECHAT_EXPERIENCE {
    const current = resolveWeChatExperienceSettings(undefined);
    if (preset === 'standard') return current;
    if (preset === 'quiet') return {
        ...current,
        scene: { ...current.scene, npcLink: false, privateToGroup: false, offlineInvitation: false, autoRoleChat: false },
        autonomy: { ...current.autonomy, videoCall: false, keyboardSensing: false, momentsDm: false, socialCircle: false },
    };
    return {
        ...current,
        scene: { ...current.scene, npcLink: true, privateToGroup: true, offlineInvitation: true, sendCard: true, subtext: true },
        autonomy: { ...current.autonomy, videoCall: true, emojiReaction: true, keyboardSensing: true, momentsDm: true, socialCircle: true },
        interaction: { ...current.interaction, enabled: true },
    };
}
const safePositive = (value: unknown, fallback: number, max: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.min(max, Math.round(value))) : fallback;
export function parseWeChatExperienceGlobal(raw: string | null | undefined): WeChatExperienceGlobal {
    if (!raw) return structuredClone(DEFAULT_WECHAT_EXPERIENCE_GLOBAL);
    try {
        const value = JSON.parse(raw);
        const thresholds = DEFAULT_WECHAT_EXPERIENCE_GLOBAL.interaction.thresholds;
        return {
            version: 1,
            relationship: {
                newChatsRequireFriend: value?.relationship?.newChatsRequireFriend === true,
                allowStrangerRequests: value?.relationship?.allowStrangerRequests !== false,
            },
            interaction: {
                hotMessagesPerDay: safePositive(value?.interaction?.hotMessagesPerDay, 20, 500),
                thresholds: Object.fromEntries(Object.entries(thresholds).map(([key, fallback]) => [key, safePositive(value?.interaction?.thresholds?.[key], fallback, 3650)])) as typeof thresholds,
            },
        };
    } catch { return structuredClone(DEFAULT_WECHAT_EXPERIENCE_GLOBAL); }
}
export async function loadWeChatExperienceGlobal(): Promise<WeChatExperienceGlobal> {
    return parseWeChatExperienceGlobal(await DB.getAsset(WECHAT_EXPERIENCE_GLOBAL_KEY));
}
export async function saveWeChatExperienceGlobal(value: WeChatExperienceGlobal): Promise<void> {
    await DB.saveAsset(WECHAT_EXPERIENCE_GLOBAL_KEY, JSON.stringify(parseWeChatExperienceGlobal(JSON.stringify(value))));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(WECHAT_EXPERIENCE_GLOBAL_CHANGED));
}
export function isWeChatExperienceEnabled(char: Pick<CharacterProfile, 'wechatExperienceSettings'> | undefined | null, section: 'scene' | 'autonomy' | 'interaction', key: string): boolean {
    return !!char && (resolveWeChatExperienceSettings(char.wechatExperienceSettings)[section] as Record<string, unknown>)[key] === true;
}
