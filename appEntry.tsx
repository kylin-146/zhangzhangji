import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import DatabaseGuard from './components/DatabaseGuard';
import { openDB } from './utils/db';
import { restoreSpaceCatalog } from './utils/userSpaceData';
import { cancelUserSpaceTransition } from './utils/userSpaceTransition';
import { checkDatabaseReadable } from './utils/databaseHealth';
import { startDatabaseOpenDiagnostics, releaseDatabaseDiagnosticPersistence, recordDatabaseOpen } from './utils/databaseOpenDiagnostics';
import { installTranslateCrashGuard } from './utils/translateCrashGuard';
import { ActiveMsgRuntime } from './utils/activeMsgRuntime';
import { KeepAlive } from './utils/keepAlive';
import { VRScheduler } from './utils/vrWorld/scheduler';
import { installIOSStandaloneWorkaround } from './utils/iosStandalone';
import { installIOSStatusBarEdge } from './utils/iosStatusBarEdge';
import { installReducedBlurPolicy } from './utils/blurPolicy';
import { initAnalytics } from './utils/analytics';
import { installLocalGenInterruptionWatch } from './utils/localGenInterruption';
import { Capacitor } from '@capacitor/core';
import { IS_IOS_PACKAGE } from './utils/iosPackage';
import { getAndroidNativePushTransport } from './utils/androidPushTransport';
import { RELEASE_CHANNEL, watchCanaryBootHealth } from './utils/releaseChannel';
import { legalDocFromSearch, needsLegalConsent } from './utils/legalConsent';
import LegalConsentGate from './components/legal/LegalConsentGate';
import LegalDocumentPage from './components/legal/LegalDocumentPage';
import LicenseGate from './components/LicenseGate';
import { isLicenseGateEnabled } from './utils/licenseGate';

// 首次启动确认页：在其余启动代码之前同步判定，老设备直接放行（docs/legal-consent.md）。
// 网址直达协议正文（?legal=privacy / ?legal=terms）时只显示正文，不启动应用的后台服务。
const legalDocFromUrl = legalDocFromSearch(window.location.search);
const legalConsentNeeded = !legalDocFromUrl && needsLegalConsent();
// 只有打包时配置了 VITE_LICENSE_GATE_URL 才启用；协议正文仍可直接访问，不被授权页挡住。
const licenseGateRequired = !legalDocFromUrl && isLicenseGateEnabled();

const startApp = () => {
  // Prepare storage and the SW in parallel. Only background writers wait for both;
  // DatabaseGuard shares this read check and never waits for the SW/offline downloads.
  startDatabaseOpenDiagnostics();
  const databaseReady = checkDatabaseReadable(openDB).then(async result => { await restoreSpaceCatalog(); return result; });
  void databaseReady.catch(cancelUserSpaceTransition);
  void databaseReady.then(releaseDatabaseDiagnosticPersistence, releaseDatabaseDiagnosticPersistence);
  // 等本地库和空间目录恢复再收件，不依赖浏览器 SW，也不误消费其他空间的结果。
  if (import.meta.env.VITE_AMSG_NATIVE_PUSH === 'true' && Capacitor.isNativePlatform()) {
    void databaseReady.then(async () => {
      if (Capacitor.getPlatform() === 'android') {
        // The build flag is enabled only for an APK packaged with its Firebase config.
        // Keep the existing UnifiedPush transport for other Android builds.
        if (getAndroidNativePushTransport() === 'fcm') {
          console.info('[ActiveMsg] Android 推送通道：同 APK FCM');
          const { initNativeAmsgPush } = await import('./utils/nativeAmsgPush');
          await initNativeAmsgPush();
        } else {
          console.info('[ActiveMsg] Android 推送通道：UnifiedPush（未开启 VITE_AMSG_ANDROID_FCM=true）');
          const { initUnifiedPushRuntime } = await import('./utils/unifiedPushRuntime');
          await initUnifiedPushRuntime();
        }
      } else {
        const { initNativeAmsgPush } = await import('./utils/nativeAmsgPush');
        await initNativeAmsgPush();
      }
    }).catch(() => console.warn('原生推送暂未启动：本地存储或原生桥未就绪'));
  }
  if (IS_IOS_PACKAGE) {
    // iPhone 网页内核没有 navigator.vibrate，接到原生触感上。
    void import('./utils/iosHaptics').then(({ installIosHaptics }) => installIosHaptics());
    // iOS 安装包的系统推送走 APNs（docs/ios-native-push.md），收件同样要等本地库就绪。
    void databaseReady
      .then(async () => (await import('./utils/iosNativePush')).initIosNativePush())
      .catch(() => console.warn('iOS 推送暂未启动：本地存储或原生桥未就绪'));
  }
  const keepAliveReady = KeepAlive.init();
  Promise.all([databaseReady, keepAliveReady]).then(() => {
    recordDatabaseOpen('background-ready');
    // Resume 「彼方」 autonomous-login schedules
    VRScheduler.resume();
    void ActiveMsgRuntime.init();
  }).catch(error => console.error('后台任务暂未启动：本地数据或保活服务未就绪', error));

  const disposeIOSStatusBarEdge = installIOSStatusBarEdge();
  const disposeReducedBlurPolicy = installReducedBlurPolicy();
  installIOSStandaloneWorkaround();
  if (import.meta.hot) {
    import.meta.hot.dispose(disposeIOSStatusBarEdge);
    import.meta.hot.dispose(disposeReducedBlurPolicy);
  }

  // 使用统计。构建时没配 VITE_UMAMI_* 就整个不生效，自部署实例默认如此。
  // 用户关掉开关、或浏览器开了 DNT，同样在这里就返回，连脚本都不会挂上去。
  initAnalytics();
  installLocalGenInterruptionWatch(); // 排在 initAnalytics 之后：上次在后台被关的补报要进得了统计脚本的排队
  return databaseReady;
};
const databaseReady = legalDocFromUrl || licenseGateRequired ? null : startApp();

// 授权通过后才执行 startApp：未激活/已停用的安装不会启动数据库保活、推送或后台任务。
let gatedDatabaseReady: ReturnType<typeof startApp> | null = null;
const GatedAppBootstrap: React.FC = () => {
  const [readiness] = React.useState(() => {
    if (!gatedDatabaseReady) gatedDatabaseReady = startApp();
    return gatedDatabaseReady;
  });
  return <LegalConsentGate needed={legalConsentNeeded}><DatabaseGuard readiness={readiness}><App /></DatabaseGuard></LegalConsentGate>;
};

// 浏览器自动翻译 (Chrome/Edge 等) 会改动 React 托管的 DOM，导致 reconcile 时
// insertBefore/removeChild 抛 NotFoundError 白屏。挂载前先打护栏。详见该 util 注释。
installTranslateCrashGuard();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

// 全局样式按通道切换配色（index.html 里的 canary 金黄主题）。
document.documentElement.dataset.releaseChannel = RELEASE_CHANNEL;
const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {licenseGateRequired
      ? <LicenseGate><GatedAppBootstrap /></LicenseGate>
      : databaseReady
      ? <LegalConsentGate needed={legalConsentNeeded}><DatabaseGuard readiness={databaseReady}><App /></DatabaseGuard></LegalConsentGate>
      : <LegalDocumentPage doc={legalDocFromUrl!} />}
  </React.StrictMode>
);
// canary 挂载稳住了就清掉启动计数，否则正式版会以为它打不开而自动退回（docs/canary-channel.md）。
watchCanaryBootHealth(rootElement);
