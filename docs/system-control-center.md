# 全局控制中心与消息通知

2026-12-28 新增，挂在 [`components/os/SystemEdgePanels.tsx`](../components/os/SystemEdgePanels.tsx) 上，位于 `PhoneShell` 解锁后的最外层（`z-index: 85`，高于普通 App 和 Toast）。两个面板用 `useModalOpenMarker` 登记为全屏模态，打开期间桌面悬浮球会按 `docs/ui-conventions.md` 的约定让开；锁屏直接返回锁屏视图，不显示这两个入口。

## 手势

| 起点 | 动作 | 结果 |
|---|---|---|
| 其他 App · 网页版：屏幕顶栏**右半边** | 向下拖动并松手 | 控制中心 |
| 其他 App · 网页版：屏幕顶栏**左半边** | 向下拖动并松手 | 消息通知 |
| 其他 App · Android / iOS 安装包：自家状态栏下方**右上角** | 向下拖动并松手 | 控制中心 |
| 其他 App · Android / iOS 安装包：自家状态栏下方**左上角** | 向下拖动并松手 | 消息通知 |
| 桌面 Launcher：**上半屏**右半边 | 向下拖动并松手 | 控制中心（原生包避开物理顶边，从状态栏下方起） |
| 桌面 Launcher：**上半屏**左半边 | 向下拖动并松手 | 消息通知（原生包避开物理顶边，从状态栏下方起） |
| 桌面 Launcher：**下半屏** | 向下滑动 | 原有的全局应用搜索（不再抢上半屏的顶栏下拉） |
| 面板顶部空白处（打开时） | 向上滑、点一下；或点底部收起、Esc | 关闭面板 |

**为什么原生包和网页版的手势起点不一样：** 手机物理顶边是 Android/iOS 系统保留的通知栏下拉区，触摸在进入 WebView 之前已经被 SystemUI 消费；普通 App 没有受支持的权限去禁用或截获它（隐藏状态栏也只是视觉隐藏，手势仍归系统）。所以不是在网页里加个 `preventDefault()` 就能抢回来。原生包改用 [`utils/edgeGesture.ts`](../utils/edgeGesture.ts) 的独立命中区：从 `.sully-statusbar` 实际底边 + 10px 起、下限 46px、向下 88px；横向只取屏幕左右两侧的角落（`max(72px, min(122px, 27% 屏宽))`），中央内容留给正常滚动。命中区里的 `button / a / input / textarea / select / [role=button] / [role=link] / contenteditable` 不拦截，点击照常。原生包第一次解锁后会弹一次提示，说明要从时钟下方左右角开始滑。

网页版仍按原规则：取 `.sully-statusbar` 实际底边 + 6px，下限 38px、上限 90px，整个左/右半边都是起点；不依赖 `--chrome-top` 的 `calc()` 字符串恰好可 `parseFloat`。拖到一半时面板从屏幕上方跟着下来（`transform: translateY(calc(-100% + 距离))`，`transition: none`），松手达到 `clamp(68px, 10% 视口高, 110px)` 或速度足够才完全打开；否则 340ms 弹回。原生包触发区同样适用这组跟手/回弹阈值。物理顶边依然会由系统先响应，**不要把 APK 里的起点放在物理顶边**；如果还是拉出了手机系统的控制栏，说明手指起落进了系统顶边区，往下挪一点、改从时间/电量行下方的角落开始即可。

桌面的命中区和其它 App 不同：`apps/Launcher.tsx` 的全局应用搜索只接**屏幕下半部分起手**的向下滑动（`isLauncherSearchSwipeStart`，以 Launcher 自身矩形中线为界，边界归搜索）；`SystemEdgePanels` 在 `activeApp === AppID.Launcher` 时把上半屏整块分给面板，左半屏 → 消息通知、右半屏 → 控制中心。上下两半在 50% 视口处严格分开（`clientY >= viewportHeight / 2` 归搜索），避免同一次下滑同时触发两个功能。桌面原生包仍避开物理顶边：从 `max(46, 状态栏底+10)` 到半屏；其它 App 则保留上一段的边栏短命中/角落规则，避免挡住内容滚动。

## 控制中心

文件：[`components/os/ControlCenterPanel.tsx`](../components/os/ControlCenterPanel.tsx)、样式 [`components/os/systemPanels.css`](../components/os/systemPanels.css)、偏好 [`utils/controlCenterSettings.ts`](../utils/controlCenterSettings.ts)。

- 玻璃背景、圆角大卡片、左连接组（飞行/蜂窝/Wi-Fi/蓝牙/热点/VPN）与右音乐卡；音乐卡直接读 `MusicContext` 的当前歌曲、播放状态，上一首/播放暂停/下一首可用。
- 中段是方向锁定、屏幕镜像、专注模式、亮度和音量竖向滑块。滑块可拖动、点轨、方向键 ±5%、Home/End；数值立即写入本机偏好。
- 「快捷组件」网格来自 `settings.items`，用户可以点「编辑」或左上角 `＋` 进入自定义：点已有组件移除，从「功能组件」或搜索到的「应用快捷方式」添加。应用列表来自 `INSTALLED_APPS`（改名后的「塑灵」「思链」等会显示新名）。编辑可「恢复默认」，改动立即 `saveControlCenterSettings`。
- 应用快捷方式点击后先关闭控制中心，再 `openApp(appId)`；默认带了塑灵、交换日记、设置的快捷方式，也可以注入任意其他已安装 App。
- 顶部电源键调用新增的可选 OS 方法 `lock()`，回到锁屏；没有该方法时给一行本地模拟提示。
- 所有连接开关、专注模式、录制、低电量、手电筒、计时器等**只控制本机模拟状态**，不调用真实系统硬件；配色、激活态、Wi-Fi/蜂窝/蓝牙的视觉与参考图一致。亮度/音量值目前也只记录在偏好中，未覆盖真实屏幕硬件。

偏好存 `localStorage['sully.control-center.v1']`，结构 `{ items, builtins, quick, brightness, volume }`；只属于当前设备，不随备份导入导出。默认 `items`：`flashlight / screenRecording / lowPower / timer / app:character / app:journal / app:settings`。旧的坏数据或未知组件会自动回退默认或被过滤。

## 消息通知

文件：[`components/os/NotificationCenterPanel.tsx`](../components/os/NotificationCenterPanel.tsx)、时间线 [`utils/systemNotificationCenter.ts`](../utils/systemNotificationCenter.ts)。

- 视觉沿用参考图：左上日期/大字当前时间/运营商、右上齿轮与设备状态、半透明大圆角通知卡片、底部清空 `×`。时间用 `useOS().virtualTime`，与状态栏一致。点击齿轮打开设置；点角色通知设当前角色并 `openApp(AppID.Chat)`；点系统提醒打开产生它的 App（若有）。
- 数据来自全局 `systemNotificationCenter` store，通过 `useSyncExternalStore` 订阅，面板打开后 `markSystemNotificationsRead`。底部 `×` 清空所有通知；点顶部空白/上滑，或点底部「收起」退出。空态有专属样式。
- 最多保留 80 条，存在 `localStorage['sully.system-notifications.v1']`（只存标题、正文预览、App、角色 ID、时间、条数、已读；不存头像）。不随云同步或用户备份。
- 合并：同一角色在 10 分钟内连续新消息合为最新一条，正文取最新，`count += 1`；`toast` 系统提醒按「当前 App + 消息前 100 字」做同样合并。`formatSystemNotificationTime` 输出「刚刚 / N分钟前 / HH:mm / 昨天 / M月D日」。

### 新消息从哪里来

1. `context/OSContext.tsx` 的 `recordIncomingPhoneMessage` 在三个真实入口统一记录：定时消息到点（scheduled messages）、`active-msg-received` 主动消息、本地聊天回复 `replyArrived`。无论当下是否正在看该角色聊天，都会进通知中心；是否弹原顶部横幅、是否加未读保持原逻辑不变。
2. `addToast` 在原有 3 秒顶部提示之外追加一条 `kind: 'system'` 提醒，并用 `activeAppRef.current`（不是会过期的闭包 `activeApp`）取当前 App，避免长时间注册的事件处理器给错应用名。消息文案经既有的 `shortenOutputLimitText` 缩短。
3. 其它独立通知组件（微博新互动横幅、本地系统 Notification、推送）没有改各自的发信方式；它们的「消息」是否进通知中心取决于有没有走上面两个入口。要做第二批接入时优先补 `FriendFeedNotification` 和微信私聊等，不要改推送去重逻辑。

## 验证

- 使用统计：入口无属性事件 `打开控制中心`／`打开消息通知`，组件开关 `切换控制中心功能`，连接开关 `切换控制中心连接`，自定义动作 `自定义控制中心`，应用快捷方式 `使用控制中心应用快捷方式`；属性只取代码写死的枚举，清单在 [`docs/analytics.md`](./analytics.md) 末尾。不上传通知正文、角色名、应用名、组件布局等本机内容。
- 新增：`utils/systemNotificationCenter.test.ts`（合并/持久化/订阅/已读/移除/清空/时间）、`utils/controlCenterSettings.test.ts`（默认组件、注入应用保存重读、飞行模式、坏设置回退）、`utils/systemPanelsUi.test.ts`（挂载/左右手势/回弹/自定义/来源接线）。
- 浏览器实测：右侧顶栏下拉出控制中心并滑入、左侧出通知中心、WiFi/手电筒状态保存、自定义加入「思链」快捷方式并点击打开、电源键回锁屏；通过真实 `active-msg-received` 事件注入两条「阿蟑」消息（合并 count=2）和一条 `memory-palace-processing` toast；点击角色通知打开对应私聊；刷新后重新打开，自定义快捷方式和通知仍在。
