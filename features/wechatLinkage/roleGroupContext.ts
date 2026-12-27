import type { CharacterProfile, GroupProfile } from '../../types';
import { ROLE_CHAT_ASSET_PREFIX } from '../roleChat/storage';

export type RoleChatAssetReader = (key: string) => Promise<string | null>;

/**
 * Read a member's real, persisted role↔role threads with other CURRENT group members.
 * Role chat has no per-message timestamp, so ordering is local to each pair; never fabricate a global timeline.
 * Supply the current user-space's DB.getAsset as reader. Nothing is copied into group messages.
 */
export async function loadRoleChatGroupContext(input: {
    group: Pick<GroupProfile, 'members'>;
    member: Pick<CharacterProfile, 'id' | 'name'>;
    characters: readonly Pick<CharacterProfile, 'id' | 'name'>[];
    readAsset: RoleChatAssetReader;
    enabled?: boolean;
    perPairLimit?: number;
    totalLimit?: number;
}): Promise<string> {
    if (input.enabled === false || !input.group.members.includes(input.member.id)) return '';
    const names = new Map(input.characters.map(char => [char.id, char.name]));
    const others = [...new Set(input.group.members)]
        .filter(id => id !== input.member.id && names.has(id));
    const perPairLimit = Math.max(1, Math.min(8, Math.trunc(input.perPairLimit ?? 4)));
    let remaining = Math.max(1, Math.min(24, Math.trunc(input.totalLimit ?? 12)));
    const blocks: string[] = [];
    for (const otherId of others) {
        if (!remaining) break;
        const pair = [input.member.id, otherId].sort();
        let raw: string | null;
        try { raw = await input.readAsset(ROLE_CHAT_ASSET_PREFIX + JSON.stringify(pair)); }
        catch { continue; }
        if (!raw) continue;
        let data: unknown;
        try { data = JSON.parse(raw); } catch { continue; }
        const record = data as { version?: unknown; messages?: unknown };
        if (record?.version !== 1 || !Array.isArray(record.messages)) continue;
        // Reject corrupt threads rather than trust a sender outside this pair.
        if (record.messages.some(message => !message || typeof message !== 'object'
            || !pair.includes((message as { speakerId?: unknown }).speakerId as string)
            || typeof (message as { text?: unknown }).text !== 'string')) continue;
        const lines = record.messages
            .filter(message => (message as { text: string }).text.trim())
            .slice(-Math.min(perPairLimit, remaining))
            .map(message => {
                const row = message as { speakerId: string; text: string };
                return `${row.speakerId === input.member.id ? '我' : names.get(otherId)}：${row.text.replace(/\s+/g, ' ').trim().slice(0, 240)}`;
            });
        if (!lines.length) continue;
        blocks.push(`与${names.get(otherId)}的角色私聊：\n${lines.join('\n')}`);
        remaining -= lines.length;
    }
    if (!blocks.length) return '';
    return `\n- 你与本群其他角色私下的近况（仅给「${input.member.name}」作为自己的背景；未在群里说出，其他成员和玩家并不知道；不要在公屏直接引用原话）：\n${blocks.join('\n')}`;
}
