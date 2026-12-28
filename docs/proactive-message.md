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

## 测试

`utils/proactiveMessage.test.ts` 覆盖设置归一化、间隔／退让／主动度、计数、三种闸和提示词；`utils/proactiveMessageRunner.test.ts` 用 mock 的 DB 与生成器覆盖到点生成、真人模式节流和每日上限。
