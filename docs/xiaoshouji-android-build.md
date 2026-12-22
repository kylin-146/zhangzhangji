# 小手机 Android 构建与安装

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

2026-12-22 当前 debug APK：`D:\xiaoshouji-build\xiaoshouji-debug-20261222-a02a03a04.apk`，SHA-256：`FC9288D0C93D6035D239618D187B5E805E03B272DCC898E8B1D2ABCF74F4999A`；包名 `com.xiaoshouji.dev`，versionCode 1，`apksigner` 已验证 v1/v2 签名，证书 SHA-256 为 `A0E3273DC88C11C02D69F9F9FCDDBDC802DF797AAAE92012CA3A4A07AF1EFFC1`。该证书与上版 `xiaoshouji-debug-20261222-a02a04.apk` 相同，便于覆盖升级。此次加入 A02 独立角色直播／一起吃饭入口、A03 独立角色卡池，并保留 A04 做饭、旧角色立绘回退和同行舞台动效。构建期间 ADB 只有离线条目，没有在线 iQOO 13。Android 安装、OriginOS 5 权限、推送与数据升级均待真机验证。
