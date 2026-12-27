// @vitest-environment jsdom
// Regression guard for the same-APK FCM receiver: registration, live delivery,
// tap delivery, dedupe and the AMSG2 master/transport switch.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const listeners = new Map<string, Set<(event: any) => void>>();
  const emit = (event: string, payload: any) => {
    for (const fn of listeners.get(event) ?? []) fn(payload);
  };
  const state = { permission: 'granted' as string };
  const push = {
    createChannel: vi.fn(async () => undefined),
    checkPermissions: vi.fn(async () => ({ receive: state.permission })),
    requestPermissions: vi.fn(async () => ({ receive: state.permission })),
    register: vi.fn(async () => undefined),
    addListener: vi.fn(async (event: string, fn: (event: any) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
      return { remove: async () => { listeners.get(event)!.delete(fn); } };
    }),
  };
  const config = {
    value: { enabled: true, workerUrl: 'https://worker.invalid', pushMode: 'web-push' } as Record<string, any>,
  };
  const saveInboxMessage = vi.fn(async (_message: any) => undefined);
  const flushInboxToChat = vi.fn(async (_reason?: string) => [] as string[]);
  const registerNativePushToken = vi.fn(async (_token: string) => undefined);
  const requestNativeNotificationOpen = vi.fn((_charId: string) => undefined);
  const dispatchAmsgResult = vi.fn(async (_payload: any) => true);
  const handleInstantErrorPushMessage = vi.fn(async (_payload: any) => undefined);
  const listUserSpaces = vi.fn(() => [] as any[]);
  const getCharacter = vi.fn(async (_id: string) => undefined);
  const diagnosticRunId = vi.fn((_metadata: any) => undefined as string | undefined);
  const getGlobalConfig = vi.fn(async () => config.value);
  return {
    listeners, emit, state, push, config, saveInboxMessage, flushInboxToChat,
    registerNativePushToken, requestNativeNotificationOpen, dispatchAmsgResult,
    handleInstantErrorPushMessage, listUserSpaces, getCharacter, diagnosticRunId, getGlobalConfig,
  };
});

vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: h.push }));
vi.mock('./activeMsgClient', () => ({
  ActiveMsgClient: { registerNativePushToken: h.registerNativePushToken },
  NATIVE_PUSH_TOKEN_STORAGE_KEY: 'amsg2_fcm_token_v1',
}));
vi.mock('./activeMsgStore', () => ({
  ActiveMsgStore: { getGlobalConfig: h.getGlobalConfig, saveInboxMessage: h.saveInboxMessage },
}));
vi.mock('./amsgGlobalGate', () => ({
  isAmsg2WorkerActive: (config: any) => Boolean(config?.workerUrl?.trim()) && config?.enabled !== false,
}));
vi.mock('./activeMsgRuntime', () => ({
  flushInboxToChat: h.flushInboxToChat,
  handleInstantErrorPushMessage: h.handleInstantErrorPushMessage,
}));
vi.mock('./amsgResults', () => ({ dispatchAmsgResult: h.dispatchAmsgResult }));
vi.mock('./userSpaces', () => ({ listUserSpaces: h.listUserSpaces }));
vi.mock('./db', () => ({ DB: { getCharacter: h.getCharacter } }));
vi.mock('./amsgReproduction', () => ({ diagnosticRunId: h.diagnosticRunId }));
vi.mock('./nativeNotificationNavigation', () => ({ requestNativeNotificationOpen: h.requestNativeNotificationOpen }));

type NativePush = typeof import('./nativeAmsgPush');
const load = async (): Promise<NativePush> => { vi.resetModules(); return import('./nativeAmsgPush'); };
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const listenerCount = () => [...h.listeners.values()].reduce((sum, set) => sum + set.size, 0);
const notification = (messageId: string, extra: Record<string, any> = {}) => ({
  body: '你好呀',
  data: {
    amsgHasBody: '1',
    amsgPayload: JSON.stringify({
      messageId,
      metadata: { charId: 'char-1', charName: '小明' },
      ...extra,
    }),
  },
});

beforeEach(() => {
  localStorage.clear();
  h.listeners.clear();
  h.state.permission = 'granted';
  h.config.value = { enabled: true, workerUrl: 'https://worker.invalid', pushMode: 'web-push' };
  for (const fn of [
    h.push.createChannel, h.push.checkPermissions, h.push.requestPermissions, h.push.register, h.push.addListener,
    h.registerNativePushToken, h.requestNativeNotificationOpen, h.dispatchAmsgResult,
    h.handleInstantErrorPushMessage, h.listUserSpaces, h.getCharacter, h.diagnosticRunId, h.getGlobalConfig,
  ]) fn.mockClear();
  h.saveInboxMessage.mockReset().mockResolvedValue(undefined);
  h.flushInboxToChat.mockReset().mockResolvedValue([]);
  h.requestNativeNotificationOpen.mockReset();
  h.dispatchAmsgResult.mockReset().mockResolvedValue(true);
  h.handleInstantErrorPushMessage.mockReset().mockResolvedValue(undefined);
  h.listUserSpaces.mockReset().mockReturnValue([]);
  h.getCharacter.mockReset().mockResolvedValue(undefined);
  h.diagnosticRunId.mockReset().mockReturnValue(undefined);
  h.getGlobalConfig.mockClear();
});

afterEach(() => { vi.useRealTimers(); });

describe('native AMSG2 payload bridge', () => {
  it('用通知正文还原被 Worker 去重掉的 message 字段', async () => {
    const { decodeNativeAmsgPayload } = await load();
    const payload = decodeNativeAmsgPayload({
      body: '你好呀',
      data: {
        amsgHasBody: '1',
        amsgPayload: JSON.stringify({ messageId: 'm1', metadata: { charId: 'c1' } }),
      },
    });
    expect(payload?.message).toBe('你好呀');
    expect(payload?.metadata.charId).toBe('c1');
  });

  it('非 AMSG2 FCM 通知不接管', async () => {
    const { decodeNativeAmsgPayload } = await load();
    expect(decodeNativeAmsgPayload({ body: '普通通知', data: {} })).toBeNull();
    expect(decodeNativeAmsgPayload({ body: '坏数据', data: { amsgPayload: 'not-json' } })).toBeNull();
  });
});

describe('FCM 状态读取', () => {
  it('只读权限和本机 token，不申请权限也不发起注册', async () => {
    localStorage.setItem('amsg2_fcm_token_v1', 'status-token');
    const { getNativeAmsgPushStatus } = await load();
    await expect(getNativeAmsgPushStatus()).resolves.toEqual({
      permission: 'granted',
      localEndpoint: 'fcm:status-token',
    });
    expect(h.push.requestPermissions).not.toHaveBeenCalled();
    expect(h.push.register).not.toHaveBeenCalled();
  });

  it('原生桥失败时报 unsupported，不伪造已连接', async () => {
    h.push.checkPermissions.mockRejectedValueOnce(new Error('bridge unavailable'));
    const { getNativeAmsgPushStatus } = await load();
    await expect(getNativeAmsgPushStatus()).resolves.toMatchObject({
      permission: 'unsupported',
      localEndpoint: null,
      detail: 'bridge unavailable',
    });
  });
});

describe('initNativeAmsgPush 注册与监听', () => {
  it('只初始化一次，四个监听器都装上，已授权时注册 FCM', async () => {
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    await initNativeAmsgPush();
    expect(h.push.createChannel).toHaveBeenCalledOnce();
    expect(h.push.addListener.mock.calls.map(([event]) => event)).toEqual([
      'registration', 'registrationError', 'pushNotificationReceived', 'pushNotificationActionPerformed',
    ]);
    expect(listenerCount()).toBe(4);
    expect(h.push.register).toHaveBeenCalledOnce();
  });

  it('权限还没问过就申请；被拒绝时不注册 FCM', async () => {
    h.state.permission = 'prompt';
    h.push.requestPermissions.mockResolvedValueOnce({ receive: 'granted' });
    let mod = await load();
    await mod.initNativeAmsgPush();
    expect(h.push.requestPermissions).toHaveBeenCalledOnce();
    expect(h.push.register).toHaveBeenCalledOnce();

    vi.resetModules();
    h.listeners.clear();
    h.push.register.mockClear();
    h.push.requestPermissions.mockClear();
    h.state.permission = 'denied';
    mod = await load();
    await mod.initNativeAmsgPush();
    expect(h.push.requestPermissions).not.toHaveBeenCalled();
    expect(h.push.register).not.toHaveBeenCalled();
    expect(listenerCount()).toBe(4);
  });

  it('没有 google-services 时 register 抛错不会打断初始化，监听器仍保留', async () => {
    h.push.register.mockRejectedValueOnce(new Error('Default FirebaseApp is not initialized'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { initNativeAmsgPush } = await load();
    await expect(initNativeAmsgPush()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('google-services.json'), expect.any(Error));
    expect(listenerCount()).toBe(4);
    warn.mockRestore();
  });
});

describe('FCM token 登记', () => {
  it('拿到 token 先存本机，再按总开关登记到 Worker', async () => {
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('registration', { value: '  token-1  ' });
    await vi.waitFor(() => expect(h.registerNativePushToken).toHaveBeenCalledWith('token-1'));
    expect(localStorage.getItem('amsg2_fcm_token_v1')).toBe('token-1');
  });

  it.each([
    ['总开关关闭', { enabled: false, workerUrl: 'https://worker.invalid' }],
    ['未连接 Worker', { enabled: true, workerUrl: '' }],
    ['已选择第三方推送', { enabled: true, workerUrl: 'https://worker.invalid', pushMode: 'third-party' }],
  ])('%s：token 仍留存但不会自动登记', async (_name, config) => {
    h.config.value = config;
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('registration', { value: 'token-off' });
    await vi.waitFor(() => expect(h.getGlobalConfig).toHaveBeenCalled());
    await tick();
    expect(localStorage.getItem('amsg2_fcm_token_v1')).toBe('token-off');
    expect(h.registerNativePushToken).not.toHaveBeenCalled();
  });

  it('空 token 不保存也不登记', async () => {
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('registration', { value: '   ' });
    await tick();
    expect(localStorage.getItem('amsg2_fcm_token_v1')).toBeNull();
    expect(h.registerNativePushToken).not.toHaveBeenCalled();
  });
});

describe('FCM 接收、点击与去重', () => {
  beforeEach(() => { h.state.permission = 'denied'; });

  it('实时通知进入共享 inbox 管线，正文与预览都保留', async () => {
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('pushNotificationReceived', notification('msg-1'));
    await vi.waitFor(() => expect(h.saveInboxMessage).toHaveBeenCalledOnce());
    expect(h.saveInboxMessage).toHaveBeenCalledWith(expect.objectContaining({
      messageId: 'msg-1',
      charId: 'char-1',
      body: '你好呀',
      previewBody: '你好呀',
      receivedAt: expect.any(Number),
      metadata: expect.objectContaining({ charId: 'char-1', nativeNotificationHandled: true }),
    }));
    expect(h.flushInboxToChat).toHaveBeenCalledWith('原生收件箱');
  });

  it('实时与点击重复投递只落库一次，点击仍打开对应角色', async () => {
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    const item = notification('msg-duplicate');
    h.emit('pushNotificationReceived', item);
    h.emit('pushNotificationActionPerformed', { actionId: 'tap', notification: item });
    await vi.waitFor(() => expect(h.requestNativeNotificationOpen).toHaveBeenCalledWith('char-1'));
    expect(h.saveInboxMessage).toHaveBeenCalledOnce();
    expect(h.flushInboxToChat).toHaveBeenCalledTimes(2);
  });

  it('旧 FCM 的 v1 去重记录继续生效', async () => {
    localStorage.setItem('amsg2_native_received_ids_v1', JSON.stringify(['legacy-msg']));
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('pushNotificationReceived', notification('legacy-msg'));
    await vi.waitFor(() => expect(h.flushInboxToChat).toHaveBeenCalledOnce());
    expect(h.saveInboxMessage).not.toHaveBeenCalled();
  });

  it('result 交给现有结果分发器，不伪装成聊天', async () => {
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('pushNotificationReceived', {
      body: '',
      data: {
        amsgHasBody: '0',
        amsgPayload: JSON.stringify({
          messageId: 'result-1', messageKind: 'result', resultKind: 'assistant-actions', result: {},
        }),
      },
    });
    await vi.waitFor(() => expect(h.dispatchAmsgResult).toHaveBeenCalledOnce());
    expect(h.saveInboxMessage).not.toHaveBeenCalled();
  });

  it('坏数据和非 AMSG 通知不落库', async () => {
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('pushNotificationReceived', { body: '普通通知', data: {} });
    h.emit('pushNotificationReceived', { body: '坏数据', data: { amsgPayload: 'not-json' } });
    await tick();
    expect(h.saveInboxMessage).not.toHaveBeenCalled();
    expect(h.flushInboxToChat).not.toHaveBeenCalled();
  });
});

describe('开关关闭时的 FCM 接收', () => {
  beforeEach(() => { h.state.permission = 'denied'; });

  it.each([
    ['总开关关闭', { enabled: false, workerUrl: 'https://worker.invalid' }],
    ['未连接 Worker', { enabled: true, workerUrl: '' }],
    ['已选择第三方推送', { enabled: true, workerUrl: 'https://worker.invalid', pushMode: 'third-party' }],
  ])('%s：旧通知不落库，也不跳转', async (_name, config) => {
    h.config.value = config;
    const { initNativeAmsgPush } = await load();
    await initNativeAmsgPush();
    h.emit('pushNotificationReceived', notification('msg-paused'));
    h.emit('pushNotificationActionPerformed', { actionId: 'tap', notification: notification('msg-paused') });
    await vi.waitFor(() => expect(h.getGlobalConfig).toHaveBeenCalled());
    await tick();
    expect(h.saveInboxMessage).not.toHaveBeenCalled();
    expect(h.flushInboxToChat).not.toHaveBeenCalled();
    expect(h.requestNativeNotificationOpen).not.toHaveBeenCalled();
  });
});
