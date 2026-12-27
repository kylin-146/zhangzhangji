import type { CharacterProfile } from '../types';
import { DB } from './db';
import { resolveWeChatExperienceSettings, type WeChatAutonomyKey } from './wechatExperienceSettings';

/** The same permission is checked again at execution time; prompts and stale cloud snapshots are not authority. */
export function isWeChatAutonomyAllowed(
    char: Pick<CharacterProfile, 'wechatExperienceSettings'> | null | undefined,
    key: WeChatAutonomyKey,
): boolean {
    return !!char && resolveWeChatExperienceSettings(char.wechatExperienceSettings).autonomy[key] === true;
}

/** Read the current character before committing an AI-originated side effect. A read failure closes the gate. */
export async function readWeChatAutonomyPermission(
    charId: string,
    key: WeChatAutonomyKey,
    fallback?: Pick<CharacterProfile, 'wechatExperienceSettings'>,
): Promise<boolean> {
    try {
        const characters = await DB.getAllCharacters();
        const current = characters.find(char => char.id === charId);
        // Direct parser callers historically accept a character id without inserting its profile first.
        // Their legacy actions keep the old default; new permissions remain off by default.
        return resolveWeChatExperienceSettings((current ?? fallback)?.wechatExperienceSettings).autonomy[key] === true;
    } catch (error) {
        console.warn('[WeChatAutonomy] 权限读取失败，跳过角色动作', { charId, key, error });
        return false;
    }
}

/** Format-only removal for an action denied by the execution gate. */
export const stripWeChatAction = (text: string, tag: RegExp): string => text.replace(tag, '').trim();
