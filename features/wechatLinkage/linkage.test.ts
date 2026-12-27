import { describe, expect, it, vi } from 'vitest';
import { ROLE_CHAT_ASSET_PREFIX } from '../roleChat/storage';
import { buildWeChatLinkageActionPrompt, extractWeChatLinkageActions } from './actions';
import { loadRoleChatGroupContext } from './roleGroupContext';

const people = [
    { id: 'a', name: '阿青', avatar: 'a.png', description: '画家' },
    { id: 'b', name: '小白', avatar: 'b.png', description: '厨师' },
    { id: 'c', name: '小陈', avatar: 'c.png', description: '医生' },
];

describe('角色私聊 → 群聊成员背景', () => {
    it('按真实 pair key 读取当前群成员，限定条数，且不给不在群里的角色泄露', async () => {
        const readAsset = vi.fn(async (key: string) => key === ROLE_CHAT_ASSET_PREFIX + '["a","b"]'
            ? JSON.stringify({ version: 1, messages: [
                { speakerId: 'a', text: '很早的事' }, { speakerId: 'b', text: '刚才的事' }, { speakerId: 'a', text: '我来处理' },
            ] }) : null);
        const group = { members: ['a', 'b', 'a'] };
        const text = await loadRoleChatGroupContext({ group, member: people[0], characters: people, readAsset, perPairLimit: 2 });
        expect(readAsset).toHaveBeenCalledTimes(1);
        expect(readAsset).toHaveBeenCalledWith(ROLE_CHAT_ASSET_PREFIX + '["a","b"]');
        expect(text).toContain('小白：刚才的事');
        expect(text).toContain('我：我来处理');
        expect(text).not.toContain('很早的事');
        expect(text).not.toContain('小陈');
        expect(await loadRoleChatGroupContext({ group, member: people[2], characters: people, readAsset })).toBe('');
    });
    it('坏记录和越权发言者不入提示词；明确关闭时不读库', async () => {
        const readAsset = vi.fn(async () => JSON.stringify({ version: 1, messages: [{ speakerId: 'c', text: '泄露' }] }));
        const args = { group: { members: ['a', 'b'] }, member: people[0], characters: people, readAsset };
        expect(await loadRoleChatGroupContext(args)).toBe('');
        expect(await loadRoleChatGroupContext({ ...args, enabled: false })).toBe('');
        expect(readAsset).toHaveBeenCalledTimes(1);
    });
});

describe('微信角色动作', () => {
    it('抽取可落地的邀请、现有角色名片与不公开的潜台词，正文保留', () => {
        const text = '明天一起出去走走？\n[[WECHAT_INVITE: 明天下午去公园]]\n[[WECHAT_CARD: b]]\n[[WECHAT_SUBTEXT: 我其实很期待]]';
        expect(extractWeChatLinkageActions(text, people[0], people, { invitation: true, sendCard: true, subtext: true })).toEqual({
            content: '明天一起出去走走？',
            invitation: { characterId: 'a', text: '明天下午去公园' },
            card: { characterId: 'b', name: '小白', avatar: 'b.png', description: '厨师' },
            subtext: '我其实很期待',
        });
        expect(extractWeChatLinkageActions(text, people[0], people, {})).toEqual({ content: text });
    });
    it('抽取视频、表情反应、点餐意向和指定群聊消息，未知群聊不被消费', () => {
        const text = '好呀\n[[WECHAT_VIDEO_CALL]]\n[[WECHAT_REACTION: 🥹]]\n[[WECHAT_TAKEOUT: 瑞幸|热拿铁]]\n[[WECHAT_TO_GROUP: g1|我晚一点到]]';
        const result = extractWeChatLinkageActions(text, people[0], people, {
            videoCall: true, emojiReaction: true, takeout: true, privateToGroup: true,
            groups: [{ id: 'g1', name: '周末群' }],
        });
        expect(result).toMatchObject({
            content: '好呀',
            videoCall: true,
            reaction: '🥹',
            takeout: { provider: 'luckin', note: '热拿铁' },
            groupMessage: { groupId: 'g1', groupName: '周末群', text: '我晚一点到' },
        });
        expect(extractWeChatLinkageActions('[[WECHAT_TO_GROUP: missing|hi]]', people[0], people, { privateToGroup: true, groups: [] }).content)
            .toContain('WECHAT_TO_GROUP');
    });
    it('不存在的名片编号不被吃掉，提示词只介绍已接入动作', () => {
        expect(extractWeChatLinkageActions('你好 [[WECHAT_CARD: deleted]]', people[0], people, { sendCard: true }).content)
            .toContain('[[WECHAT_CARD: deleted]]');
        expect(buildWeChatLinkageActionPrompt({}, people)).toBe('');
        expect(buildWeChatLinkageActionPrompt({ invitation: true }, people)).not.toContain('WECHAT_CARD');
    });
});
