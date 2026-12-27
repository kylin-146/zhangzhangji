import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB } from '../../utils/db';
import { ContextBuilder } from '../../utils/context';
import { maybeTriggerRoleChatFromGroup, maybeTriggerRelationshipRoleChats } from './auto';
import { loadWeChatConversations } from '../../utils/wechatConversations';

const characters = [
    {
        id: 'a', name: '甲', description: '', systemPrompt: '你是甲。', memories: [],
        phoneState: { contacts: [{ id: 'ca', kind: 'real', linkedCharId: 'b', name: '乙', status: 'friend', affinity: 80 }] },
    },
    {
        id: 'b', name: '乙', description: '', systemPrompt: '你是乙。', memories: [],
        phoneState: { contacts: [{ id: 'cb', kind: 'real', linkedCharId: 'a', name: '甲', status: 'friend', affinity: 80 }] },
    },
] as any[];
const user = { name: '玩家' } as any;
const api = { baseUrl: 'https://role-chat-auto.invalid', apiKey: 'mock', model: 'mock' } as any;
const group = { id: 'g-auto', name: '测试群', members: ['a', 'b'] } as any;

beforeEach(async () => {
    await DB.deleteDB();
    vi.spyOn(DB, 'getCharacter').mockImplementation(async id => characters.find(character => character.id === id));
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function stubRoleChatModel() {
    const context = vi.spyOn(ContextBuilder, 'buildCharacterRequest').mockImplementation(async (_, messages) => messages);
    const responses = ['那就私下说吧。\n[[Δ:0]]', '好，一会儿见。\n[[Δ:0]]'];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        Response.json({ choices: [{ message: { content: responses.shift() } }] }));
    return { context, fetchSpy };
}

describe('角色私聊自动触发', () => {
    it('群聊后按最近两位发言角色追加同一角色私聊，冷却内不重复', async () => {
        const { context, fetchSpy } = stubRoleChatModel();
        const messages = [
            { id: 1, charId: 'a', role: 'assistant', content: '刚才在群里不方便说。', timestamp: 1000 },
            { id: 2, charId: 'b', role: 'assistant', content: '那我们私下聊。', timestamp: 2000 },
        ] as any[];
        expect(await maybeTriggerRoleChatFromGroup({ group, messages, characters, user, api })).toBe(true);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        expect(context.mock.calls.length).toBe(2);
        const conversations = await loadWeChatConversations(characters, [group]);
        const roleChat = conversations.find(item => item.kind === 'roleChat');
        expect(roleChat?.name).toBe('甲与乙');
        expect(await maybeTriggerRoleChatFromGroup({ group, messages, characters, user, api })).toBe(false);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        context.mockRestore();
        fetchSpy.mockRestore();
    });

    it('关系好的角色在没有群聊时也能主动发起一轮私聊', async () => {
        const { context, fetchSpy } = stubRoleChatModel();
        expect(await maybeTriggerRelationshipRoleChats({ characters, user, api })).toBe(true);
        const conversations = await loadWeChatConversations(characters, [group]);
        expect(conversations.some(item => item.kind === 'roleChat')).toBe(true);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        context.mockRestore();
        fetchSpy.mockRestore();
    });
});
