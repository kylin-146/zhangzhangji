param([string]$ToolsRoot = 'D:\.android-dev')

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$tools = [System.IO.Path]::GetFullPath($ToolsRoot)
if ($tools.StartsWith('C:\', [System.StringComparison]::OrdinalIgnoreCase)) { throw '安卓工具目录不能放在 C 盘' }
$jdk = Get-ChildItem -LiteralPath (Join-Path $tools 'jdk') -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'bin\java.exe') } | Select-Object -First 1
if (-not $jdk) { throw "未找到 JDK：$tools\jdk" }
$sdk = Join-Path $tools 'sdk'
if (-not (Test-Path -LiteralPath (Join-Path $sdk 'platforms\android-34\android.jar'))) { throw "未找到 Android 34 SDK：$sdk" }
$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:GRADLE_USER_HOME = Join-Path $tools 'gradle'
$env:TEMP = Join-Path $tools 'tmp'
$env:TMP = $env:TEMP
$env:XIAOSHOUJI_DEBUG_KEYSTORE = Join-Path $tools 'keystore\xiaoshouji-debug.keystore'
$env:PATH = "$($jdk.FullName)\bin;$(Join-Path $sdk 'platform-tools');$env:PATH"
New-Item -ItemType Directory -Force $env:GRADLE_USER_HOME,$env:TEMP | Out-Null
New-Item -ItemType Directory -Force (Split-Path -Parent $env:XIAOSHOUJI_DEBUG_KEYSTORE) | Out-Null
if (-not (Test-Path -LiteralPath $env:XIAOSHOUJI_DEBUG_KEYSTORE)) {
    & (Join-Path $env:JAVA_HOME 'bin\keytool.exe') -genkeypair -keystore $env:XIAOSHOUJI_DEBUG_KEYSTORE -alias androiddebugkey -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Android Debug,O=Android,C=US'
    if ($LASTEXITCODE -ne 0) { throw '开发版签名文件创建失败' }
}
Set-Content -LiteralPath (Join-Path $repoRoot 'android\local.properties') -Value "sdk.dir=$($sdk.Replace('\','/'))"

Push-Location $repoRoot
try {
    & pnpm build
    if ($LASTEXITCODE -ne 0) { throw '网页构建失败' }
    & pnpm exec cap sync android
    if ($LASTEXITCODE -ne 0) { throw 'Capacitor 同步失败' }
    $nativeConfigPath = Join-Path $repoRoot 'android\app\src\main\assets\capacitor.config.json'
    $nativeConfig = Get-Content -LiteralPath $nativeConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $nativeConfig.appId = 'com.xiaoshouji.dev'
    $nativeConfig.appName = '小手机开发版'
    [System.IO.File]::WriteAllText($nativeConfigPath, ($nativeConfig | ConvertTo-Json -Depth 30), [System.Text.UTF8Encoding]::new($false))
    Push-Location (Join-Path $repoRoot 'android')
    try {
        & .\gradlew.bat assembleDebug --no-daemon --console=plain
        if ($LASTEXITCODE -ne 0) { throw 'Android 构建失败' }
    } finally { Pop-Location }
    $source = Join-Path $repoRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
    $outDir = Join-Path $tools 'artifacts'
    New-Item -ItemType Directory -Force $outDir | Out-Null
    $output = Join-Path $outDir 'xiaoshouji-dev-debug.apk'
    Copy-Item -LiteralPath $source -Destination $output -Force
    Get-Item -LiteralPath $output | Select-Object FullName,Length
    Get-FileHash -LiteralPath $output -Algorithm SHA256 | Select-Object Hash
} finally { Pop-Location }
