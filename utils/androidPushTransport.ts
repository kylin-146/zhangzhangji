import { Capacitor } from '@capacitor/core';

/**
 * Android has two native push receivers selected at build time:
 * - same-APK FCM when VITE_AMSG_ANDROID_FCM=true (requires matching google-services.json)
 * - UnifiedPush (ntfy and other distributors) otherwise
 *
 * Keep the decision in one leaf so subscription, status, task scheduling and the
 * receiver runtime cannot disagree about which transport this APK uses.
 */
export type AndroidNativePushTransport = 'fcm' | 'unified-push';

export const isAndroidNativePlatform = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export const isAndroidFcmBuild = (): boolean =>
  import.meta.env.VITE_AMSG_ANDROID_FCM === 'true';

export const getAndroidNativePushTransport = (): AndroidNativePushTransport | null => {
  if (!isAndroidNativePlatform()) return null;
  return isAndroidFcmBuild() ? 'fcm' : 'unified-push';
};

export const isAndroidFcmPlatform = (): boolean =>
  getAndroidNativePushTransport() === 'fcm';
