import { describe, expect, it, vi } from 'vitest';
import type { CharacterProfile, PhoneEvidence } from '../../types';

const { loadReal, mergeReal } = vi.hoisted(() => ({
    loadReal: vi.fn(),
    mergeReal: vi.fn(),
}));
vi.mock('../../utils/checkPhoneRealChats', () => ({ loadCheckPhoneRealChats: loadReal, mergeCheckPhoneRealChats: mergeReal }));
import { loadLinkedPhoneChatRecords } from './phone';

const old: PhoneEvidence = { id: 'old', type: 'chat', title: '阿白', detail: '旧记录', timestamp: 1 };
const current: PhoneEvidence = { id: 'real', type: 'chat', title: '阿白', detail: '新记录', timestamp: 2 };
const owner = { id: 'a', phoneState: { records: [old], contacts: [] } } as unknown as CharacterProfile;

describe('查手机聊天记录与真实聊天同步', () => {
    it('启用时复用现有投影和去重合并，不修改手机原记录', async () => {
        loadReal.mockResolvedValue([current]);
        mergeReal.mockReturnValue([current]);
        expect(await loadLinkedPhoneChatRecords(owner, [owner], '玩家')).toEqual([current]);
        expect(loadReal).toHaveBeenCalledWith('a', [owner], '玩家', []);
        expect(mergeReal).toHaveBeenCalledWith([old], [current], []);
        expect(owner.phoneState?.records).toEqual([old]);
    });
    it('关闭后仅返回机主手机原记录，不触发真实聊天取数', async () => {
        loadReal.mockClear();
        const disabled = { ...owner, wechatExperienceSettings: { scene: { phoneFollowsChat: false } } };
        expect(await loadLinkedPhoneChatRecords(disabled, [owner], '玩家')).toEqual([old]);
        expect(loadReal).not.toHaveBeenCalled();
    });
});
