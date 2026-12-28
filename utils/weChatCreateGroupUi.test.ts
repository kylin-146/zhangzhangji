import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('微信发起群聊直接进入创建页', () => {
    const wechat = read('apps/WeChatApp.tsx');
    const group = read('apps/GroupChat.tsx');
    const os = read('context/OSContext.tsx');
    const shortcuts = read('utils/navigationShortcuts.ts');

    it('加号菜单的发起群聊和新消息页的创建群聊都发一次性 createGroup 意图', () => {
        expect(wechat).toContain('const startGroupCreation = () => {');
        expect(wechat).toContain("appShortcutLaunch.request({ appId: AppID.GroupChat, action: 'createGroup' })");
        expect(wechat).toContain('onCreateGroup={startGroupCreation}');
        expect(wechat).toContain('role="menuitem" onClick={startGroupCreation}');
        expect(wechat.match(/onClick=\{startGroupCreation\}/g)).toHaveLength(1);
        expect(wechat).not.toContain('role="menuitem" onClick={() => { setPlusMenuOpen(false); openWeChatDestination(AppID.GroupChat); }}');
        expect(shortcuts).toContain("action?: 'createGroup'");
    });

    it('群聊 App 收到意图后走只渲染创建页的 createOnly 分支，不渲染群聊列表', () => {
        expect(group).toContain("if (intent.action === 'createGroup') {");
        expect(group).toContain('setCreateOnly(true);');
        expect(group).toContain('setModalType(\'create\');');
        expect(group).toContain('data-group-create-only="true"');
        const marker = group.indexOf('if (createOnly && modalType === \'create\') {');
        const listMarker = group.indexOf('群聊列表', marker);
        expect(marker).toBeGreaterThan(-1);
        expect(listMarker).toBeGreaterThan(marker);
        expect(group.slice(marker, listMarker)).toContain('renderCreateGroupFields()');
        expect(group.slice(marker, listMarker)).not.toContain('groups.map(');
    });

    it('创建成功后回到新群聊；返回键/返回按钮回来源微信或群聊列表', () => {
        expect(group).toContain('const created = await createGroup(tempGroupName, Array.from(selectedMembers), npcs);');
        expect(group).toContain("setActiveGroup(created);");
        expect(group).toContain("setView('chat');");
        expect(group).toContain('const leaveCreateOnlyGroup = () => {');
        expect(group).toContain('if (createOnly) leaveCreateOnlyGroup();');
        expect(os).toContain('createGroup: (name: string, members: string[], npcs?: GroupNpc[]) => Promise<GroupProfile>;');
        expect(os).toContain('return newGroup;');
    });
});
