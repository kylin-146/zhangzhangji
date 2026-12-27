# 协议阅读页

首次进入的「使用前请确认」许可拦截页，以及进入主屏后的「使用与授权说明」弹窗均已删除。新设备打开应用后直接进入正常解锁/主屏流程，不再需要勾选年龄或点击「同意并继续」「我已知悉，继续使用」。

- 旧版确认页组件 `components/legal/LegalConsentGate.tsx` 已删除；`appEntry.tsx` 直接挂载 `DatabaseGuard + App`。
- `components/PhoneShell.tsx` 不再有 `DisclaimerPopup`、`showDisclaimer` 或确认按钮。内部仍会静默记录一次设备首次使用并标记当前版本公告已读，避免把旧更新说明推给新用户；这只是兼容与启动流程状态，不显示任何授权弹窗，也不阻止进入。
- 旧键 `sullyos_notice_legal_consent_v1` 仍作为设备级历史记录排除在备份与用户空间继承之外；`sullyos_disclaimer_accepted` 也保留为内部静默标记供首次统计告知和旧导入恢复识别，不再绑定任何 UI。

## 谁会看到

没有前置许可页。首次启动确认、使用与授权说明不再出现；若构建配置了邀请码授权，独立的 `LicenseGate` 邀请码授权流程仍按原规则工作。使用统计首次告知（仅在统计启用时）、新手引导、其他一次性版本公告仍按原有顺序出现。

## 协议正文

正文仍是仓库里的 `legal/privacy-policy.md` 和 `legal/user-agreement.md`，以 `?raw` 打包进应用，由 `utils/legalMarkdown.ts` 解析，只支持 `#`～`###` 标题、段落、`- ` 无序列表（不嵌套）和 `**加粗**`，其余写法原样显示为文字。救援模式指引（`docs/amsg2-rescue-guide.md`）也用这套解析和阅读页，改解析时两边一起看。

阅读页（`components/legal/LegalDocumentPage.tsx`）全屏、自带滚动，固定浅色，和设置页一个色调，不受聊天装扮影响。阅读时挂到 `document.body`，盖在 蟑蟑机 状态栏上面；顶部按 `--safe-top` 让位。

## 打开协议的入口

- 网页版网址直达：在应用地址后加 `?legal=privacy` 或 `?legal=terms`，只显示对应正文，不启动应用的后台服务和弹窗。应用商店后台要填的隐私政策网址仍可用这个。
- 设置里不提供「关于」入口；设置最底部只留版本信息与浅色小字落款「蟑蟑机-原作糯米机」。

## 测试

`utils/legalConsent.test.ts` 检查启动入口不再挂载确认页、历史键仍不进备份、网址参数仍识别；`utils/legalMarkdown.test.ts` 检查协议正文解析。`utils/startupPopupChain.test.ts` 与 `utils/firstUseGuide.test.ts` 检查授权弹窗不再出现且引导仍能正常接续。
