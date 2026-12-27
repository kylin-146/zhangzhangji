import type { CharacterProfile } from '../../types';

export interface WeChatLinkageActions {
    /** Body after removing only enabled, valid control tags. */
    content: string;
    /** A real invitation from this character; the chat host may expose its existing openDateWithChar action. */
    invitation?: { characterId: string; text: string };
    /** A card for an existing character; use this id with the existing profile navigation. */
    card?: { characterId: string; name: string; avatar: string; description: string };
    /** Private perspective: store in metadata, never splice into the public bubble or phone transcript. */
    subtext?: string;
    /** The role may change its own side of the relationship only when the matching permission is enabled. */
    blockUser?: boolean;
    unblockUser?: boolean;
    lockChat?: boolean;
    unlockChat?: boolean;
    videoCall?: boolean;
    reaction?: string;
    takeout?: { provider: 'mcd' | 'luckin'; note: string };
    groupMessage?: { groupId: string; groupName?: string; text: string };
}

export interface WeChatActionOptions {
    invitation?: boolean;
    sendCard?: boolean;
    subtext?: boolean;
    blockUser?: boolean;
    lockChat?: boolean;
    videoCall?: boolean;
    emojiReaction?: boolean;
    takeout?: boolean;
    privateToGroup?: boolean;
    groups?: readonly { id: string; name?: string }[];
}

/**
 * Extract explicit control tags from one assistant reply. Absent/disabled/malformed tags remain in
 * the body, so a model cannot silently consume dialogue. Call AFTER the model's thinking parser.
 * The host owns rendering and navigation; no new message type or storage schema is needed.
 */
export function extractWeChatLinkageActions(
    content: string,
    author: Pick<CharacterProfile, 'id'>,
    characters: readonly Pick<CharacterProfile, 'id' | 'name' | 'avatar' | 'description'>[],
    options: WeChatActionOptions,
): WeChatLinkageActions {
    let body = content;
    const result: WeChatLinkageActions = { content };
    if (options.invitation) {
        body = body.replace(/\[\[WECHAT_INVITE:\s*([^\]\r\n]{1,160})\s*\]\]/g, (match, raw: string) => {
            const text = raw.trim();
            if (result.invitation || !text) return match;
            result.invitation = { characterId: author.id, text };
            return '';
        });
    }
    if (options.sendCard) {
        body = body.replace(/\[\[WECHAT_CARD:\s*([^\]\r\n]{1,100})\s*\]\]/g, (match, raw: string) => {
            const target = characters.find(char => char.id === raw.trim());
            if (result.card || !target) return match;
            result.card = { characterId: target.id, name: target.name, avatar: target.avatar, description: target.description };
            return '';
        });
    }
    if (options.subtext) {
        body = body.replace(/\[\[WECHAT_SUBTEXT:\s*([^\]\r\n]{1,240})\s*\]\]/g, (match, raw: string) => {
            const text = raw.trim();
            if (result.subtext || !text) return match;
            result.subtext = text;
            return '';
        });
    }
    if (options.blockUser) {
        body = body.replace(/\[\[WECHAT_(BLOCK|UNBLOCK)\]\]/g, (match, action: string) => {
            if (result.blockUser || result.unblockUser) return match;
            if (action === 'BLOCK') result.blockUser = true; else result.unblockUser = true;
            return '';
        });
    }
    if (options.lockChat) {
        body = body.replace(/\[\[WECHAT_(UNLOCK_CHAT|LOCK_CHAT)\]\]/g, (match, action: string) => {
            if (result.lockChat || result.unlockChat) return match;
            if (action === 'LOCK_CHAT') result.lockChat = true; else result.unlockChat = true;
            return '';
        });
    }
    if (options.videoCall) {
        body = body.replace(/\[\[WECHAT_VIDEO_CALL\]\]/g, match => {
            if (result.videoCall) return match;
            result.videoCall = true;
            return '';
        });
    }
    if (options.emojiReaction) {
        body = body.replace(/\[\[WECHAT_REACTION:\s*([^\]\r\n]{1,16})\s*\]\]/g, (match, raw: string) => {
            const text = raw.trim();
            if (result.reaction || !text) return match;
            result.reaction = text;
            return '';
        });
    }
    if (options.takeout) {
        body = body.replace(/\[\[WECHAT_TAKEOUT:\s*([^\]\r\n]{1,200})\s*\]\]/g, (match, raw: string) => {
            if (result.takeout) return match;
            const [providerRaw, ...noteParts] = raw.split('|');
            const provider = /luckin|瑞幸/i.test(providerRaw) ? 'luckin' : 'mcd';
            const note = noteParts.join('|').trim() || providerRaw.trim();
            result.takeout = { provider, note };
            return '';
        });
    }
    if (options.privateToGroup) {
        body = body.replace(/\[\[WECHAT_TO_GROUP:\s*([^|\]\r\n]{1,100})\|([^\]\r\n]{1,300})\s*\]\]/g, (match, groupRaw: string, textRaw: string) => {
            if (result.groupMessage) return match;
            const key = groupRaw.trim();
            const group = (options.groups || []).find(item => item.id === key || item.name === key);
            const text = textRaw.trim();
            if (!group || !text) return match;
            result.groupMessage = { groupId: group.id, groupName: group.name, text };
            return '';
        });
    }
    result.content = body.replace(/\n{3,}/g, '\n\n').trim();
    return result;
}

/** Enable instructions only where a chat host has wired the action consumer. */
export function buildWeChatLinkageActionPrompt(options: WeChatActionOptions, characters: readonly Pick<CharacterProfile, 'id' | 'name'>[], groups: readonly { id: string; name?: string }[] = []): string {
    const lines: string[] = [];
    if (options.invitation) lines.push('若你自然地提出真实的线下见面邀请，发言正文写清楚时间/意图，并在末尾写 [[WECHAT_INVITE: 邀请摘要]]。只有确实发出邀请时才写，不擅自替用户答应或预约。');
    if (options.sendCard && characters.length) lines.push(`你可以在分享一位真实角色的名片时写 [[WECHAT_CARD: 角色ID]]，可选ID：${characters.map(char => `${char.id}=${char.name}`).join('、')}。只有用户需要认识此人才分享。`);
    if (options.subtext) lines.push('若本轮有必要表达未说出口的心思，可在末尾写 [[WECHAT_SUBTEXT: 简短第一人称想法]]，这段不属于发出去的话，不要重复正文。');
    if (options.blockUser) lines.push('如果你确实决定暂时拉黑对方，可在末尾写 [[WECHAT_BLOCK]]；之后决定解除时写 [[WECHAT_UNBLOCK]]。这是一项真实的关系变化，只在剧情确实发生时使用；不要为了开玩笑或测试而使用。');
    if (options.lockChat) lines.push('如果你确实要锁住这段聊天，可在末尾写 [[WECHAT_LOCK_CHAT]]；解除时写 [[WECHAT_UNLOCK_CHAT]]。锁住不是把玩家赶出聊天，只改变会话状态。');
    if (options.videoCall) lines.push('如果你想主动发起视频通话，可在末尾写 [[WECHAT_VIDEO_CALL]]；只有确实想现在视频时才写，玩家仍然可以拒绝。');
    if (options.emojiReaction) lines.push('如果你想对这条聊天贴一个表情反应，可在末尾写 [[WECHAT_REACTION: 一个emoji]]；只选择一个最符合当前情绪的 emoji，不要代替正文。');
    if (options.takeout) lines.push('如果你主动提出帮玩家点外卖，可在末尾写 [[WECHAT_TAKEOUT: 麦当劳或瑞幸|想点的内容]]；只提出点餐意向，付款必须由玩家自己确认。');
    if (options.privateToGroup && groups.length) {
        const availableGroups = groups.filter(group => group.name).slice(0, 12);
        if (availableGroups.length) lines.push(`私聊内容确实适合延伸到群里时，可在末尾写 [[WECHAT_TO_GROUP: 群名或群ID|要在群里说的话]]，只使用这些真实群聊：${availableGroups.map(group => `${group.id}=${group.name}`).join('、')}。不要复述私聊全文或泄露不该公开的内容。`);
    }
    return lines.length ? `\n【微信跨场景动作】\n${lines.join('\n')}` : '';
}
