import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('微信入口的私聊皮肤', () => {
    const chat = readFileSync('apps/Chat.tsx', 'utf8');
    const wechat = readFileSync('apps/WeChatApp.tsx', 'utf8');
    const header = readFileSync('components/chat/WeChatChatHeader.tsx', 'utf8');
    const input = readFileSync('components/chat/ChatInputArea.tsx', 'utf8');
    const css = readFileSync('components/chat/wechatChatSkin.css', 'utf8');

    it('微信里全屏和悬浮窗都走 WeChatApp 自己的聊天路由，并带微信皮肤', () => {
        expect(wechat).toContain('<Chat {...(floating ? { floatingChat: wechatChat } : { wechatChat })} chatWindowActive weChatSkin />');
        expect(wechat).toContain('setChatRoute({ kind: \'char\', characterId: character.id })');
        expect(wechat).not.toContain('else openWeChatDestination(AppID.Chat)');
        expect(chat).toContain('wechatChat?:HomePhoneChatProps');
        expect(chat).toContain('data-wechat-chat-skin');
    });

    it('顶栏保留悬浮窗，标题和返回在微信样式内，其他功能收进菜单', () => {
        expect(header).toContain('aria-label="返回微信"');
        expect(header).toContain('aria-label="微信悬浮窗"');
        expect(header).toContain('aria-label="聊天信息"');
        expect(header).toContain('角色设置');
        expect(header).toContain('角色与状态');
        expect(chat).toContain('requestFloatingWeChatChat');
    });

    it('输入栏改成语音在左、表情和＋在右，输入文字时最右变成发送', () => {
        expect(input).toContain('data-wechat-composer');
        expect(input).toContain('切换语音输入');
        expect(input).toContain('input.trim() ?');
        expect(input).toContain('aria-label="发送文字"');
        expect(input.indexOf('切换语音输入')).toBeGreaterThan(-1);
    });

    it('微信绿自己气泡、白色对方气泡和灰色底只作用在微信皮肤', () => {
        expect(css).toContain('.wechat-chat-skin .sully-bubble-user');
        expect(css).toContain('background-color: #95ec69 !important');
        expect(css).toContain('background-color: #ffffff !important');
        expect(css).toContain('background-color: #ededed !important');
        expect(chat).toContain("const weChatRootClass = 'wechat-chat-skin");
    });
});
