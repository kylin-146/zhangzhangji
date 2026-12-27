// Regression guard: Android native push transport is a build-time choice. Default
// builds stay on UnifiedPush; FCM builds must not be classified as UnifiedPush.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  native: true,
  platform: 'android' as string,
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => h.native,
    getPlatform: () => h.platform,
  },
  registerPlugin: () => ({}),
}));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: {} }));

import { getAndroidNativePushTransport, isAndroidFcmPlatform } from './androidPushTransport';
import { isUnifiedPushPlatform } from './unifiedPushPlugin';

beforeEach(() => {
  h.native = true;
  h.platform = 'android';
  vi.stubEnv('VITE_AMSG_ANDROID_FCM', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Android 原生推送构建判定', () => {
  it('默认 Android 构建仍走 UnifiedPush', () => {
    expect(getAndroidNativePushTransport()).toBe('unified-push');
    expect(isUnifiedPushPlatform()).toBe(true);
    expect(isAndroidFcmPlatform()).toBe(false);
  });

  it('开启 VITE_AMSG_ANDROID_FCM 的 Android 构建走 FCM，不再被当作 UnifiedPush', () => {
    vi.stubEnv('VITE_AMSG_ANDROID_FCM', 'true');
    expect(getAndroidNativePushTransport()).toBe('fcm');
    expect(isUnifiedPushPlatform()).toBe(false);
    expect(isAndroidFcmPlatform()).toBe(true);
  });

  it('非 Android 原生环境不选择 Android 原生通道', () => {
    vi.stubEnv('VITE_AMSG_ANDROID_FCM', 'true');
    h.platform = 'ios';
    expect(getAndroidNativePushTransport()).toBeNull();
    h.platform = 'android';
    h.native = false;
    expect(getAndroidNativePushTransport()).toBeNull();
  });
});
