import type { CharacterProfile, PhoneEvidence } from '../../types';
import { loadCheckPhoneRealChats, mergeCheckPhoneRealChats } from '../../utils/checkPhoneRealChats';
import { resolveWeChatExperienceSettings } from '../../utils/wechatExperienceSettings';

/**
 * Display-time projection; the phone's own fictional records stay in phoneState and real chats stay
 * in the authoritative message/role-chat stores. No sync write, migration, duplicate transcript or API call.
 */
export async function loadLinkedPhoneChatRecords(
    owner: CharacterProfile,
    characters: readonly CharacterProfile[],
    userName: string,
): Promise<PhoneEvidence[]> {
    const phone = owner.phoneState;
    const records = phone?.records ?? [];
    if (!resolveWeChatExperienceSettings(owner.wechatExperienceSettings).scene.phoneFollowsChat) return records;
    const contacts = phone?.contacts ?? [];
    const real = await loadCheckPhoneRealChats(owner.id, characters, userName, contacts);
    return mergeCheckPhoneRealChats(records, real, contacts);
}
