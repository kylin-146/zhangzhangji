import { describe, expect, it } from 'vitest';
import { getWeChatChatGate, readWeChatRelation, requestWeChatFriend, setWeChatRelation } from './wechatRelations';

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
});
