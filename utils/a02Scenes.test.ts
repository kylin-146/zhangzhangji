// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../types';
import { CharacterScene, scenePortrait } from '../apps/a02/CharacterScene';
import { segmentLiveScript } from '../apps/A02LiveApp';
// @ts-ignore — existing JS cooking module has no declaration.
import { makeDish } from '../apps/room3d/cooking.js';

const character = (sprites: Record<string, string>, activeSkinSetId?: string) => ({
    id: 'same-character', name: '小满', avatar: '', sprites, activeSkinSetId,
    dateSkinSets: [{ id: 'outfit', name: '新装', sprites: { normal: 'https://example.test/new.png' } }],
} as unknown as CharacterProfile);

describe('A02 共享角色与场景', () => {
    it('立绘换图/换套装后直播与用餐场景读同一角色新值，并恢复待机', () => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const host = document.createElement('div');
        const root = createRoot(host);
        try {
            const first = character({ normal: 'https://example.test/old.png' });
            const updated = character({ normal: 'https://example.test/old.png' }, 'outfit');
            expect(scenePortrait(first)).toBe('https://example.test/old.png');
            expect(scenePortrait(updated)).toBe('https://example.test/new.png');
            act(() => root.render(React.createElement(CharacterScene, { character: first, speaking: true })));
            expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.test/old.png');
            expect(host.querySelector('.a02-character-speaking')).not.toBeNull();
            act(() => root.render(React.createElement(CharacterScene, { character: updated, speaking: false })));
            expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.test/new.png');
            expect(host.querySelector('.a02-character-speaking')).toBeNull();
        } finally { act(() => root.unmount()); vi.unstubAllGlobals(); }
    });
    it('chibi 不会误当成直播与用餐的立绘', () => {
        expect(scenePortrait(character({ chibi: 'blobref:small' }))).toBeUndefined();
    });
    it('直播只播放已输入台词；用餐反馈由实际选择的菜品决定', () => {
        expect(segmentLiveScript('  第一段  \n\n第二段  ')).toEqual(['第一段', '第二段']);
        expect(segmentLiveScript('')).toEqual([]);
        expect(makeDish(['tomato', 'egg'], ['salt']).name).toBe('番茄炒蛋');
        expect(makeDish(['mushroom'], ['pepper']).feedback).toContain('蘑菇');
    });
});
