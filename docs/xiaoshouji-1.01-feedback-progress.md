# 蟑蟑机 1.01 版本客户反馈处理记录

日期：2026-12-25　工程：`SullyOS-dev` / `work/ui-art-integration@609769c`

> 源码统一使用 `D:\Desktop\wh\模拟手机软件\SullyOS-dev`。旧的 `D:\Desktop\wh\接单\模拟手机软件\SullyOS-dev` 副本已删除；旧分支打出的 2026-12-24 APK 已作废。

## 当前结果

本轮 12 项客户反馈均已落地源码改动，后续补充反馈 14、17–19 已处理。AI 发图相关及关键回归 13 个测试文件、187 项通过；此前角色私聊/微信/身份/朋友圈相关 8 个测试文件、151 项通过，提示词/用户空间相关 11 个测试文件、81 项通过。全仓 TypeScript 仍有既有错误，本轮改动文件未见新增诊断。一条与本轮改动无关的既有静态守卫（`contextPipeline.test.ts` 指向 `apps/A02LiveApp.tsx` 未自备召回）仍失败；其余运行的相关回归通过。

已从正确分支重新打包客户端测试 APK（debug 签名）：`蟑蟑机_1.01优化_客户端测试包_2026-12-25.apk`，包名 `com.xiaoshouji.dev`，版本 1.0 (1)，SHA-256 `928622D6D6D693CF96967851B914227A49F970B1FF4E2393ED66C5553BB55F95`；已覆盖安装并在模拟器上用本地模拟对话/生图服务验证了“文字回复 + AI 图片 + 本地图片消息 + 每日计数”。

| 序号 | 客户反馈 | 当前状态 |
|---|---|---|
| 1 | 进入聊天软件时的开屏动画删除 | 已移除聊天入场遮罩、应用内 BootSequence、AppLoading 动画、Android 启动图图标和纯色等待；实测启动期间显示系统桌面直至锁屏绘制，无纯色/白屏/黑屏过渡 |
| 2 | 悬浮窗缩小、自由拖动、顶部/底部拖动条、完整聊天窗口 | 窗口约 320×460，可拖动；悬浮聊天使用完整 Chat，不再按家园蟑蟑机简化 |
| 3 | 边缘滑动逐级返回 | 跨 App 返回栈 + App 内可见返回按钮兜底；模拟器实测神经链接角色详情→角色列表→桌面连续两次左边缘滑动逐级返回 |
| 4 | 查手机的角色手机页面 | 加实体手机壳；若客户指另一套界面，需要截图确认 |
| 5 | 朋友圈并入、群聊与私聊合并 | 新增微信 App（私聊/群聊/通讯录/发现/我），朋友圈从发现进入；旧入口从桌面隐藏；群聊管理从微信内按钮进入 |
| 6 | 抽卡模型设置移入设置、测试连接和保存 | 已从卡池主界面移到系统设置 → 角色卡池模型；卡池主界面仅保留抽卡和生成；地址/密钥/模型测试连接与保存持久化沿用原资产，组件测试和模拟器界面验证通过 |
| 7 | 角色设置参照蟑蟑机 | 首版：角色设定新增「生图与外貌」，有基础画风、外貌/视觉锚点、角色画风覆盖、脸部基准、生图库、立绘生成；卡池/同人/直播生图已接入基础画风与角色设置。全局自定义画风预设、参考脸提交等仍待补 |
| 8 | 私聊逐条显示 | 关闭流式预览，完成后按条延迟落库 |
| 9 | 二手主界面像闲鱼、AI 批量商品 | 黄色顶栏、搜索、分类、双列商品卡、交易抽屉；按用户要求停止继续生成，已将现有 24 张可用 Muse 商品图随包内置并首次自动上架（模拟器内合计 26 件，含原有 2 件）；卡片与详情显示商品图；保留 AI 文本批量上架 |
| 10 | 同人创作 AI 生成文章或图片 | AI 生成文章、AI 生成封面，列表/详情显示封面 |
| 11 | 角色直播 AI 生成、角色/随机路人发布图文视频 | 直播台词 AI 沿用；图文投稿支持 AI 文案/配图与“我/角色/随机路人”投稿人 |
| 12 | 论坛 AI 生成按钮 | 发帖页增加 AI 生成草稿 |

## 后续补充反馈 14

| 序号 | 客户反馈 | 当前状态 |
|---|---|---|
| 14 | 聊天（私聊/群聊）与朋友圈接入 AI 生图，AI 角色可按谈话内容发图，可主动也可被动 | 已改（源码+测试+模拟器本地模拟服务验证）：新增共享生图模块，复用「设置 → 角色卡池模型」的图片模型和角色「生图与外貌」中的外貌/视觉锚点；私聊和群聊支持角色按对话生成图片并发送，支持被动请求图 `SEND_IMAGE` 和主动发图 `SEND_IMAGE_AUTO`（受角色「允许自动生图」开关和每日上限约束）；朋友圈 AI 动态的配图描述会生成真实本地图片并替换文字配图卡，失败/未开开关时保留文字卡兜底。模拟器实测模型输出标签后，正文中标签被剥离，图片以本地 blob 消息保存并显示，每日计数 +1 |

## 后续补充反馈 17–19

| 序号 | 客户反馈 | 当前状态 |
|---|---|---|
| 17 | 角色之间私聊并入微信 | 微信加号新增「私聊」；选择两个角色后创建/打开会话；会话列表标题为两角色名组合并带「角色私聊」标签；窗口常驻「角色私聊、旁观者」提示；旧角色私聊桌面图标隐藏，旧聊天记录保留；模拟器已验证加号发起与从列表打开 |
| 18 | 朋友圈背景图片设置 | 微信朋友圈封面新增「换封面」；复用本地选图、居中裁切、保存和恢复默认；封面仍保存在现有 `coverImages.user` 数据；模拟器已验证选图保存与恢复默认 |
| 19 | 角色聊天把用户认成另一个角色 | 在角色上下文和回复末尾加入身份边界，明确当前角色、当前用户和其他角色是不同的人；角色私聊提示明确用户只是旁观者；用户资料「在TA面前的我」改名若与另一角色同名会警告并显示称呼预览，可清空专属文字资料。已核对模拟器当前两个角色：未设置角色专属用户资料，无同名覆盖冲突；该数据下角色私聊旁观场景被误读为主要可能。客户实际两个角色的数据仍需导出复验 |

## 主要代码入口

- 聊天入场、逐条显示：`apps/Chat.tsx`、`hooks/useChatAI.ts`
- 悬浮聊天：`components/chat/FloatingChatHost.tsx`、`components/chat/FloatingChatWindow.css`
- 全局返回、微信入口：`context/OSContext.tsx`、`apps/WeChatApp.tsx`、`utils/wechatConversations.ts`、`apps/Launcher.tsx`、`constants.tsx`
- 角色私聊：`apps/RoleChatApp.tsx`、`features/roleChat/storage.ts`、`utils/relationshipChat.ts`
- 朋友圈封面：`apps/WeChatMoments.tsx`、`apps/FriendFeedCover.tsx`
- 身份边界：`utils/context.ts`、`utils/characterResponsePrinciples.ts`、`utils/userPersona.ts`、`components/character/CharacterUserPersonaEditor.tsx`、`components/user/PerCharAvatarPicker.tsx`
- AI 发图：`utils/aiImage.ts`、`utils/applyAssistantPostProcessing.ts`、`utils/chatPrompts.ts`、`hooks/useChatAI.ts`、`utils/chatRequestPayload.ts`、`apps/GroupChat.tsx`、`utils/groupChat/dispatch.ts`、`utils/friendFeedEmotion.ts`、`utils/roleAppearance.ts`
- 角色设置与生图：`components/character/CharacterAppearancePanel.tsx`、`utils/roleAppearance.ts`、`apps/Character.tsx`、`utils/characterCardPool.ts`、`components/settings/CardPoolModelSettingsSection.tsx`
- 二手：`apps/SecondhandApp.tsx`
- 论坛/同人/直播 AI：`apps/ForumApp.tsx`、`apps/FanworksApp.tsx`、`apps/a02/SubmissionPanel.tsx`、`utils/aiTextGeneration.ts`、`utils/fanworks.ts`
- 查手机外壳：`apps/CheckPhone.tsx`
- 已二改内容表：`D:\Desktop\wh\接单\模拟手机软件\client-deliverables\蟑蟑机_已二改内容表_2026-12-25.docx`

## 还需确认 / 后续增强

1. **角色设置**：目前是《内置画风预设》的角色设置首版。全局自定义画风预设管理、角色“指定全局预设”、参考脸图真正提交、跨入口缓存等还属于后续增强；AI 聊天/朋友圈生图的每日上限已经接入，旧版「允许自动生图」记录升级后默认开启，用户仍可手动关闭。
2. **查手机**：如果客户指的是家园中的另一套角色手机弹窗，而不是查手机 App 里的角色手机页面，需要客户发截图对齐。
3. **群聊**：角色与角色私聊已并入微信；群聊建群/管理仍从微信内的“群聊”按钮进入旧群管理页。
4. **身份误判复验**：代码已加提示词边界与用户资料重名提示；客户实际两个角色的人设/记忆/专属用户资料还需复验，以确认是否存在数据串身份。
5. **AI 真实可用性**：文本 AI 使用真实对话模型，生图使用「设置 → 角色卡池模型」里的图片模型；需在设备上配置后验收。本轮已验证本地模拟服务全链路；云端 Workers 即时对话/定时主动消息仍走 Worker 的标签分段，Worker 会剥离未知标签，本轮未改 Worker，因此图片发图只在本地即时私聊、群聊和朋友圈自动动态链路验证；若云端聊天也要发图，需要同步更新并部署 Worker 标签白名单。
6. **打包**：已重新打包，使用 debug 签名的客户端测试包；正式发布签名包不在本轮范围。
