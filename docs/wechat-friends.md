# 微信 · 新消息与添加好友

## 入口

微信首页右上角「＋」→「新消息」或「添加朋友」都进入同一个全屏页（`components/wechat/WeChatNewMessagePage.tsx`）。页面有「寻找联系人」搜索框、「陌生人与小号」的「角色可以主动来加你」开关、「新对话默认先加好友」开关、创建群聊、角色私聊，以及按角色分组（`CharacterProfile.groupId` → `DB.getCharacterGroups()`）排列的联系人列表。

「新对话默认先加好友」写回既有全局设置 `wechat_experience_global_v1.relationship.newChatsRequireFriend`；「角色可以主动来加你」是同对象的 `relationship.allowStrangerRequests`（默认 true）。设置面板更新全局关系时合并字段，不能把另一项覆盖掉。

## 发起群聊 → 只显示创建群聊

微信「＋ → 发起群聊」和新消息页的「创建群聊」都走 `WeChatApp.startGroupCreation()`：关闭微信菜单，用 `appShortcutLaunch.request({ appId: AppID.GroupChat, action: 'createGroup' })` 打开群聊 App。`GroupChat` 的 `useAppShortcut` 收到 `action === 'createGroup'` 后进入 `createOnly`（`data-group-create-only`）分支，只渲染「创建群聊」页（群聊名称、成员分组筛选、群友编辑和底部创建按钮），不会渲染「群聊列表」；从独立群聊入口打开时仍保持原来的列表 + 创建弹窗。

创建页的返回按钮和系统返回都走 `leaveCreateOnlyGroup`：有来源 App（微信）时 `closeApp()` 回微信，否则回群聊列表。满足「群名 + 至少 2 名成员」后 `await createGroup(...)` 返回刚创建的群，直接切到 `view='chat'` 进入新群聊；校验失败或写入失败分别留在创建页并弹原来的错误提示。群聊列表右上角原有的「＋」仍然打开原 Modal，不改变独立群聊 App 的既有行为。

## 新角色不再直接进入微信聊天

- `WeChatApp` 的 `visibleConversations` 只保留 `kind !== 'char'`（群聊、角色私聊）和 `relations[id].status === 'friend'` 的角色会话；陌生人、pending、blocked 都不显示在微信首页。
- `loadWeChatConversations` 仍然装载全部会话，过滤在页面层，便于重新加好友后立即出现。
- 新建角色在 `utils/wechatRelations.ts` 的首次迁移 `migrateLegacyWeChatFriends` 之后没有关系记录，`readWeChatRelation` 返回 stranger；旧角色在迁移时已写成 friend，不受影响。
- `openCharacter` 读最新关系：不是好友就跳到添加好友页（blocked 提示拉黑）；是好友才走原有的聊天闸门并进入聊天。通讯录里陌生人/申请中的按钮也改成打开添加好友页，不再一键直接置 pending。
- 悬浮微信里成为好友后发消息仍在悬浮窗内用 `chatRoute` 渲染（见上一个悬浮微信改动）；普通微信则打开 `AppID.Chat`。

## 添加好友流程

`components/wechat/WeChatFriendRequestPage.tsx`，数据存在 `WeChatRelation.requestThread`（`WeChatFriendRequestMessage[]`，最多 40 条、每条 600 字，旧关系缺失时归一化为空数组）。

1. 用户输入验证消息发送：`appendWeChatFriendRequestMessage(charId, {role:'user',...})`，stranger 变 pending；已拉黑不变状态。
2. `utils/wechatFriendRequestAI.ts` 的 `generateWeChatFriendReply` 用角色的对话 API（角色独立 API 优先，否则当前对话 API）让角色以本人语气回复。提示词加入角色人设、简短验证对话，以及：愿意通过就在最末尾另起一行写 `[[PASS]]`（也认 ACCEPT / 通过 / 同意）。
3. 带通过标记 → 回复正文去掉标记后追加为 character 消息，再 `passWeChatFriendRequest` 把状态改成 friend；没有标记 → 仍是 pending，界面提示「对方还没有通过验证，可以继续聊几句，或直接成为好友」。
4. 没有配置 API 或请求失败时用本机兜底：一定回一句符合人设的简短文字，约 32% 概率通过；其余等用户继续发或点「直接成为好友」。`[[SILENT]]` 与此流程无关。
5. 用户随时可点「直接成为好友」→ `passWeChatFriendRequest`。成为好友后页面底部只留「发消息」，验证对话仍保留可回看。

## 陌生人主动来加你

`utils/proactiveMessageRunner.ts` 到点的角色如果 `readWeChatRelation` 还是 stranger，不会发普通主动消息；当 `allowStrangerRequests` 开着（默认）会用 `appendWeChatFriendRequestMessage` 以角色身份写入一条「嗨，我是 XX，可以加个好友吗？」的申请。于是「新消息」列表该角色显示「请求加你」，点进去就是上面的验证对话，可回复或直接成为好友。设为 pending/blocked 或其他非 stranger 状态时不会重复发。随机抽人的主动消息流程仍只考虑已配置「主动消息」的角色，不受这条影响。

## 没迁过来的原 App 专属项

截图里的「小号」和角色后面的「NPC 21 ⌄」计数是原 App 的账号/分组概念，本机没有对应数据模型，这次没有实现；页面仍用「陌生人与小号」入口文字里的陌生人和 `CharacterProfile.groupId` 的真实角色分组。

## 测试

`utils/wechatRelations.test.ts` 覆盖 requestThread 归一化/追加/通过；`utils/wechatFriendRequestAI.test.ts` 覆盖 `[[PASS]]` 接受、问句保持 pending 与无 API 本机兜底；`utils/proactiveMessageRunner.test.ts` 覆盖到点陌生人变成 incoming 好友申请。
