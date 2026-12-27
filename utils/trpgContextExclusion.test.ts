import { describe, expect, it } from 'vitest';
import type { CharacterProfile, UserProfile } from '../types';
import { ContextBuilder } from './context';

const user = { name: '用户甲', bio: '玩家档案' } as UserProfile;
const character = {
    id: 'a', name: '陈伯', avatar: '', description: '', systemPrompt: '角色正文',
    memories: [], mountedWorldbooks: [], impression: '用户甲看起来可疑', userPersona: '用户甲',
} as unknown as CharacterProfile;

describe('无玩家 TRPG 的上下文隔离', () => {
    it('excludeUser 会移除当前用户档案、当前关系与身份边界', async () => {
        const normal = await ContextBuilder.buildCoreContext(character, user, true, undefined, { skipUserProfile: true });
        expect(normal).toContain('对话身份边界');
        expect(normal).toContain('用户甲');

        const isolated = await ContextBuilder.buildCoreContext(character, user, true, undefined, { skipUserProfile: true, excludeUser: true });
        expect(isolated).not.toContain('用户甲');
        expect(isolated).not.toContain('玩家档案');
        expect(isolated).not.toContain('对话身份边界');
        expect(isolated).not.toContain('私密档案');
        expect(isolated).not.toContain('我所认识的同一个用户');
        expect(isolated).not.toContain('互动对象 (User)');
    });

    it('共享舞台在 includeUser=false 时只保留角色世界设定', () => {
        const scene = ContextBuilder.buildGroupSharedScene([character], user, [], 'apps.trpg', false);
        expect(scene.text).not.toContain('用户甲');
        expect(scene.text).not.toContain('互动对象 (User)');
        expect(scene.text).toContain('角色档案');
    });
});
