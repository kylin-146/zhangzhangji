# 应用改名 · 锁屏上滑动画 · 交换日记入口（2026-12-28）

## 应用显示名

| AppID（内部不变） | 原显示名 | 新显示名 |
|---|---|---|
| `AppID.Character` | 神经链接 | 塑灵 |
| `AppID.MemoryPalace` | 记忆宫殿 | 思链 |
| `AppID.CheckPhone` | 查手机 | 信号寻回 |
| `AppID.Novel` | 笔友会 | 晋江文学城 |
| `AppID.Cooking` | 做饭 | -伴餐链路 |

以用户原话为准，`AppID.Cooking` 的新名字保留开头的连字符。`constants.tsx` 的 `INSTALLED_APPS` 是桌面图标、搜索、快捷入口、使用统计和组件库显示名的来源；内部 `AppID`、存储键、备份字段、路由 ID 全部不变，所以已有角色、日记、手机数据、聊天记录不受影响。

应用内主标题也同步：`Character.tsx` 的深色列表抬头、设置弹窗供助读的名字；`MemoryPalaceApp.tsx` 的主标题为「思链」和 `THOUGHT LINK`；`NovelApp.tsx` 书柜顶栏为「晋江文学城」；`A04CookingApp.tsx` 无角色时的标题为「-伴餐链路」。`CheckPhone.tsx` 的页面文案、API 调用 meta `appName` 与设置 aria-label 统一为「信号寻回」。部分跨 App 的旧概念文案（提示词、历史变更说明、旧文档的别名）仍未全部机械替换，统一由手册开头的改名对照解释。

## 锁屏上滑动画

`components/PhoneShell.tsx` 的锁屏现在：

- `onPointerMove` 跟随手指向上：`lockDragY = min(0, clientY - startY)`，锁屏本身 `translate3d(0, y, 0)`；松手不到 64px（且要竖向大于横向 ×1.15）就回弹。
- 达到阈值、或按 Enter/Space，调用 `slideUnlockFromLockScreen`。若支持 `document.startViewTransition`，用 `flushSync` 在回调里调用原来的 `unlockFromLockScreen`（含一次性的通知权限申请和 `unlock()`），View Transition 的旧 `root` 快照执行 420ms 向上滑出，新主屏幕已在下面；CSS 在 `components/os/lockScreenTransition.css`，只选择 `::view-transition-old(root)`，`new(root)` 不动。
- `prefers-reduced-motion: reduce` 禁用动画直接解锁。旧 WebView 或没有 View Transition 时，用 Web Animations API 对锁屏元素做同一段 380ms 位移，动画结束/500ms 保险后解锁；都没有就直接解锁。View Transition 还有 1400ms 安全清理（`skipTransition` + 复位），避免后台无帧时卡住 `lockLeavingRef`。
- 拖动期间 `transition: none`；未达阈值时 `transition: transform 220ms …` 回弹。锁屏状态在解锁完成后清除拖动距离，下次锁屏不会偏移。

## 交换日记先选日记本

`apps/JournalApp.tsx` 的 `mode` 本来就是 `useState<'select' | 'calendar' | 'write'>('select')`，但旧的在 `activeCharacterId` 变化时的挂载 effect 会自动 `setSelectedChar(active)` → `setMode('calendar')` → `loadDiaries`，导致一进交换日记直接进了最近激活角色的日记。现在该 effect 只加载贴纸，不再因当前角色自动跳转：

- 从桌面正常点「交换日记」或重置应用，先到「选择日记本」页（角色本子网格、分组筛选、外观按钮仍在）。
- 点一本日记本 → 原来的 `handleCharSelect` 仍设当前角色并进她的日历。
- 从带角色参数的快捷方式进入（`useAppShortcut` / `ShortcutAppID.Journal`）仍直接进该角色的日历；返回时：贴纸/选中贴纸 → 日记列表 → 日记本选择。

## 测试

`utils/uiRenameLockJournal.test.ts` 覆盖：五组显示名映射、应用内标题、`PhoneShell` 的拖动/View Transition/flushSync/回弹/减少动效，以及 `JournalApp` 默认 `select` 和去掉自动 `setMode('calendar')` 的入口 effect。同步更新了旧名断言：`characterClassification`、`neuralLinkSettingsUi`、`characterNeuralUi`、`checkPhoneRedesign`、`checkPhoneSyncUI`、`navigationSlotPicker`、`memoryPalaceNavigation`。
