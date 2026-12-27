import { describe, expect, it } from 'vitest';
import type { CharacterProfile, UserProfile } from '../types';
import {
    buildCharacterMemoryLine,
    buildCharacterProgressLine,
    buildModeGuidance,
    buildPartyPromptBlock,
    buildSessionMemoryLine,
    resolveParticipation,
    resolvePlayerMode,
} from './trpgParticipation';

const user = { id: 'u', name: '阿明', bio: '普通用户' } as unknown as UserProfile;
const cast = [
    { id: 'a', name: '沈岚', description: '冷静，擅长推演' },
    { id: 'b', name: '陈伯', description: '沉默的老管家' },
    { id: 'c', name: '林晚', description: '年轻编辑' },
] as unknown as CharacterProfile[];

describe('TRPG 参与方式', () => {
    it('旧存档默认按玩家入队处理，缺少代入角色时安全退回无玩家', () => {
        expect(resolvePlayerMode({})).toBe('self');
        expect(resolveParticipation({ playerMode: 'character', controlledCharId: 'b' }, cast)).toMatchObject({ mode: 'character', controlled: { id: 'b' } });
        expect(resolveParticipation({ playerMode: 'character', controlledCharId: 'missing' }, cast).mode).toBe('none');
        expect(resolveParticipation({ playerMode: 'none' }, cast).mode).toBe('none');
    });

    it('无玩家和代入角色的队伍提示不包含用户档案', () => {
        const none = buildPartyPromptBlock('none', cast, user);
        expect(none).not.toContain('阿明');
        expect(none).not.toContain('玩家/User');
        expect(none).toContain('沈岚');
        expect(none).toContain('AI 角色（自主行动）');

        const asCharacter = buildPartyPromptBlock('character', cast, user, cast[1]);
        expect(asCharacter).not.toContain('阿明');
        expect(asCharacter).not.toContain('玩家/User');
        expect(asCharacter).toContain('陈伯');
        expect(asCharacter).toContain('玩家代入（由玩家输入行动）');
        expect(asCharacter).toContain('AI 角色（由你扮演）');

        const self = buildPartyPromptBlock('self', cast, user);
        expect(self).toContain('1. **阿明** (玩家/User)');
        expect(self).toContain('你的队友');
    });

    it('GM 规则明确禁止替代入角色行动，并要求无玩家模式返回空选项', () => {
        const none = buildModeGuidance('none');
        expect(none).toContain('无玩家模式');
        expect(none).toContain('suggested_actions 必须返回空数组');
        expect(none).toContain('不要用“你”指代用户');

        const asCharacter = buildModeGuidance('character', cast[0]);
        expect(asCharacter).toContain('玩家只代入 **沈岚**');
        expect(asCharacter).toContain('绝不能替 沈岚 做决定');
        expect(asCharacter).toContain('suggested_actions 只能作为 沈岚 下一步');
        expect(buildModeGuidance('self')).toBe('');
    });

    it('角色视角的归档与进度卡不再把用户写进无玩家故事', () => {
        expect(buildCharacterMemoryLine('none', cast, 'a', '雨夜书房', '他们查明了真相')).not.toContain('阿明');
        expect(buildCharacterProgressLine('none', cast, 'a', '雨夜书房', '他们查明了真相')).not.toContain('阿明');
        expect(buildSessionMemoryLine('character', '沈岚、陈伯、林晚', '雨夜书房', '他们查明了真相', '阿明')).toBe('【沈岚、陈伯、林晚】一起玩了《雨夜书房》，发生了他们查明了真相');
        expect(buildSessionMemoryLine('self', '沈岚、陈伯', '雨夜书房', '他们查明了真相', '阿明')).toContain('【阿明】');
    });
});
