import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    closeFloatingChat,
    collapseFloatingChat,
    expandFloatingChat,
    getFloatingChatSnapshot,
    minimizeFloatingChat,
    openFloatingChat,
    resetFloatingChatForTests,
    restoreFloatingChat,
    subscribeFloatingChat,
} from './floatingChatWindow';

beforeEach(() => resetFloatingChatForTests());

describe('悬浮聊天窗口会话', () => {
    it('缩小、重新打开、全屏、退出全屏都保持同一个角色和会话时间', () => {
        openFloatingChat('char-a');
        const opened = getFloatingChatSnapshot()!;
        expect(opened).toMatchObject({ characterId: 'char-a', mode: 'windowed' });

        minimizeFloatingChat();
        expect(getFloatingChatSnapshot()).toMatchObject({ characterId: 'char-a', mode: 'minimized', openedAt: opened.openedAt });
        restoreFloatingChat();
        expect(getFloatingChatSnapshot()).toMatchObject({ characterId: 'char-a', mode: 'windowed', openedAt: opened.openedAt });
        expandFloatingChat();
        expect(getFloatingChatSnapshot()).toMatchObject({ characterId: 'char-a', mode: 'fullscreen', openedAt: opened.openedAt });
        collapseFloatingChat();
        expect(getFloatingChatSnapshot()).toMatchObject({ characterId: 'char-a', mode: 'windowed', openedAt: opened.openedAt });
    });

    it('同角色重新打开只唤醒原会话，换角色才替换会话', () => {
        openFloatingChat('char-a');
        minimizeFloatingChat();
        const openedAt = getFloatingChatSnapshot()!.openedAt;
        openFloatingChat('char-a');
        expect(getFloatingChatSnapshot()).toMatchObject({ characterId: 'char-a', mode: 'windowed', openedAt });

        openFloatingChat('char-b');
        expect(getFloatingChatSnapshot()).toMatchObject({ characterId: 'char-b', mode: 'windowed' });
        expect(getFloatingChatSnapshot()!.openedAt).toBeGreaterThanOrEqual(openedAt);
    });

    it('关闭后清空；空角色不建立会话；没有会话时收起/全屏是空操作', () => {
        expect(() => minimizeFloatingChat()).not.toThrow();
        expect(() => restoreFloatingChat()).not.toThrow();
        expect(() => expandFloatingChat()).not.toThrow();
        expect(() => collapseFloatingChat()).not.toThrow();
        expect(getFloatingChatSnapshot()).toBeNull();

        openFloatingChat('   ');
        expect(getFloatingChatSnapshot()).toBeNull();

        openFloatingChat('char-a');
        closeFloatingChat();
        expect(getFloatingChatSnapshot()).toBeNull();
        expect(() => closeFloatingChat()).not.toThrow();
    });

    it('状态变化只通知一次订阅者；相同状态不重复通知', () => {
        const listener = vi.fn();
        const off = subscribeFloatingChat(listener);
        openFloatingChat('char-a');
        expect(listener).toHaveBeenCalledTimes(1);
        openFloatingChat('char-a');
        expect(listener).toHaveBeenCalledTimes(1);
        minimizeFloatingChat();
        expect(listener).toHaveBeenCalledTimes(2);
        minimizeFloatingChat();
        expect(listener).toHaveBeenCalledTimes(2);
        expandFloatingChat();
        expect(listener).toHaveBeenCalledTimes(3);
        closeFloatingChat();
        expect(listener).toHaveBeenCalledTimes(4);
        off();
    });
});
