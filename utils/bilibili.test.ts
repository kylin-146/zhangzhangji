import { describe, expect, it } from 'vitest';
import {
    BILIBILI_STORAGE_KEY, bilibiliPlaceholderCover, creatorSettingFor, defaultBilibiliState, defaultCreatorSetting,
    isWithinActiveHours, parseBilibiliState, pickDueCreatorAction,
} from './bilibili';

const localNoon = new Date(2026, 0, 1, 12, 0, 0).getTime();
const localNight = new Date(2026, 0, 1, 2, 0, 0).getTime();

describe('bilibili local state', () => {
    it('defaults every character to both AI switches on and uses the shared store key', () => {
        expect(BILIBILI_STORAGE_KEY).toBe('bilibili_v1');
        expect(defaultCreatorSetting()).toEqual({ autoVideo: true, autoLive: true });
        expect(creatorSettingFor(defaultBilibiliState(), 'char-1')).toEqual({ autoVideo: true, autoLive: true });
    });

    it('reads active hours including windows that cross midnight', () => {
        expect(isWithinActiveHours('08:00', '23:00', localNoon)).toBe(true);
        expect(isWithinActiveHours('08:00', '23:00', localNight)).toBe(false);
        expect(isWithinActiveHours('22:00', '06:00', localNight)).toBe(true);
    });

    it('picks only one due AI action per app open and honors switches', () => {
        const state = defaultBilibiliState();
        expect(pickDueCreatorAction(state, [{ id: 'char-1', name: '甲' }], localNoon)).toEqual({ charId: 'char-1', action: 'video' });
        expect(pickDueCreatorAction(state, [{ id: 'char-1', name: '甲' }], localNight)).toBeNull();

        const liveOnly = defaultBilibiliState();
        liveOnly.creators['char-1'] = { autoVideo: false, autoLive: true, lastLiveAt: localNoon - 3600_000 };
        expect(pickDueCreatorAction(liveOnly, [{ id: 'char-1', name: '甲' }], localNoon)).toBeNull();
        liveOnly.creators['char-1'].lastLiveAt = localNoon - 7 * 3600_000;
        expect(pickDueCreatorAction(liveOnly, [{ id: 'char-1', name: '甲' }], localNoon)).toEqual({ charId: 'char-1', action: 'live' });
    });

    it('normalizes corrupt optional data and expires old lives on read', () => {
        const state = parseBilibiliState(JSON.stringify({
            videos: [{ title: '保留这条', authorName: '甲' }, { description: '缺少标题会被丢弃' }],
            lives: [{ title: '旧直播', hostName: '甲', status: 'live', endsAt: 1 }],
            intervalMinutes: 5,
            activeStart: 'bad',
            activeEnd: '23:00',
        }), localNoon);
        expect(state.videos).toHaveLength(1);
        expect(state.videos[0].kind).toBe('video');
        expect(state.videos[0].authorId).toBe('player');
        expect(state.lives[0].status).toBe('ended');
        expect(state.intervalMinutes).toBe(60);
        expect(state.activeStart).toBe('08:00');
        expect(parseBilibiliState('not json')).toEqual(defaultBilibiliState());
    });

    it('has a local fallback cover that needs no image model', () => {
        expect(bilibiliPlaceholderCover('甲')).toMatch(/^data:image\/svg\+xml/);
    });
});
