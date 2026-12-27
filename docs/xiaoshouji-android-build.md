# 蟑蟑机 Android 构建与安装

当前 Android 包名为 `com.xiaoshouji.dev`，与 SullyOS 原包名 `com.aetheros.simulator` 分开。2026-12-22 在 Windows、JDK 17、Android SDK 34、Build-Tools 34.0.0、Gradle 8.2.1 下生成并校验 debug APK。源码分支 `work/xiaoshouji-foundation`，构建前核对 `git rev-parse HEAD` 与工作树状态。

## D 盘构建

以下命令在 PowerShell 运行，`$root` 改成当前源码目录。Java、SDK、Gradle 缓存和签名文件全部指向 D 盘；Node / pnpm 仍按本机安装路径使用。首次运行要通过 `sdkmanager` 安装 `platforms;android-34` 和 `build-tools;34.0.0` 并接受 Android SDK 协议。`android/local.properties` 是本机路径，应写成实际的 D 盘 SDK 路径。

```powershell
$root = 'D:\Desktop\wh\模拟手机软件\SullyOS-dev'
$tools = 'D:\Desktop\wh\接单\_work\android-build'
$env:JAVA_HOME = "$tools\jdk17\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "$tools\sdk"
$env:ANDROID_USER_HOME = "$tools\android-user"
$env:GRADLE_USER_HOME = "$tools\gradle-home"
$env:XIAOSHOUJI_DEBUG_KEYSTORE = "$tools\xiaoshouji-debug.keystore"
Set-Location $root
pnpm install --frozen-lockfile
pnpm exec vite build --mode capacitor
pnpm exec cap sync android
Set-Location "$root\android"
& "$tools\gradle-dist\gradle-8.2.1\bin\gradle.bat" assembleDebug --no-daemon --console=plain
```

`android/build.gradle` 优先使用阿里云 Google Maven 与 Maven Central 镜像，之后保留官方仓库回退。构建输出是 `android/app/build/outputs/apk/debug/app-debug.apk`。安装前用 `sdk/build-tools/34.0.0/apksigner.bat verify --verbose --print-certs` 验签，并记录 SHA-256。Windows 的 Android aapt 在含中文路径上可能报 `Illegal byte sequence`；核对包信息时把 APK 复制到 D 盘纯英文路径后运行 `aapt.exe dump badging`。

## 安装与存档

用 `adb devices -l` 确认设备状态为 `device`，再执行 `adb install -r <当前 APK 路径>`。本项目的调试签名要长期复用同一 keystore：相同包名但签名不同，Android 会拒绝覆盖安装；卸载旧包装新版会删除该 App 的本机私有数据。不要用卸载来代替升级测试。原版 SullyOS 是不同包名，两个应用的数据彼此独立，不能据此声称原版存档已自动迁入。先通过应用现有备份／恢复流程验证迁移，保存导出文件后再测试升级。

2026-12-22 最新 debug APK：`D:\xiaoshouji-build\xiaoshouji-debug-20261222-feature-suite.apk`，SHA-256：`44C5B4475AE42B6DD7D72C72B9E042D2CB7854E1CD1573AD158126E878FD0047`；包名 `com.xiaoshouji.dev`，versionCode 1，`apksigner` 已验证 v1/v2 签名，证书 SHA-256 为 `A0E3273DC88C11C02D69F9F9FCDDBDC802DF797AAAE92012CA3A4A07AF1EFFC1`，与上版相同，可用于同包名覆盖安装。此次加入独立论坛、A10 后台论坛／图文／自由活动结果、A05 商品卡与角色自主购买、A06 群红包划转重试、A07 持久购房决定、A08 统一 Android FCM／UnifiedPush 传输判定与构建检查、A09 外置桌宠角色立绘／通知短评／有界看屏队列、A11／A12 关系与论坛记忆、A13 表情语义与悬浮聊天。原生桌宠仍缺真实设备验证；当前 APK 不含 Firebase 配置，Android 壳已同步 `native/android/amsg-push` 原生桥，默认 UnifiedPush 分支仍需设备安装并配置分发器，或配置客户 FCM 重新构建，才能验收系统通知。构建期间 ADB 只有离线条目，没有在线 iQOO 13，安装与升级实测仍待真机。

Android 推送入口现在由统一的传输判定选择：构建环境变量 `VITE_AMSG_ANDROID_FCM=true` 且提供与 `com.xiaoshouji.dev` 匹配的 `android/app/google-services.json` 时，状态、订阅、任务登记、重置和接收都走同 APK FCM；否则走 UnifiedPush。`vite build --mode capacitor` 和同步脚本会在开启 FCM 时检查配置，不匹配直接失败；`node scripts/check-android-push.mjs` 可单独检查。此前 APK 不含 Firebase 配置；Android 壳同时保留 `native/android/amsg-push` 的 UnifiedPush 原生桥（自定义接收器、持久队列、原生单测通过）。2026-12-24 已配置客户 Firebase 并重建 FCM 版本，详见下文 FCM 接收版 APK。

2026-12-23 功能补齐版 APK：`D:\xiaoshouji-build\xiaoshouji-debug-20261223-completed.apk`，SHA-256：`96CB8E0B5224AEB889193EC080FCA64754025D3374F1F537FF2D184949719BF4`。保留 `com.xiaoshouji.dev`、versionCode 1 及旧调试签名（证书指纹与上版一致），新增独立做饭入口、购房聊天／自由活动结构化动作、论坛楼中楼与定向回复、微博按关系自动串门，以及已编入 Android 壳的 UnifiedPush 原生桥。`apksigner` 已验证 v1/v2；系统通知仍需设备分发器／Worker 订阅和真机验证。

2026-12-23 三项实链复核版 APK：`D:\xiaoshouji-build\xiaoshouji-debug-20261223-a04-a07-a12-deep.apk`，SHA-256：`0244101798195659A4AEADEAED5C61237DCEF4D74012D101FE23561816DB1E6C`；包名、versionCode 和调试签名保持不变。私聊模型上下文现有内置房源精确编号及价格；自动串门测试走到角色 API 生成、真实评论和角色记忆卡落库；论坛楼中楼测试覆盖界面提交和重开读回；独立做饭 App 有简短阶段动画及减少动态效果适配。最终构建与验签通过；真实设备上的模型内容和系统通知仍待核验。

2026-12-24 FCM 接收版 APK：`D:\xiaoshouji-build\xiaoshouji-debug-20261224-fcm.apk`，大小 116,963,321 bytes，SHA-256 `514E60BF855731C63D4F98FEF20D95ED65464566D84607396C6BE5D9F2D9B212`，使用 `com.xiaoshouji.dev` 对应的 Firebase 项目 `xiaoshouji-push` 的 `android/app/google-services.json`，并启用 `VITE_AMSG_ANDROID_FCM=true`（已写入 `.env.capacitor`）构建。Vite、cap sync、Gradle assembleDebug 成功，v1/v2 验签通过，证书指纹与旧包一致。模拟器中 logcat 确认 `[ActiveMsg] Android 推送通道：同 APK FCM`，PushNotifications 注册并保存 FCM token；使用服务账号直接执行 FCM HTTP v1 发送后，应用在后台及从最近任务划掉后都收到 `amsg2` 系统通知，设备未安装额外通知接收 App。随后 Worker 已部署并完成 FCM 测试通知与 Sully 的固定内容定时排程；A10 的模型生成后台活动、关闭单项开关与安全锁屏场景仍未验收；证据见 `D:\Desktop\wh\接单\模拟手机软件\a08-r33-observations.txt`。`google-services.json` 应留在 Android 工程供构建使用，服务账号私钥不得进入仓库；Worker 需配置 `FCM_PROJECT_ID`、`FCM_SERVICE_ACCOUNT_EMAIL`、`FCM_SERVICE_ACCOUNT_PRIVATE_KEY`。

## A10 Worker 部署与验收前提

本轮 A10 使用现有主动消息 Worker 和 D1 的加密 `client_state`，不增加 HTTP 路由或 D1 表；角色删除会清理 A10 配置，客户端把同步失败的设置持久化为待同步并在启动或 Worker 连接变化后重放。构建产物是 `worker/amsg/worker.bundle.js`（以及供 App 内更新的 `public/amsg-worker.bundle.js`）。在 `worker/amsg` 目录用现有 `wrangler.toml` 部署新 bundle，保留同一个 `amsg` 数据库绑定、`AMSG_MASTER_KEY`、`AMSG_SERVER_TOKEN` 和原有 cron（每分钟）；不要更换主密钥，否则此前加密状态会失效。客户端「自由活动 → 后台」保存时会确认 Worker 返回 `a10Activity` 能力、上传所选角色的对话凭据、确认已有推送订阅并写入 `a10_activity` 命名空间；普通论坛发帖写入独立论坛，图文投稿仍写入图文投稿数据，自由活动仍写入自由活动记录。部署后需在设备上关闭 App 等待排程、重开核对结果；2026-12-24 已在客户个人 Cloudflare 账号通过 App 一键部署创建 Worker 与 D1，写入 FCM Secret，应用连接后 `/config-check` 与 `/debug` 均通过；Worker 测试通知和 Sully 16:43 固定内容定时消息已在模拟器后台、灭屏状态到达并经 FCM 显示。模型凭据、真实后台活动及关闭 App 后的结果回填仍未验收。
