import { DB } from '../../utils/db';
import type { CharacterProfile } from '../../types';

export type RoleChatFrequency = 'off' | 'low' | 'medium' | 'high' | 'extreme';

export interface RoleChatFrequencyConfig {
    mode: RoleChatFrequency;
    label: string;
    intervalMs: number;
    dailyLimit: number;
    description: string;
}

export const ROLE_CHAT_FREQUENCY_OPTIONS: RoleChatFrequencyConfig[] = [
    { mode: 'off', label: '关闭', intervalMs: 0, dailyLimit: 0, description: '不主动发起私聊；仍可手动继续或由群聊触发。' },
    { mode: 'low', label: '低', intervalMs: 6 * 60 * 60_000, dailyLimit: 2, description: '约 6 小时一次，每天最多 2 轮。' },
    { mode: 'medium', label: '中', intervalMs: 2 * 60 * 60_000, dailyLimit: 4, description: '约 2 小时一次，每天最多 4 轮。' },
    { mode: 'high', label: '高', intervalMs: 40 * 60_000, dailyLimit: 8, description: '约 40 分钟一次，每天最多 8 轮。' },
    { mode: 'extreme', label: '极高', intervalMs: 15 * 60_000, dailyLimit: 16, description: '约 15 分钟一次，每天最多 16 轮。消耗 API 较快。' },
];

export const ROLE_CHAT_AUTO_SETTINGS_KEY = 'role_chat_auto_settings_v1';
export const ROLE_CHAT_AUTO_SETTINGS_CHANGED = 'role-chat-auto-settings-changed';

export interface RoleChatAutoSettings {
    version: 1;
    /** 角色对覆盖值；没有覆盖时按关系计算默认档位。 */
    pairs: Record<string, RoleChatFrequency>;
    /** 允许角色间自动聊天时新建微信「角色私聊」会话；关闭后只对已存在的会话追加。 */
    autoCreateChat: boolean;
}

export const roleChatPairKey = (firstId: string, secondId: string) => [firstId, secondId].sort().join(':');

export const roleChatFrequencyConfig = (mode: RoleChatFrequency | undefined): RoleChatFrequencyConfig =>
    ROLE_CHAT_FREQUENCY_OPTIONS.find(option => option.mode === mode) || ROLE_CHAT_FREQUENCY_OPTIONS[0];

const emptySettings = (): RoleChatAutoSettings => ({ version: 1, pairs: {}, autoCreateChat: true });

export function parseRoleChatAutoSettings(raw: string | null | undefined): RoleChatAutoSettings {
    if (!raw) return emptySettings();
    try {
        const value = JSON.parse(raw) as { pairs?: Record<string, unknown>; autoCreateChat?: unknown };
        const pairs: Record<string, RoleChatFrequency> = {};
        if (value?.pairs && typeof value.pairs === 'object' && !Array.isArray(value.pairs)) {
            for (const [key, mode] of Object.entries(value.pairs)) {
                if (key && ROLE_CHAT_FREQUENCY_OPTIONS.some(option => option.mode === mode)) {
                    pairs[key] = mode as RoleChatFrequency;
                }
            }
        }
        return { version: 1, pairs, autoCreateChat: value?.autoCreateChat !== false };
    } catch {
        return emptySettings();
    }
}

export async function readRoleChatAutoSettings(): Promise<RoleChatAutoSettings> {
    return parseRoleChatAutoSettings(await DB.getAsset(ROLE_CHAT_AUTO_SETTINGS_KEY));
}

export async function writeRoleChatAutoSettings(settings: RoleChatAutoSettings): Promise<void> {
    await DB.saveAsset(ROLE_CHAT_AUTO_SETTINGS_KEY, JSON.stringify({ version: 1, pairs: settings.pairs, autoCreateChat: settings.autoCreateChat !== false }));
}

export async function saveRoleChatAutoCreateChat(enabled: boolean): Promise<RoleChatAutoSettings> {
    const settings = await readRoleChatAutoSettings();
    settings.autoCreateChat = enabled;
    await writeRoleChatAutoSettings(settings);
    try {
        window.dispatchEvent(new CustomEvent(ROLE_CHAT_AUTO_SETTINGS_CHANGED, { detail: { autoCreateChat: enabled } }));
    } catch { /* 测试环境没有 window */ }
    return settings;
}

export async function saveRoleChatPairFrequency(pairKey: string, mode: RoleChatFrequency | null): Promise<RoleChatAutoSettings> {
    const settings = await readRoleChatAutoSettings();
    if (mode === null) delete settings.pairs[pairKey];
    else settings.pairs[pairKey] = mode;
    await writeRoleChatAutoSettings(settings);
    try {
        window.dispatchEvent(new CustomEvent(ROLE_CHAT_AUTO_SETTINGS_CHANGED, { detail: { pairKey, mode } }));
    } catch { /* 测试环境没有 window */ }
    return settings;
}

const contactOf = (owner: CharacterProfile, otherId: string) => owner.phoneState?.contacts?.find(contact =>
    contact.kind === 'real' && (contact.linkedCharId === otherId || contact.id === otherId));

/** 当前 SullyOS 的“关系好”：互为好友 + 双向好感都 >= 60；手动设置档位永远优先。 */
export function isGoodRoleRelationship(a: CharacterProfile | undefined, b: CharacterProfile | undefined): boolean {
    if (!a || !b) return false;
    const ab = contactOf(a, b.id);
    const ba = contactOf(b, a.id);
    if (!ab || !ba || ab.status !== 'friend' || ba.status !== 'friend') return false;
    return Math.min(ab.affinity ?? 0, ba.affinity ?? 0) >= 60;
}

export function defaultRoleChatFrequency(a: CharacterProfile | undefined, b: CharacterProfile | undefined): RoleChatFrequency {
    return isGoodRoleRelationship(a, b) ? 'high' : 'off';
}

export function resolveRoleChatFrequency(
    a: CharacterProfile | undefined,
    b: CharacterProfile | undefined,
    saved: RoleChatFrequency | undefined,
): { mode: RoleChatFrequency; overridden: boolean } {
    return saved
        ? { mode: saved, overridden: true }
        : { mode: defaultRoleChatFrequency(a, b), overridden: false };
}
