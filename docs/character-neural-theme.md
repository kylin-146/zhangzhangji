# 神经链接 · 夜间星图列表

`apps/Character.tsx` 的列表页（`view === 'list'`）改成深色星图风格，详情编辑页仍保留原来的浅色表单，避免改动高密度的角色设定表单。列表页根节点是 `.character-neu-screen`（`characterNeuralDark.css`），背景是黑蓝底 + 玫瑰/紫色低对比 radial gradient，星点用重复的 radial-gradient 画，无动画、无大面积 blur。

## 布局与交互

- **顶栏**：左侧返回桌面按钮（`closeApp`），中间 `✦ 神经链接 ✦`，右侧「人物关系」胶囊（`openApp(AppID.Relationships)`）。
- **栏目**：保留 `CHARACTER_LIST_TABS` 的「角色」「NPC」两栏和数量。`switchListTab` 会把轮播索引重置到当前激活角色（若有）并保留原有的清空搜索/滚动到顶行为。
- **工具行**：左侧「目前有 N 位角色 / NPC」，右侧三个深色圆角图标：搜索、轮播/网格切换、设置。轮播/网格 preference 存 localStorage `os_character_neural_layout`（`stage` / `grid`），默认 `stage`。
- **轮播**：`components/character/CharacterNeuralStage.tsx`。中间当前角色大卡 224×316，两侧是前后角色卡（缩放 0.82、旋转 ±4°、透明度 55%），点击侧卡或底部左右圆形箭头切换；点中间卡 / Enter / Space 进入详情；卡片右上是删除按钮（仍走 `requestDeleteCharacter` 的确认流程）。中间卡左上角显示「当前角色」/「已连接」/「NPC」。底部显示角色名和 `x / total`。说明文字是「左右切换 · 点中间卡片进入」，未宣称触摸滑动。
- **网格**：工具行的 `SquaresFour` 切换。角色卡改为竖版封面图（`CharacterCard`，192 左右的双列网格），暗色渐变、名字、简介、当前角标和删除按钮。有分组时沿用原来的分组折叠逻辑和 `expandedGroups`（折叠条换成深色）；无分组时仍用每页 6 个的 `charPage` 分页和左右翻页按钮。
- **搜索**：搜索输入、清空、取消仍是原来的 `showSearch` / `searchQuery` 逻辑；结果按「角色」「NPC」两段两列网格显示，保留 `aria-label="${label}搜索结果"` 和「没有找到匹配的角色或 NPC」。
- **底部**：「＋ 创建角色」按钮仍调用 `openCreateMenu`（创建角色/创建 NPC/批量创建 NPC 的菜单不变）；「导入角色」仍触发 `cardImportRef` 的 `handleImportCard`；`CharacterLinkActions` 的「从其他用户载入角色」保留，只是移到暗色底部的链接区。

## 兼容与入口

- 旧的 `ToolButton` 组件和浅色列表卡片已从列表页移除；详情页、创建菜单、设置弹窗、`CharacterLinkActions` 弹窗、手办柜等仍不改功能与布局。
- 关系星图/人物关系入口仍在列表右上角，只是从图标按钮变成文字胶囊；`relationshipEntry.test.ts` 已改为校验新按钮。
- `characterClassification.test.ts` / `neuralLinkSettingsUi.test.ts` 改为校验夜间星图的新控件、轮播/网格以及搜索入口；`characterSearch.test.ts` 的英文大小写/全角用例本身与本次 UI 无关，仍按原逻辑运行。
- 新增源测试 `utils/characterNeuralUi.test.ts` 覆盖夜间底、轮播卡片、删除入口、侧卡切换、空状态与底部按钮。

## 浏览器验收

实际打开神经链接：圆角深色顶栏、白色选中栏目、深色圆角工具按钮、中间角色大卡和两侧残影卡、左右箭头、底部创建/导入；点「下一个角色」从阿蟑切到陆砚辞，点中间卡进入详情，返回列表仍保持陆砚辞；切网格显示 3 个角色卡，切 NPC 栏目显示 2 个 NPC；搜索「陆」返回「角色搜索结果」1 个；取消搜索回到列表。截图保存在 `交付安装包/神经链接-夜间星图-预览.png`（轮播）与 `神经链接-网格视图-预览.png`（网格）。
