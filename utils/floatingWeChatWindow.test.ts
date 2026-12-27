import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    closeFloatingWeChat,
    collapseFloatingWeChat,
    expandFloatingWeChat,
    getFloatingWeChatSnapshot,
    minimizeFloatingWeChat,
    openFloatingWeChat,
    resetFloatingWeChatForTests,
    restoreFloatingWeChat,
    subscribeFloatingWeChat,
} from './floatingWeChatWindow';

beforeEach(() => resetFloatingWeChatForTests());

describe('整机微信悬浮窗状态', () => {
    it('打开、收起、恢复、全屏、退出全屏共用同一个会话', () => {
        openFloatingWeChat();
        const opened = getFloatingWeChatSnapshot()!;
        expect(opened).toMatchObject({ mode: 'windowed' });

        minimizeFloatingWeChat();
        expect(getFloatingWeChatSnapshot()).toMatchObject({ mode: 'minimized', openedAt: opened.openedAt });
        restoreFloatingWeChat();
        expect(getFloatingWeChatSnapshot()).toMatchObject({ mode: 'windowed', openedAt: opened.openedAt });
        expandFloatingWeChat();
        expect(getFloatingWeChatSnapshot()).toMatchObject({ mode: 'fullscreen', openedAt: opened.openedAt });
        collapseFloatingWeChat();
        expect(getFloatingWeChatSnapshot()).toMatchObject({ mode: 'windowed', openedAt: opened.openedAt });
    });

    it('重新打开只恢复窗口形态，不重置会话时间；没有会话时操作是空操作', () => {
        expect(() => minimizeFloatingWeChat()).not.toThrow();
        expect(() => restoreFloatingWeChat()).not.toThrow();
        expect(() => expandFloatingWeChat()).not.toThrow();
        expect(() => collapseFloatingWeChat()).not.toThrow();
        expect(getFloatingWeChatSnapshot()).toBeNull();

        openFloatingWeChat();
        minimizeFloatingWeChat();
        const openedAt = getFloatingWeChatSnapshot()!.openedAt;
        openFloatingWeChat();
        expect(getFloatingWeChatSnapshot()).toMatchObject({ mode: 'windowed', openedAt });

        closeFloatingWeChat();
        expect(getFloatingWeChatSnapshot()).toBeNull();
        expect(() => closeFloatingWeChat()).not.toThrow();
    });

    it('状态变化只通知一次订阅者；相同状态不重复通知', () => {
        const listener = vi.fn();
        const off = subscribeFloatingWeChat(listener);
        openFloatingWeChat();
        expect(listener).toHaveBeenCalledTimes(1);
        openFloatingWeChat();
        expect(listener).toHaveBeenCalledTimes(1);
        minimizeFloatingWeChat();
        expect(listener).toHaveBeenCalledTimes(2);
        minimizeFloatingWeChat();
        expect(listener).toHaveBeenCalledTimes(2);
        expandFloatingWeChat();
        expect(listener).toHaveBeenCalledTimes(3);
        closeFloatingWeChat();
        expect(listener).toHaveBeenCalledTimes(4);
        off();
    });
});
