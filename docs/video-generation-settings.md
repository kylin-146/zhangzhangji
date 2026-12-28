# 设置 · 视频生成与 API 分类拆分

## API 配置拆成独立设置行

`apps/Settings.tsx` 的「API 配置」大卡片不再用页签装所有配置。设置根列表现在有独立行：

- 对话 API
- 识图 API
- 视频理解 API
- 决策模型
- API 调用记录
- 视频生成（新增）
- 角色卡池模型（原本就在外面）

每个 `SettingsSection` 用自己的 `title` 作为 iOS 二级页的 key，根列表一行进入一页。`iosSettingsNav` 的色板新增了这些标题；`SettingsSection` 的聚焦别名也同步更新：

- `requestSettingsFocus('api')` → 打开「对话 API」；带 `detail='logs'`（桌面 API 用量组件）→ 打开「API 调用记录」
- `requestSettingsFocus('vision')` → 打开「识图 API」
- `requestSettingsFocus('video')` → 打开「视频理解 API」（原视频理解设置，功能不变）
- 首次引导的初始详情从旧的「API 配置」改为「对话 API」

悬浮球设置仍沿用 `SETTINGS_SHORTCUTS` 的旧显示名（`api: 'API 配置'`），悬浮页照旧把 `section === 'api'` 的所有 API 分区一起展示，避免改掉已有快捷槽位。`docs/api-settings-design.md` 中「调用记录与页签并列」的旧描述仅适用于拆分前；对话/识图的预设、自动保存、备份和凭据同步逻辑未动。`utils/visionSettings.test.ts` 已改用 `requestSettingsFocus('vision')` 进入识图区。

## 新的视频生成配置

存储：`utils/videoGenerationSettings.ts`，IndexedDB `assets` 表的 `sully_video_generation_settings_v1` 行，JSON 文本。

字段：

- `enabled`：设置里的总开关（顶部 Switch；接口行里的「关闭」按钮与它同步）
- `provider`：`seegen | reapi | veo | openai`，对应界面上的 SeeGen、reAPI、Gemini Veo、OpenAI Compatible
- `baseUrl / apiKey / model`：当前手动填写的接口
- `positivePrompt / negativePrompt`：默认是截图里的写实电影光英文提示词与排除卡通/模糊等的负向提示词；空字符串表示用户主动清空
- `interfacePresets[]`：每条 `{id,name,provider,baseUrl,apiKey,model}`；在下拉里选择会填入当前接口，`存为预设` 用输入的名称保存（同名覆盖）
- `promptPresets[]`：每条 `{id,name,positivePrompt,negativePrompt}`；选择会填入正负向提示词，`存为预设` 同名覆盖
- `selectedInterfacePresetId / selectedPromptPresetId`：选中项；解析时指向不存在的预设会被丢弃，变成手动输入

安全与迁移：`utils/backupSecrets.ts` 的 `STORE_SECRETS.assets.rows` 登记了这个键，`apiKey` 以 `API_KEY` 规则被识别；整份备份关闭「导出包含 API 密钥」时，当前接口和接口预设里的密钥都会被去掉。旧记录/损坏 JSON 用默认设置；字段缺失保留默认。输入长度有界（接口地址 1000、模型 200、密钥 500、提示词 4000、预设 ID 120、名称 60），预设最多 30 条。

界面：`components/settings/VideoGenerationSettingsSection.tsx`，`data-video-generation-settings`。顶部保存按钮调用 `saveVideoGenerationSettings`；选择接口后需点「保存」。API 密钥复用 `ApiSecretInput`（点开独立应用框，按「应用」才写进草稿）；地址、模型、提示词复用 `ApiInput/ApiTextarea`。界面还有 `启用视频生成` 的公共 `Switch`、`接口预设` / `提示词预设` 下拉、`存为预设`、`改为手动填写`、可收起的说明。

**边界**：本轮只完成「设置 → 视频生成」的配置、预设与保存，以及 API 配置拆分。没有加入实际向厂商提交视频任务、下载/播放视频、角色发视频或视频通话的聊天管线；`启用视频生成` 目前只保存开关，不会擅自发付费请求。接入生成时请沿用这里的 `baseUrl/apiKey/model/provider` 并从全局设置读配置，不要走对话 API 槽位。

## 测试

`utils/videoGenerationSettings.test.ts` 覆盖默认、归一化、无效预设/悬空选中项、保存读取与提示词拼接；`utils/visionSettings.test.ts` 覆盖拆分后的识图聚焦路径；`navigationBall`、`navigationSlotPicker`、`backupSecrets` 原回归通过。
