# 私聊 · 聊天设置 · 进阶控制

聊天窗口「聊天功能 → 设置」（`ChatModals` 的 `chat-settings` 弹窗）新增可展开的「进阶控制」分区，内容来自 `components/chat/ChatAdvancedSettingsPanel.tsx`。下面这些只作用于当前私聊角色。

## 专属温度

- 字段：`CharacterProfile.chatAdvanced.temperatureEnabled / temperature`（`types.ts`，本机角色资料，`CARD_STRIPPED_FIELDS` 的 `chatAdvanced` 不随角色卡分享）。
- 界面：开关 + 0–2、步进 0.05 的 range。未开启时显示当前生效温度（角色独立 API 的 temperature，没有就是全局/默认 0.85）。开启后立即自动保存。
- 生效：`utils/characterApi.ts` 的 `resolveDialogueApi` 在合并全局/App/角色独立 API 后调用 `applyChatTemperatureOverride`，开启就覆盖返回对象的 `temperature`；因此所有通过它解析对话 API 的请求（本地私聊、主动消息、见面等）都会用该温度。

## 角色生图相关

这三项读写原有的 `RoleAppearance`（`utils/roleAppearance.ts`，存在 IndexedDB 的角色外貌记录，不在角色卡上）：

| 控件 | 字段 | 生效位置 |
|---|---|---|
| 启用角色生图 | `autoGenerate`（同时写 `autoGenerateExplicit: true`） | 现有 `readAiImagePolicy` / `generateAiImageForCharacter`：关闭后角色不再主动发图，被明确要求时仍可发图 |
| 朋友圈也生图 | 新增 `momentsAutoGenerate`（默认 true，旧记录缺字段视为 true） | `utils/friendFeedEmotion.ts` 的 `materializeAiImagesForEmotionPost`：关闭时直接返回 0，保留 `imageCards` 文字配图卡，不调用生图接口；聊天生图不受影响 |
| 启用角色专属生图预设 | `style.mode`：custom / inherit | 现有 `buildRolePortraitPrompt`：custom 时把该角色的额外画风、正负向提示、强度拼入；细节仍在神经链接 → 角色 → 生图与外貌 编辑 |

## 流式模式

- 字段：`chatAdvanced.streamMode`: `inherit`（跟随全局默认）/ `on` / `off`。
- 生效：`applyChatStreamOverride` 只在线性聊天路径调用：`hooks/useChatAI.ts` 的 `effectiveApi` 以及 `utils/chatTurnGeneration.ts` 的候选回复请求。线下见面/通话/其他 App 的请求不套这个覆盖；它不需要角色独立 API 也可设置。

## 演艺模式

- 字段：`chatAdvanced.actingMode`: `off`（默认）/ `light`（轻量）/ `director`（导演）。
- 生效：`utils/chatRequestPayload.ts` 在拼完输出风格提示后追加 `buildChatActingInstruction(...)`，仅当非 `appPrompt` 的聊天请求（本地私聊等）；轻量提醒先判断场景、按性格/关系和情绪延续自然反应，导演用更强、更连贯的场景与情绪指导。不额外调用 API、不改变流式或速度。对话模型只是收到更具体的提示，没有独立行为库。

## 没做的截图项

- 「角色可以拍视频发给我」：本机聊天没有角色视频消息类型与视频发送管线，这次没有加入，避免留下无效开关。
- 「演技质检」：截图底部只截到标题，没有可依据的开关与说明；本机也没有行为库与质检流程，这次没有加入。
- 截图里「关闭角色生图则只发中文字图」的替代机制：本机原本没有中文字图卡片，关闭后仍按既有规则（被明确要求时可以发图）而不是自动生成文字图。

## 测试

`utils/chatAdvancedSettings.test.ts` 覆盖归一化、温度/流式覆盖、`resolveDialogueApi` 专属温度和演艺提示；`utils/roleAppearance.test.ts` 与 `utils/friendFeedAiImages.test.ts` 补了 `momentsAutoGenerate` 开关；`chatRequestPayload`、`characterApi`、`aiImage` 原回归继续通过。
