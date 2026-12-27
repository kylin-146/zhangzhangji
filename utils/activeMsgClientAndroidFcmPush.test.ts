// Regression guard for the A08 Android+FCM build: the ActiveMsgClient push
// lifecycle must select FCM instead of falling back to UnifiedPush.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  reiClient: {
    init: vi.fn(),
    putPushSubscription: vi.fn(),
    deletePushSubscription: vi.fn(),
    getPushSubscription: vi.fn(),
    getVapidPublicKey: vi.fn(),
    clearClientState: vi.fn(),
    putClientState: vi.fn(),
    getClientState: vi.fn(),
    getCapabilities: vi.fn(),
    subscribePush: vi.fn(),
    updateMessage: vi.fn(),
  },
  config: { value: {} as Record<string, unknown> },
  permission: { value: 'granted' as 'granted' | 'denied' | 'prompt' | 'unsupported' },
  transport: { value: 'fcm' as 'fcm' | 'unified-push' | null },
  getNativeAmsgPushStatus: vi.fn(),
}));

const TOKEN_KEY = 'amsg2_fcm_token_v1';
const savedToken = () => localStorage.getItem(TOKEN_KEY)?.trim() || '';

vi.mock('@rei-standard/amsg-client', () => ({
  ReiClient: vi.fn(() => h.reiClient),
  classifyClientStateWrite: vi.fn(),
}));
vi.mock('./keepAlive', () => ({
  KeepAlive: { init: vi.fn().mockResolvedValue(undefined), reregister: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('./activeMsgStore', () => ({
  ActiveMsgStore: {
    ensureUserId: async () => '3f2b1c8a-9d4e-4a1b-8c2d-000000000001',
    getGlobalConfig: async () => ({
      userId: '3f2b1c8a-9d4e-4a1b-8c2d-000000000001',
      workerUrl: 'https://amsg.example.workers.dev',
      serverToken: '',
      ...h.config.value,
    }),
    saveGlobalConfig: vi.fn().mockResolvedValue(undefined),
  },
}));
// The build decision is tested in androidPushTransport.test.ts; here it pins the
// client's Android+FCM branch and verifies every lifecycle method uses it.
vi.mock('./androidPushTransport', () => ({
  getAndroidNativePushTransport: () => h.transport.value,
  isAndroidNativePlatform: () => true,
  isAndroidFcmBuild: () => h.transport.value === 'fcm',
  isAndroidFcmPlatform: () => h.transport.value === 'fcm',
}));
vi.mock('./iosNativePush', () => ({
  isIosNativePushPlatform: () => false,
  getIosNativePushStatus: vi.fn(),
  ensureIosNativeSubscription: vi.fn(),
}));
vi.mock('./nativeAmsgPush', () => ({
  getNativeAmsgPushStatus: (...args: any[]) => h.getNativeAmsgPushStatus(...args),
}));

import { ActiveMsgClient, readAmsgFailKind } from './activeMsgClient';

beforeEach(() => {
  localStorage.clear();
  h.config.value = {};
  h.permission.value = 'granted';
  h.transport.value = 'fcm';
  vi.stubEnv('VITE_AMSG_NATIVE_PUSH', 'true');
  vi.stubEnv('VITE_AMSG_ANDROID_FCM', 'true');
  h.reiClient.init.mockReset().mockResolvedValue(undefined);
  h.reiClient.putPushSubscription.mockReset().mockResolvedValue({ success: true, data: { updatedAt: 1 } });
  h.reiClient.deletePushSubscription.mockReset().mockResolvedValue({ success: true });
  h.reiClient.getVapidPublicKey.mockReset().mockResolvedValue('vapid-key');
  h.getNativeAmsgPushStatus.mockReset().mockImplementation(async () => ({
    permission: h.permission.value,
    localEndpoint: savedToken() ? `fcm:${savedToken()}` : null,
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('ActiveMsgClient 在 Android+FCM 构建下的状态与订阅', () => {
  it('状态报 fcm，有 token 就算已订阅，不再走 UnifiedPush', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    await expect(ActiveMsgClient.getPushStatus()).resolves.toMatchObject({
      supported: true,
      permission: 'granted',
      hasSubscription: true,
      transport: 'fcm',
      localEndpoint: 'fcm:fcm-token-1',
      vapidConfigured: true,
    });
    expect(h.reiClient.getVapidPublicKey).not.toHaveBeenCalled();
  });

  it('权限被拒或无 token 时仍报 fcm，并给出可处理的说明', async () => {
    await expect(ActiveMsgClient.getPushStatus()).resolves.toMatchObject({
      transport: 'fcm', permission: 'granted', hasSubscription: false,
    });
    expect((await ActiveMsgClient.getPushStatus()).detail).toContain('FCM token');

    h.permission.value = 'denied';
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    expect((await ActiveMsgClient.getPushStatus()).detail).toContain('设置 → 通知');
  });

  it('ensurePushSubscription 返回 fcm: 订阅，不申请 VAPID 或走 ntfy', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    await expect(ActiveMsgClient.ensurePushSubscription()).resolves.toEqual({ endpoint: 'fcm:fcm-token-1' });
    expect(h.reiClient.getVapidPublicKey).not.toHaveBeenCalled();
  });

  it('没有 FCM token 时明确失败，不退回浏览器或 UnifiedPush', async () => {
    const error = await ActiveMsgClient.ensurePushSubscription().catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain('FCM token');
    expect(readAmsgFailKind(error)).toBe('权限被拒');
    expect(h.reiClient.getVapidPublicKey).not.toHaveBeenCalled();
  });

  it('registerNativePushToken 直接登记 fcm: 端点', async () => {
    await ActiveMsgClient.registerNativePushToken('direct-token');
    expect(h.reiClient.putPushSubscription).toHaveBeenCalledWith({ endpoint: 'fcm:direct-token' });
  });

  it('UnifiedPush 构建不能误登记 FCM token', async () => {
    h.transport.value = 'unified-push';
    await expect(ActiveMsgClient.registerNativePushToken('wrong-token'))
      .rejects.toThrow('UnifiedPush');
    expect(h.reiClient.putPushSubscription).not.toHaveBeenCalled();
  });

  it('registerPushSubscription 登记的就是本机 FCM token', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    await ActiveMsgClient.registerPushSubscription();
    expect(h.reiClient.putPushSubscription).toHaveBeenCalledWith({ endpoint: 'fcm:fcm-token-1' });
    expect(h.reiClient.getVapidPublicKey).not.toHaveBeenCalled();
  });
});

describe('ActiveMsgClient 在 Android+FCM 构建下的重置与补登记', () => {
  it('resetPushSubscription 删掉 Worker 旧行后重新登记 FCM，不注销 Service Worker', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    await ActiveMsgClient.resetPushSubscription();
    expect(h.reiClient.deletePushSubscription).toHaveBeenCalledOnce();
    expect(h.reiClient.putPushSubscription).toHaveBeenCalledWith({ endpoint: 'fcm:fcm-token-1' });
    expect(h.reiClient.getVapidPublicKey).not.toHaveBeenCalled();
  });

  it('deepResetPushSubscription 在 Android+FCM 下也走原生重置', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    await ActiveMsgClient.deepResetPushSubscription();
    expect(h.reiClient.putPushSubscription).toHaveBeenCalledWith({ endpoint: 'fcm:fcm-token-1' });
    expect(h.reiClient.getVapidPublicKey).not.toHaveBeenCalled();
  });

  it('reconcilePushSubscription 有 token 就补登记，没有就跳过且不弹权限', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    await expect(ActiveMsgClient.reconcilePushSubscription()).resolves.toBe('registered');
    expect(h.reiClient.putPushSubscription).toHaveBeenCalledWith({ endpoint: 'fcm:fcm-token-1' });

    h.reiClient.putPushSubscription.mockClear();
    localStorage.clear();
    await expect(ActiveMsgClient.reconcilePushSubscription()).resolves.toBe('skipped');
    expect(h.reiClient.putPushSubscription).not.toHaveBeenCalled();
    expect(h.getNativeAmsgPushStatus).not.toHaveBeenCalled();
  });
});

describe('ActiveMsgClient 在 Android+FCM 构建下建任务', () => {
  it('connect 连接后补登记 FCM 订阅，不重复登记同一个 token', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 200,
      text: async () => JSON.stringify({ success: true, data: {} }),
      headers: new Headers({ 'content-type': 'application/json' }),
    }));
    vi.spyOn(ActiveMsgClient, 'probeInstantChatSupport').mockResolvedValue(false);
    vi.spyOn(ActiveMsgClient, 'probeWorkerFeatures').mockResolvedValue({
      llmCredentialsSupported: true,
      clientStateDeleteSupported: true,
    });
    const register = vi.spyOn(ActiveMsgClient, 'registerPushSubscription').mockResolvedValue(undefined);
    const native = vi.spyOn(ActiveMsgClient, 'registerNativePushToken').mockResolvedValue(undefined);

    await expect(ActiveMsgClient.connect()).resolves.toMatchObject({ ok: true });

    expect(register).toHaveBeenCalledOnce();
    expect(native).not.toHaveBeenCalled();
  });

  it('建任务前先登记 FCM token，不走 UnifiedPush', async () => {
    localStorage.setItem(TOKEN_KEY, 'fcm-token-1');
    const native = vi.spyOn(ActiveMsgClient, 'registerNativePushToken').mockRejectedValue(new Error('stop-after-register'));
    const unified = vi.spyOn(ActiveMsgClient, 'registerPushSubscription');
    vi.spyOn(ActiveMsgClient, 'probeInstantChatSupport').mockResolvedValue(false);
    vi.spyOn(ActiveMsgClient, 'probeWorkerFeatures').mockResolvedValue({
      llmCredentialsSupported: true,
      clientStateDeleteSupported: true,
    });

    await expect(ActiveMsgClient.scheduleCharacterTask({
      char: { id: 'char-1', name: '小明' } as any,
      config: {} as any,
      task: {
        mode: 'fixed',
        firstSendTime: new Date(Date.now() + 3_600_000).toISOString(),
        recurrenceType: 'none',
        userMessage: '该起床啦',
      },
      userProfile: {} as any,
      groups: [],
      realtimeConfig: {} as any,
      apiConfig: {} as any,
    })).rejects.toThrow('stop-after-register');

    expect(native).toHaveBeenCalledWith('fcm-token-1');
    expect(unified).not.toHaveBeenCalled();
    expect(h.reiClient.putPushSubscription).not.toHaveBeenCalled();
  });
});
