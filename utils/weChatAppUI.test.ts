import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('微信主界面', () => {
    const source = readFileSync('apps/WeChatApp.tsx', 'utf8');

    it('私聊和群聊沿用同一份合并会话列表，并带未读与会话搜索', () => {
        expect(source).toContain('loadWeChatConversations');
        expect(source).toContain('unreadMessages');
        expect(source).toContain('搜索聊天');
        expect(source).toContain('搜索联系人');
    });

    it('顶部有搜索、加号菜单和底部四个入口', () => {
        expect(source).toContain('aria-label="搜索"');
        expect(source).toContain('aria-label="更多"');
        expect(source).toContain('发起群聊');
        expect(source).toContain('添加朋友');
        expect(source).toContain('私聊');
        expect(source).toContain('RoleChatApp');
        expect(source).toContain('autoStartNew');
        expect(source).toContain("id: 'contacts', label: '通讯录'");
        expect(source).toContain("id: 'discover', label: '发现'");
    });

    it('发现页使用微信原生朋友圈页，不再嵌入旧微博布局', () => {
        expect(source).toContain("import WeChatMoments from './WeChatMoments'");
        expect(source).toContain('<WeChatMoments');
        expect(source).not.toContain('FriendFeedApp');
    });
});

describe('微信原生朋友圈', () => {
    const moments = readFileSync('apps/WeChatMoments.tsx', 'utf8');

    it('读取微博同一份内容数据，并支持同步发帖和评论', () => {
        expect(moments).toContain('readFriendFeed');
        expect(moments).toContain('subscribeFriendFeed');
        expect(moments).toContain('publishFriendPost');
        expect(moments).toContain('commentOnFriendPost');
        expect(moments).toContain('data-wechat-comment-button');
        expect(moments).toContain('评论朋友圈');
        expect(moments).toContain('friendPostImages');
        expect(moments).toContain('发表朋友圈');
        expect(moments).toContain('朋友圈封面');
        expect(moments).toContain('FriendFeedCoverEditor');
        expect(moments).toContain('更换朋友圈封面');
        expect(moments).toContain('coverEditorOpen');
    });

    it('不再提供跳回旧微博朋友圈的设置入口', () => {
        expect(moments).not.toContain('AppID.FriendFeed');
        expect(moments).not.toContain('朋友圈设置');
    });

    it('复用桌面微博的下拉刷新入口', () => {
        expect(moments).toContain('useFriendFeedPullRefresh');
        expect(moments).toContain('refreshFriendWeibo');
        expect(moments).toContain('refreshFriendFeed');
        expect(moments).toContain('useFriendFeedPullRefresh(scrollerRef');
        expect(moments).toContain('data-wechat-pull-status');
        expect(moments).toContain("pullDistance >= 42 ? '松开刷新' : '下拉刷新'");
    });
});

describe('微信原生我页面', () => {
    const me = readFileSync('apps/WeChatMe.tsx', 'utf8');

    it('有资料头、微信号和真实微信的入口', () => {
        expect(me).toContain('微信号：');
        expect(me).toContain('服务');
        expect(me).toContain('收藏');
        expect(me).toContain('朋友圈');
        expect(me).toContain('视频号');
        expect(me).toContain('小店与卡包');
        expect(me).toContain('表情');
        expect(me).toContain('设置');
    });
});
