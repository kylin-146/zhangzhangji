import { afterEach, describe, expect, it, vi } from 'vitest';
import { DB } from './db';
import { ChatParser } from './chatParser';
import { applyScheduleChangeDirectives, applyAssistantScheduleChanges } from './scheduleChange';
import { applyA10ActivityResult, A10_RESULT_KIND } from './a10Activity';
import { emptyForumState, FORUM_STORAGE_KEY, readForumState } from './forum';
import { readWeChatAutonomyPermission } from './wechatAutonomy';

const id = () => `wechat-autonomy-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const profile = (charId: string, autonomy: Record<string, boolean>) => ({
    id: charId, name: '小满', wechatExperienceSettings: { autonomy },
} as any);
const toast = vi.fn();
afterEach(() => { vi.restoreAllMocks(); toast.mockClear(); });

describe('微信自主动作执行门禁', () => {
    it('每次执行读取最新角色设置，读取失败不执行', async () => {
        const charId = id();
        await DB.saveCharacter(profile(charId, { userSchedule: false }));
        expect(await readWeChatAutonomyPermission(charId, 'userSchedule')).toBe(false);
        await DB.saveCharacter(profile(charId, { userSchedule: true }));
        expect(await readWeChatAutonomyPermission(charId, 'userSchedule')).toBe(true);
        vi.spyOn(DB, 'getAllCharacters').mockRejectedValueOnce(new Error('storage unavailable'));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(await readWeChatAutonomyPermission(charId, 'userSchedule')).toBe(false);
    });

    it('用户日程权限关闭：纪念日和待确认约定都不写，正文仍保留', async () => {
        const charId = id();
        await DB.saveCharacter(profile(charId, { userSchedule: false }));
        const event = vi.spyOn(DB, 'saveAnniversary');
        const appointment = vi.spyOn(DB, 'addChatCalendarEvent');
        const contract = vi.spyOn(DB, 'saveContractTask');
        const text = await ChatParser.parseAndExecuteActions(
            '记得见面。[[ACTION:ADD_EVENT | 纪念日 | 2099-05-01]][[ACTION:ADD_EVENT | 看展 | 2099-05-02 13:00]]\n[[ACTION:CONTRACT | 日程 | 看展 | 2099-05-03 12:00]]',
            charId, '小满', toast,
        );
        expect(text).toBe('记得见面。');
        expect(event).not.toHaveBeenCalled();
        expect(appointment).not.toHaveBeenCalled();
        expect(contract).not.toHaveBeenCalled();
    });

    it('音乐权限关闭：既不加入一起听也不改歌单、不写音乐卡', async () => {
        const charId = id();
        await DB.saveCharacter(profile(charId, { musicShare: false }));
        const join = vi.fn(), add = vi.fn();
        const text = await ChatParser.parseAndExecuteActions('好听[[MUSIC_ACTION:join_and_add|雨天]]', charId, '小满', toast, {
            getListeningSnapshot: vi.fn(() => ({ songId: 123, name: '一首歌', artists: '歌手', album: '', albumPic: '', duration: 100, fee: 0 })),
            joinListeningTogether: join,
            addSongToCharPlaylist: add,
        });
        expect(text).toBe('好听');
        expect(join).not.toHaveBeenCalled();
        expect(add).not.toHaveBeenCalled();
        expect((await DB.getMessagesByCharId(charId, true)).filter(m => m.type === 'music_card')).toHaveLength(0);
    });

    it('自己日程权限关闭：正文和后台无正文两条落地路径均不存', async () => {
        const charId = id();
        await DB.saveCharacter(profile(charId, { ownSchedule: false }));
        const save = vi.spyOn(DB, 'saveDailySchedule');
        const char = { id: charId } as any;
        const text = await applyAssistantScheduleChanges('好。[[ACTION:CHANGE_SCHEDULE | 18:30 | 去公园]]', char);
        expect(text.cleanedText).toBe('好。');
        expect(text.rejectedReason).toBe('permission');
        const cloud = await applyScheduleChangeDirectives([{ startTime: '18:30', activity: '去公园' }], char);
        expect(cloud.rejectedReason).toBe('permission');
        expect(save).not.toHaveBeenCalled();
    });

    it('论坛权限关闭：后台结果正常销账但无帖子，旧角色缺省仍能发帖', async () => {
        const charId = id();
        await DB.saveAsset(FORUM_STORAGE_KEY, JSON.stringify(emptyForumState()));
        await DB.saveCharacter(profile(charId, { forumPost: false }));
        const result = (taskId: string) => ({ resultKind: A10_RESULT_KIND, taskId, activityKind: 'forum_post',
            charId, createdAt: Date.now(), title: '散步', text: '刚到家' });
        expect(await applyA10ActivityResult(result('denied'))).toBe(true);
        expect((await readForumState()).posts).toHaveLength(0);
        await DB.saveCharacter({ id: charId, name: '小满' } as any);
        expect(await applyA10ActivityResult(result('legacy'))).toBe(true);
        expect((await readForumState()).posts.map(post => post.id)).toEqual(['a10:legacy']);
    });
});
