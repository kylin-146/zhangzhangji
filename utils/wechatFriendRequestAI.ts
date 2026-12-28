import type { APIConfig, CharacterProfile, UserProfile } from '../types';
import { resolveDialogueApi } from './characterApi';
import { extractContent, safeFetchJson } from './safeApi';
import type { WeChatFriendRequestMessage } from './wechatRelations';

const PASS_TAG = /\[\[\s*(?:PASS|ACCEPT|通过|同意)\s*\]\]/gi;
const FRIEND_PASS_CHANCE = 0.32;

export interface WeChatFriendReply {
    reply: string;
    accepted: boolean;
}

const fallbackReply = (character: CharacterProfile, lastUserMessage: string, accepted: boolean): WeChatFriendReply => ({
    accepted,
    reply: accepted
        ? '好吧，我通过了。先说说，你找我有什么事？'
        : (lastUserMessage.length <= 6
            ? '你是……？我们好像还不认识，先说说你是谁吧。'
            : '我看到了，不过还不熟。你先说说你是谁、找我做什么？'),
});

/**
 * 让角色像真人一样回复好友验证消息，并决定这次要不要通过。
 * 模型愿意通过时会在末尾写 [[PASS]]；没写就继续 pending。没配置 API / 请求失败时退回本机应答，
 * 仍然会回一句，并按一小部分概率直接通过，其余交给用户点「直接成为好友」。
 */
export async function generateWeChatFriendReply(input: {
    character: CharacterProfile;
    userProfile: UserProfile | null | undefined;
    apiConfig: APIConfig;
    thread: WeChatFriendRequestMessage[];
}): Promise<WeChatFriendReply> {
    const { character: char, userProfile, apiConfig } = input;
    const thread = input.thread.slice(-10);
    const lastUser = [...thread].reverse().find(entry => entry.role === 'user')?.text || '';
    const optionalPass = (): WeChatFriendReply => {
        const accepted = Math.random() < FRIEND_PASS_CHANCE;
        return fallbackReply(char, lastUser, accepted);
    };
    const api = resolveDialogueApi(apiConfig, char);
    if (!api.baseUrl) return optionalPass();

    const userName = userProfile?.name || '对方';
    const persona = [char.systemPrompt, char.description, char.worldview]
        .filter((value): value is string => typeof value === 'string' && !!value.trim())
        .join('\n').slice(0, 4000);
    const history = thread.map(entry => `${entry.role === 'user' ? userName : char.name}：${entry.text}`).join('\n');
    const system = [
        `你正在扮演「${char.name}」，现在是微信里收到了一个还没加上好友的人发来的验证消息。`,
        persona ? `你的角色设定：\n${persona}` : '',
        '请完全以角色本人的口吻回复最后一条消息，像微信聊天一样简短自然，1–2 句，不要旁白，不要提 AI、系统、好友申请机制或这段说明。',
        '如果你愿意现在通过对方的好友申请，请在回复最末尾另起一行，只写 [[PASS]]；如果你还有疑虑、想再问几句、或不想通过，就不要写这个标记。',
        '拿不准时可以多问一句再决定，不要每次都马上通过。',
    ].filter(Boolean).join('\n\n');
    const baseUrl = api.baseUrl.replace(/\/+$/, '');
    try {
        const data = await safeFetchJson(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.apiKey || 'sk-none'}` },
            body: JSON.stringify({
                model: api.model,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: `对方给你的验证消息和你们刚才的对话：\n${history}\n\n请只输出你要发回给${userName}的微信消息。` },
                ],
                stream: false,
                max_tokens: 300,
            }),
        }, 1, 20_000, { appName: '微信', charId: char.id, charName: char.name, purpose: '好友验证回复' });
        const raw = extractContent(data);
        const accepted = PASS_TAG.test(raw);
        PASS_TAG.lastIndex = 0;
        const reply = raw.replace(PASS_TAG, '').replace(/^[\s"'“”]+|[\s"'“”]+$/g, '').trim();
        if (!reply) return optionalPass();
        return { reply: reply.slice(0, 600), accepted };
    } catch {
        return optionalPass();
    }
}
