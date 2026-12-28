# 微信里的私聊窗口皮肤

从微信会话列表、通讯录或新消息页点开好友私聊时，聊天不再跳去独立 Chat App，而是在 `apps/WeChatApp.tsx` 的 `chatRoute` 里渲染 `<Chat … weChatSkin />`。全屏微信传 `wechatChat`，整机微信悬浮窗里的聊天仍传 `floatingChat`；两者都带 `weChatSkin`。所以在微信里返回会回到微信列表，而不是桌面的 Chat App。`Chat` 的 `homePhone`、独立 Chat、群聊均未开启这个皮肤。

## 顶栏

`components/chat/WeChatChatHeader.tsx`：浅灰底、左侧返回箭头（有未读时显示灰色数量胶囊）、居中角色备注名（点击仍是原「角色与状态」入口）、右侧保留 **微信悬浮窗** 按钮和「···」菜单。菜单里保留「角色设置」「角色与状态」「让对方回复/停止生成」；真正的生成入口仍受「发送按钮代替生成按钮」设置约束。选择消息多选态仍走原来的 ChatHeader。

全屏微信里点悬浮窗，会通过 `requestFloatingWeChatChat(characterId)` 把当前角色交给悬浮微信：已挂载的悬浮微信监听 `floating-wechat-open-chat` 事件，未挂载的新 WeChatApp 用 `peekFloatingWeChatChatRequest()` 做初始 chatRoute，挂载后 `consumeFloatingWeChatChatRequest()` 清掉待办。没有当前聊天时从微信首页缩成悬浮窗的行为不变。

## 聊天区

`Chat.tsx` 的 `isWeChatSkin` 只覆盖根背景、bubble 主题、MessageItem 的展示 props 和输入栏：

- 根背景固定 `#ededed`，不套用户角色聊天背景/自定义主题 CSS；`activeTheme` 在皮肤内合成为微信绿自己气泡 `#95ec69`、白对方气泡 `#ffffff`、黑字 `#111111`、6px 圆角、无背景图、无尾巴、无装饰。
- 两个 MessageItem 入口（正式消息和流式预览）都传 `avatarShape='rounded' avatarSize='large' avatarMode='every_message' bubbleVariant='wechat' showTimestamp='never'`。微信皮肤下不显示时间条。
- `components/chat/wechatChatSkin.css` 仅在 `.wechat-chat-skin` 下覆盖 `.sully-bubble-user/.sully-bubble-ai` 的边框、内边距、背景和文字色；头像槽靠上，头像方形 6px 圆角。
- 消息仍是原来的 MessageItem：长按、回复、选择、翻译、语音、收藏、转发等操作都在。

## 底部输入栏

`components/chat/ChatInputArea.tsx` 新增 `weChatSkin` 变体（其他入口不传，默认 false）。微信皮肤下：

- 左边圆形语音按钮，打开原语音输入；输入框右侧还有麦克风快捷入口。
- 白色圆角输入框；右边依次是表情按钮、最右按钮。
- 输入框为空时最右是圆形「＋」（聊天功能面板）；有文字时变为绿色「发送」；开启「发送按钮代替生成」时仍按原样在失焦时显示生成按钮。
- 原表情面板、动作面板、语音输入对话框、表情联想、自动回复倒计时都沿用；只是按钮位置和类名换成微信式。

## 相关改动与兼容

- `apps/WeChatApp.tsx`：`openCharacter` / `openFriendChat` 统一 setChatRoute；不再通过 `openApp(AppID.Chat)` 跳出。
- `apps/Chat.tsx`：新增 `wechatChat?: HomePhoneChatProps`、`weChatSkin?: boolean`；`activeCharacterId`、`chatSurfaceActive`、前台订阅、上下文 `homePhoneContext`、空角色返回和关闭路径都兼容 `wechatChat`。`activeApp` 仍是微信，所以不能只看 `activeApp === AppID.Chat`。
- `utils/floatingWeChatWindow.ts`：新增 `requestFloatingWeChatChat`、`peekFloatingWeChatChatRequest`、`consumeFloatingWeChatChatRequest` 和事件 `floating-wechat-open-chat`。测试重置时一并清空 pending。
- 旧 WeChat 的 `ChatHeaderShell`、普通 Chat 的头部/气泡/输入样式、全站主题自定义 CSS 逻辑没有删除。

## 测试

`utils/wechatChatSkin.test.ts` 检查微信路由、顶栏悬浮窗/返回/菜单、输入栏的＋→发送切换、绿白气泡和灰色底；`utils/floatingWeChatWindow.test.ts` 补了悬浮聊天待办消费一次后清空。浏览器实际验证了从微信打开聊天后背景 `#ededed`、自己 `#95ec69`、对方 `#ffffff`、返回微信列表、输入时＋变发送、表情/动作面板仍可打开，以及点悬浮窗后悬浮微信里仍显示同一段聊天。
