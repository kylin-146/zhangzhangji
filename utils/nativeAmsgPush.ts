import {
  PushNotifications,
  type ActionPerformed,
  type PushNotificationSchema,
  type Token,
} from '@capacitor/push-notifications';
import { ActiveMsgClient, NATIVE_PUSH_TOKEN_STORAGE_KEY } from './activeMsgClient';
import { ActiveMsgStore } from './activeMsgStore';
import { isAmsg2WorkerActive } from './amsgGlobalGate';
import { ingestNativeAmsgPayload } from './nativeAmsgInbox';
import { requestNativeNotificationOpen } from './nativeNotificationNavigation';

let initialized = false;
// Live FCM delivery and a notification tap can present the same message together.
let deliveryChain: Promise<unknown> = Promise.resolve();

export const decodeNativeAmsgPayload = (
  notification: Pick<PushNotificationSchema, 'body' | 'data'>,
): Record<string, any> | null => {
  const raw = notification.data?.amsgPayload;
  if (typeof raw !== 'string') return null;
  try {
    const payload = JSON.parse(raw) as Record<string, any>;
    payload.message = notification.data?.amsgHasBody === '1' ? String(notification.body || '') : '';
    return payload;
  } catch { return null; }
};

export interface NativeAmsgPushStatus {
  permission: NotificationPermission | 'unsupported';
  localEndpoint: string | null;
  detail?: string;
}

/** Read-only status for settings; never requests permission or registers FCM. */
export const getNativeAmsgPushStatus = async (): Promise<NativeAmsgPushStatus> => {
  try {
    const { receive } = await PushNotifications.checkPermissions();
    const permission = receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'default';
    const token = typeof localStorage !== 'undefined'
      ? localStorage.getItem(NATIVE_PUSH_TOKEN_STORAGE_KEY)?.trim() || ''
      : '';
    return { permission, localEndpoint: token ? `fcm:${token}` : null };
  } catch (error) {
    return {
      permission: 'unsupported',
      localEndpoint: null,
      detail: (error as Error)?.message || String(error),
    };
  }
};

/**
 * The FCM receiver obeys the same master switch and transport choice as the rest
 * of AMSG2: a paused account or a user who picked WxPusher/Bark/MeoW must not
 * consume a stale FCM delivery. Messages still live in the Worker outbox, so a
 * later startup catch-up can recover them after the switch is turned back on.
 */
const canDeliver = async (): Promise<boolean> => {
  try {
    const config = await ActiveMsgStore.getGlobalConfig();
    return isAmsg2WorkerActive(config) && config.pushMode !== 'third-party';
  } catch {
    return false;
  }
};

const ingestNotification = (
  notification: PushNotificationSchema,
): Promise<{ charId: string; messageId: string } | null> => {
  const run = deliveryChain.then(async () => {
    const payload = decodeNativeAmsgPayload(notification);
    if (!payload) return null;
    if (!await canDeliver()) return null;
    const preview = notification.data?.amsgHasBody === '1' ? String(notification.body || '') : undefined;
    return ingestNativeAmsgPayload(payload, preview);
  });
  deliveryChain = run.catch(() => undefined);
  return run;
};

const receive = (notification: PushNotificationSchema): void => {
  void ingestNotification(notification).catch((error) =>
    console.warn('[ActiveMsg:native] 推送接收失败，稍后由账本补收', error));
};

const handleAction = (action: ActionPerformed): void => {
  void ingestNotification(action.notification)
    .then((accepted) => {
      if (accepted?.charId) requestNativeNotificationOpen(accepted.charId);
    })
    .catch((error) => {
      console.warn('[ActiveMsg:native] 通知点击处理失败，稍后由账本补收', error);
      // The tap is still a user action; open the chat even if local saving failed.
      const charId = decodeNativeAmsgPayload(action.notification)?.metadata?.charId;
      if (typeof charId === 'string' && charId) requestNativeNotificationOpen(charId);
    });
};

const registerToken = async (token: Token): Promise<void> => {
  const value = token.value?.trim();
  if (!value) return;
  localStorage.setItem(NATIVE_PUSH_TOKEN_STORAGE_KEY, value);
  try {
    const config = await ActiveMsgStore.getGlobalConfig();
    if (!isAmsg2WorkerActive(config) || config.pushMode === 'third-party') return;
    await ActiveMsgClient.registerNativePushToken(value);
  } catch (error) {
    console.info('[ActiveMsg:native] token 已保存，等待 Worker 连接后补登记', error);
  }
};

export const initNativeAmsgPush = async (): Promise<void> => {
  if (initialized) return;
  initialized = true;
  const handles: Array<{ remove: () => Promise<void> }> = [];
  try {
    await PushNotifications.createChannel({
      id: 'amsg2', name: '主动消息', description: '角色主动消息与定时消息',
      importance: 5, visibility: 1, vibration: true,
    }).catch(() => undefined);
    handles.push(await PushNotifications.addListener('registration', registerToken));
    handles.push(await PushNotifications.addListener('registrationError', (error) =>
      console.warn('[ActiveMsg:native] FCM registration 失败；请确认 APK 内 google-services.json 的包名与构建一致', error)));
    handles.push(await PushNotifications.addListener('pushNotificationReceived', receive));
    handles.push(await PushNotifications.addListener('pushNotificationActionPerformed', handleAction));
  } catch (error) {
    initialized = false;
    await Promise.all(handles.map((handle) => handle.remove().catch(() => undefined)));
    throw error;
  }

  let permission: { receive: string };
  try {
    const current = await PushNotifications.checkPermissions();
    permission = current.receive === 'prompt'
      ? await PushNotifications.requestPermissions()
      : current;
  } catch (error) {
    console.warn('[ActiveMsg:native] 读取通知权限失败，FCM 注册跳过', error);
    return;
  }
  if (permission.receive !== 'granted') return;
  try {
    await PushNotifications.register();
  } catch (error) {
    // Some shells have no matching google-services.json. Keep the listeners so a
    // later registration event (for example after a fixed APK update) still works.
    console.warn('[ActiveMsg:native] FCM 注册失败；缺少匹配包名的 google-services.json 时 APK 应改用 UnifiedPush', error);
  }
};
