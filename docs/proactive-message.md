# 角色主动来找你

设置 →「角色消息」→「主动消息」：按角色勾选后，角色可以不等用户先开口，自己主动来发私聊消息。全部在本机判断和生成，不需要主动消息 2.0 的 Worker；和 `awayMessage`（离开后消息）、`proactiveReply`（发完消息后的自动回复）是三件独立的事。

## 设置与存储

数据存在 `CharacterProfile.proactiveMessage`（`types.ts`）：字段存在就表示这个角色参与，删除字段（×）即关闭。不随角色卡分享（`utils/characterCard.ts` 的 `CARD_STRIPPED_FIELDS`）。`utils/proactiveMessage.ts` 的 `resolveProactiveMessageSettings` 统一归一化：

| 字段 | 含义 | 默认 |
|---|---|---|
| `level` | 固定主动频率档位：`low` 低（4 小时）/ `normal` 中（2 小时）/ `high` 高（1 小时） | `normal` |
| `realPersonMode` | 真人模式：忽略固定间隔，由模型看人设和关系决定这次要不要找你 | `false` |
| `backoff` | 退让程度：`low` 低调 / `normal` 普通 / `high` 热情；不回复时把等待拉长 | `normal` |
| `initiative` | 主动度，-40..40（步进 20）；正数缩短间隔、负数拉长 | `0` |
| `limitEnabled` / `limitPerDay` | 开启后按本机自然日限次（1–20，界面给 1–10） | 关 / 3 |

## 判定

`proactiveMessageDue(input)` 是唯一的时间闸：

- 固定模式：`now - lastMessageAt >= proactiveMessageGapMs(settings, unansweredCount)`。基础间隔 × `(1 - initiative/100)` × 退让系数；退让系数为 `低调 1+0.75×未回次数`、`普通 1+0.4×`、`热情 1+0.15×`。间隔下限 15 分钟。
- 真人模式：至少距上一条消息 5 分钟，且距上次检查 ≥ `realPersonCheckGapMs(...)`（基础 30 分钟，同样受主动度／退让影响）；到点后由模型自己决定这次说不说。
- 开了「限制主动次数」：今天已主动发的次数达到上限就直接不检查。

`unanswered` 是上一条用户消息（按时间戳）之后、带 `metadata.proactiveMessage === true` 的主动消息条数；`today` 是本机自然日内的同标记条数。一次主动消息包含几条气泡只生成一次，仍然算一次。用户发消息后 `unanswered` 归零，但 `today` 仍算。

## 生成

- `context/OSContext.tsx` 在数据加载完成时挂一个每 5 分钟一次的扫描；页面可见且不是 `document.hidden` 时才会调用 `runLocalProactiveMessages`。页面加载和切回前台也会扫一次。
- `utils/proactiveMessageRunner.ts` 逐角色检查：没设置、NPC、正在和这个角色见面／通话／打开 TA 的聊天或同行时跳过；每个角色有 10 分钟失败冷却。每次尝试前记下 `localStorage` 的 `sully-proactive-message-check-v1:<charId>`（真人模式的节流，也给固定模式避免同一刻重复）。
- 真正生成复用 `utils/awayMessage.ts` 的 `runLocalProactiveTurn`：同一份 `buildFirePack` 提示词、同一套 `applyAssistantPostProcessing` 落库、同样的 `active-msg-received` 未读／提示。`purpose` 是「角色主动消息」，`proactiveKind` 是 `self`，metadata 打 `proactiveMessage: true`。
- `buildProactiveMessageInstruction` 填入【本次任务】：固定模式请角色自然发出；真人模式告诉它不想开口就只输出 `[[SILENT]]`，`place` 看到这个标记返回空数组，不落库、不提示。
- 生成完成前若用户已经发来新消息、角色配置被删除、进入同行或正打开聊天，`stillWanted` 返回 false，整轮作废。

## 后台活动（全局）

同一页的「后台活动」是全局设置，存在 `localStorage` 的 `sully-role-activity-v1`（`utils/roleActivitySettings.ts`，随用户空间隔离）。每项变化即时保存，不需要 Worker。

| 界面项 | 字段 | 生效方式 |
|---|---|---|
| 开启后台活动 | `enabled` | 关掉后 `runLocalProactiveMessages` 直接返回，不再自动生成；已保存配置保留 |
| 检测间隔 | `checkIntervalMinutes`（5–720，默认 60） | 两次真正扫描至少间隔这么久；OSContext 的定时器仍每 5 分钟叫一次，但被这个闸挡住 |
| 离开够久就自动弹出 | `awayPopupEnabled`、`awayThresholdMinutes`（10–1440，默认 120） | 没有新用户消息超过阈值时，不等角色自己的固定间隔，直接允许一次检查；用每角色的 `lastCheck` 和全局检测间隔防重 |
| 勿扰时间 | `quietHoursEnabled`、`quietStartMinutes`、`quietEndMinutes` | 按设备当地时间的时段判定（跨零点支持）；时段内扫描直接返回。手动回复、主动回复不走这道闸 |
| 自动生图（封面） | `autoCoverImage` | 生成时再读该角色 `readAiImagePolicy`：配置了生图模型且允许自动生图时，把 AI 发图说明和 `[[SEND_IMAGE_AUTO: …]]` 的提示拼进本次任务，让角色有合适画面时顺带发一张封面；否则只发文字 |
| 显示活动提示气泡 | `showActivityTip` | `runLocalProactiveTurn` 的 `silentNotice`。关掉后消息照常落库，但不派发 `active-msg-received`（不弹提示、不加未读） |
| 后台主动消息专属 API | 只读展示当前 `apiConfig.model` | 生成时沿用角色的独立 API，没有则用当前对话 API（`resolveDialogueApi`） |
| 立即试看 | `previewLocalProactiveMessage(characterId, deps)` | 忽略总开关、检测间隔、勿扰和固定间隔，立刻让第一个已配置角色生成一条；没有配置 API 等失败会在设置里提示 |
| 往期主动消息 | 无持久状态 | 展开时按角色读取最近消息，筛出 `metadata.proactiveMessage === true` 的最近 30 条，显示角色名、时间和正文摘要 |
| 随机抽人主动找你 | `randomPickEnabled`、`randomPickPerDay`（1–10）、`randomPickExcludedIds` | 每天首次扫描时，从最近 30 天内聊过、没有单独配置主动消息、且不在排除名单里的角色随机抽 N 位（Fisher–Yates）；每次扫描最多发一条，发过记到同日 `sully-proactive-message-random-pick-v1` 的 `done`；抽取名单当天固定 |

随机抽取的角色使用默认的主动消息节奏（固定模式、普通退让、主动度 0）。它发出来的消息同样带 `proactiveMessage: true`。所有预置字段和「检测间隔」不会隐式迁移到主动消息 2.0 的云端任务；这两套互不影响。

## 测试

`utils/proactiveMessage.test.ts` 覆盖设置归一化、间隔／退让／主动度、计数、三种闸和提示词；`utils/proactiveMessageRunner.test.ts` 用 mock 的 DB 与生成器覆盖到点生成、真人模式节流、每日上限、总开关／勿扰／提示开关、全局检测间隔、立即试看和随机抽取；`utils/roleActivitySettings.test.ts` 覆盖全局设置归一化和勿扰时段。
