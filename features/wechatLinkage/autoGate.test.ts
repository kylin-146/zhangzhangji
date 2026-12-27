import { describe, expect, it, vi } from 'vitest';
const { getAsset } = vi.hoisted(() => ({ getAsset: vi.fn(async () => null) }));
vi.mock('../../utils/db', () => ({ DB: { getAsset }, openDB: vi.fn() }));
import { maybeTriggerRoleChatFromGroup, maybeTriggerRelationshipRoleChats } from '../roleChat/auto';

const user = { name: '玩家' } as any;
const api = { baseUrl: 'https://unused.invalid', apiKey: 'test', model: 'test' } as any;
const group = { id: 'g', name: '群', members: ['a', 'b'] } as any;
const messages = [
    { id: 1, charId: 'a', role: 'assistant', content: '好', timestamp: 1 },
    { id: 2, charId: 'b', role: 'assistant', content: '好', timestamp: 2 },
] as any[];
const characters = [
    { id: 'a', wechatExperienceSettings: { scene: { autoRoleChat: false } }, phoneState: { contacts: [{ kind: 'real', linkedCharId: 'b', status: 'friend', affinity: 80 }] } },
    { id: 'b', phoneState: { contacts: [{ kind: 'real', linkedCharId: 'a', status: 'friend', affinity: 80 }] } },
] as any[];

describe('角色自动私聊开关', () => {
    it('群聊触发和关系主动触发都要求双方同意；关闭一方时不写冷却', async () => {
        getAsset.mockClear();
        expect(await maybeTriggerRoleChatFromGroup({ group, messages, characters, user, api })).toBe(false);
        expect(await maybeTriggerRelationshipRoleChats({ characters, user, api })).toBe(false);
        expect(getAsset).toHaveBeenCalled(); // 仅读现有设置/冷却；没有生成请求。
    });
});
