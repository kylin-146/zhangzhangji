import { describe, expect, it } from 'vitest';
import { emptyBilibiliSocialState, parseBilibiliSocialState, recordBilibiliVisit, sendBilibiliMessage, toggleBilibiliFan, toggleBilibiliWatchLater } from './bilibiliSocial';

describe('bilibili social state', () => {
    it('recovers old or damaged data without inventing fans', () => {
        expect(parseBilibiliSocialState(null)).toEqual(emptyBilibiliSocialState());
        expect(parseBilibiliSocialState('{oops')).toEqual(emptyBilibiliSocialState());
        expect(parseBilibiliSocialState('{"fans":["char-a","char-a",3,""],"history":["one","one","two"]}'))
            .toEqual({ fans: ['char-a'], history: ['one', 'two'], watchLater: [], messages: {} });
    });
    it('persists ordered unique visits and reversible fan relationships', () => {
        const visited = recordBilibiliVisit(recordBilibiliVisit(recordBilibiliVisit(emptyBilibiliSocialState(), 'a'), 'b'), 'a');
        expect(visited.history).toEqual(['a', 'b']);
        const followed = toggleBilibiliFan(visited, 'char-a');
        expect(followed.fans).toEqual(['char-a']);
        expect(toggleBilibiliFan(followed, 'char-a').fans).toEqual([]);
        const queued = toggleBilibiliWatchLater(visited, 'a');
        expect(toggleBilibiliWatchLater(queued, 'a').watchLater).toEqual([]);
        const sent = sendBilibiliMessage(visited, 'guest', '  你好  ', 123);
        expect(sent.messages.guest[0]).toMatchObject({ text: '你好', createdAt: 123 });
        expect(parseBilibiliSocialState(JSON.stringify(sent)).messages.guest[0].text).toBe('你好');
    });
});
