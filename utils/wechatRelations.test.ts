import { describe, expect, it } from 'vitest';
import { appendWeChatFriendRequestMessage, getWeChatChatGate, passWeChatFriendRequest, parseWeChatRelation, readWeChatRelation, requestWeChatFriend, setWeChatRelation } from './wechatRelations';

let sequence = 0;
const id = () => `wechat-relation-test-${Date.now()}-${sequence++}`;

describe('微信好友关系与门禁', () => {
    it('默认旧联系人可按迁移缺失时视为好友；显式陌生人会被好友门禁拦截', async () => {
        const charId = id();
        await setWeChatRelation(charId, { status: 'stranger' });
        expect((await readWeChatRelation(charId)).status).toBe('stranger');
        const gate = await getWeChatChatGate(charId, { friendGate: true, allowBlock: false, allowLock: false });
        expect(gate.allowed).toBe(false);
        expect(gate.reason).toBe('friend-required');
        await requestWeChatFriend(charId);
        expect((await getWeChatChatGate(charId, { friendGate: true, allowBlock: false, allowLock: false })).reason).toBe('friend-required');
        await setWeChatRelation(charId, { status: 'friend' });
        expect((await getWeChatChatGate(charId, { friendGate: true, allowBlock: false, allowLock: false })).allowed).toBe(true);
    });
  it('拉黑会阻断，锁定只显示状态而不把玩家挡在外面', async () => {
        const charId = id();
        await setWeChatRelation(charId, { status: 'blocked', chatLocked: true });
        const blocked = await getWeChatChatGate(charId, { friendGate: false, allowBlock: true, allowLock: true });
        expect(blocked).toMatchObject({ allowed: false, reason: 'blocked' });
        await setWeChatRelation(charId, { status: 'friend' });
        const locked = await getWeChatChatGate(charId, { friendGate: false, allowBlock: true, allowLock: true });
    expect(locked).toMatchObject({ allowed: true, reason: 'locked' });
  });
  it('记录加好友验证对话，可直接通过并保留对话', async () => {
    const charId = id();
    await setWeChatRelation(charId, { status: 'stranger' });
    let relation = await appendWeChatFriendRequestMessage(charId, { role: 'user', text: '嗨，我是小黎', at: 100 });
    expect(relation.status).toBe('pending');
    relation = await appendWeChatFriendRequestMessage(charId, { role: 'character', text: '你好，你是？', at: 101 });
    expect(relation.status).toBe('pending');
    expect(relation.requestThread).toEqual([
      { role: 'user', text: '嗨，我是小黎', at: 100 },
      { role: 'character', text: '你好，你是？', at: 101 },
    ]);
    relation = await passWeChatFriendRequest(charId);
    expect(relation.status).toBe('friend');
    expect(relation.requestThread).toHaveLength(2);
    const parsed = parseWeChatRelation(JSON.stringify({ status: 'pending', requestThread: [{ role: 'user', text: '  hi  ', at: 5 }, { role: 'other', text: 'x' }, { role: 'character', text: ' 在的 ' }] }));
    expect(parsed.requestThread).toEqual([{ role: 'user', text: 'hi', at: 5 }, { role: 'character', text: '在的', at: 0 }]);
  });
});
