import {DB, openDB} from './db';
import {mutateFriendFeed, readFriendFeed, PUBLIC_FRIEND_FEED} from './friendFeed';
import {putImageBlob} from './blobRef';
import {FRIEND_POST_TEXT_LIMIT} from './friendFeedLimits';
import {createForumPost, FORUM_DEFAULT_BOARD_ID, FORUM_POST_TEXT_LIMIT} from './forum';
import {resolveCharTimeZone} from './timezone';
import {ActiveMsgClient} from './activeMsgClient';
import {buildCharChatCredRow} from './amsgLlmCredentials';
import {isWeChatAutonomyAllowed} from './wechatAutonomy';
import type {APIConfig, CharacterProfile, XhsActivityRecord} from '../types';

export const A10_RESULT_KIND = 'a10_activity';
export const A10_NAMESPACE = 'a10_activity';
export const A10_SETTINGS_KEY = 'a10_activity_settings_v1';
export const A10_PENDING_SYNC_KEY = 'a10_activity_pending_sync_v1';
export const A10_SETTINGS_CHANGED = 'a10-activity-settings-changed';
export const A10_SYNC_STATE_CHANGED = 'a10-activity-sync-state-changed';
export type A10Role = 'forum_post' | 'submission' | 'free_roam';
export interface A10Settings {
  v: 1;
  charId: string;
  timezone: string;
  activeHours: {start: string; end: string};
  imageUrl?: string;
  contactName: string;
  roles: Record<A10Role, {enabled: boolean; intervalMinutes: number}>;
  credId?: string;
  prompt?: string;
}
/** 本机已保存、但云端还没有确认的一份设置。按角色持久化，启动/Worker 就绪时重放。 */
export interface A10PendingSync { at: number; error?: string }
type A10PendingSyncMap = Record<string, A10PendingSync>;
const defaultRole = () => ({enabled: false, intervalMinutes: 360});
const defaultPrompt = (char: CharacterProfile): string => {
  const persona = (char.systemPrompt || char.description || '').trim();
  return (`以${char.name}的身份，用自然、简短的口吻记录日常。${persona}`).slice(0, 2000);
};
export function defaultA10Settings(char: CharacterProfile): A10Settings {
  return {v: 1, charId: char.id, contactName: char.name, timezone: resolveCharTimeZone(char) || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
    activeHours: {start: '07:00', end: '23:00'}, prompt: defaultPrompt(char), roles: {forum_post: defaultRole(), submission: defaultRole(), free_roam: defaultRole()}};
}
const roleKeys: A10Role[] = ['forum_post', 'submission', 'free_roam'];
export function normalizeA10Settings(char: CharacterProfile, raw: unknown): A10Settings {
  const defaults = defaultA10Settings(char);
  if (!raw || typeof raw !== 'object') return defaults;
  const input = raw as Partial<A10Settings>;
  const clock = (value: unknown, fallback: string) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;
  const roles = {...defaults.roles};
  for (const key of roleKeys) {
    const role = input.roles?.[key];
    roles[key] = {enabled: role?.enabled === true, intervalMinutes: Number.isInteger(role?.intervalMinutes) && role!.intervalMinutes >= 240 && role!.intervalMinutes <= 10080 ? role!.intervalMinutes : 360};
  }
  return {...defaults, contactName: char.name, activeHours: {start: clock(input.activeHours?.start, defaults.activeHours.start), end: clock(input.activeHours?.end, defaults.activeHours.end)}, roles,
    imageUrl: typeof input.imageUrl === 'string' && /^https:\/\/\S+$/.test(input.imageUrl) && input.imageUrl.length <= 2048 ? input.imageUrl : undefined,
    prompt: typeof input.prompt === 'string' && input.prompt.trim() ? input.prompt.trim().slice(0, 2000) : defaults.prompt};
}

export async function readA10Settings(char: CharacterProfile): Promise<A10Settings> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('assets', 'readonly');
    const req = tx.objectStore('assets').get(A10_SETTINGS_KEY);
    req.onsuccess = () => {
      try { resolve(normalizeA10Settings(char, JSON.parse(req.result?.data || '{}')[char.id])); }
      catch (error) { reject(error); }
    };
    req.onerror = () => reject(req.error);
  });
}

const pendingSyncErrorMessage = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

const sanitizePendingSyncMap = (raw: unknown): A10PendingSyncMap => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const map: A10PendingSyncMap = {};
  for (const [charId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!charId || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as {at?: unknown; error?: unknown};
    map[charId] = {
      at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : 0,
      ...(typeof entry.error === 'string' && entry.error ? {error: entry.error.slice(0, 300)} : {}),
    };
  }
  return map;
};

const readPendingSyncMap = async (): Promise<A10PendingSyncMap> => {
  try {
    const db = await openDB();
    return await new Promise<A10PendingSyncMap>((resolve) => {
      const tx = db.transaction('assets', 'readonly');
      const req = tx.objectStore('assets').get(A10_PENDING_SYNC_KEY);
      req.onsuccess = () => {
        try { resolve(sanitizePendingSyncMap(JSON.parse(req.result?.data || '{}'))); }
        catch { resolve({}); }
      };
      req.onerror = () => resolve({});
    });
  } catch { return {}; }
};

const writePendingSyncMap = async (map: A10PendingSyncMap): Promise<void> => {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('assets', 'readwrite');
    const store = tx.objectStore('assets');
    if (Object.keys(map).length === 0) store.delete(A10_PENDING_SYNC_KEY);
    else store.put({id: A10_PENDING_SYNC_KEY, data: JSON.stringify(map)});
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('活动待同步状态保存失败'));
  });
};

const notifyA10SyncStateChanged = (charId?: string) => {
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(A10_SYNC_STATE_CHANGED, {detail: {charId}})); } catch { /* 非浏览器环境 */ }
  }
};

/** 串行化底账读写，避免两个角色同时保存时后写的一份覆盖前一份。 */
let pendingSyncWrite: Promise<unknown> = Promise.resolve();
const mutatePendingSyncMap = (mutate: (map: A10PendingSyncMap) => void): Promise<void> => {
  const next = pendingSyncWrite.then(async () => {
    const map = await readPendingSyncMap();
    mutate(map);
    await writePendingSyncMap(map);
    notifyA10SyncStateChanged();
  });
  pendingSyncWrite = next.catch(() => undefined);
  return next;
};

export async function markA10SyncPending(charId: string, error?: unknown): Promise<void> {
  if (!charId) return;
  const message = error === undefined ? '' : pendingSyncErrorMessage(error);
  await mutatePendingSyncMap(map => {
    map[charId] = {at: Date.now(), ...(message ? {error: message} : {})};
  });
}

export async function clearA10SyncPending(charId: string): Promise<void> {
  if (!charId) return;
  await mutatePendingSyncMap(map => { delete map[charId]; });
}

export async function getA10SyncPending(charId: string): Promise<A10PendingSync | null> {
  return (await readPendingSyncMap())[charId] ?? null;
}

export async function listA10PendingSyncIds(): Promise<string[]> {
  return Object.keys(await readPendingSyncMap());
}

/** Saving all roles in one row prevents overlapping tabs from replacing each other's edits. */
export async function saveA10Settings(char: CharacterProfile, settings: A10Settings): Promise<void> {
  const normalized = normalizeA10Settings(char, settings);
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('assets', 'readwrite');
    const store = tx.objectStore('assets');
    const req = store.get(A10_SETTINGS_KEY);
    req.onsuccess = () => {
      try {
        const all = JSON.parse(req.result?.data || '{}');
        all[char.id] = normalized;
        store.put({id: A10_SETTINGS_KEY, data: JSON.stringify(all)});
      } catch (error) { tx.abort(); reject(error); }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('活动设置保存失败'));
  });
  // 本机落盘和待同步底账之间被杀进程也不能丢重试机会：先记欠账，再让调用方尝试同步。
  await markA10SyncPending(char.id).catch(error => console.warn('[A10] 记录待同步状态失败，云端同步仍会尝试', error));
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(A10_SETTINGS_CHANGED, {detail: char.id}));
}

const remoteDisabledSettings = (settings: A10Settings, cred: ReturnType<typeof buildCharChatCredRow>): string => JSON.stringify({
  ...settings,
  roles: Object.fromEntries(roleKeys.map(key => [key, {...settings.roles[key], enabled: false}])) as A10Settings['roles'],
  credId: cred?.credId || settings.credId || 'disabled',
});

/** 关闭活动不依赖模型/推送订阅校验，先尽力把远端置为关闭；失败留给待同步底账继续重试。 */
const disableA10RemoteBestEffort = async (
  char: CharacterProfile,
  settings: A10Settings,
  cred: ReturnType<typeof buildCharChatCredRow>,
): Promise<void> => {
  try {
    await ActiveMsgClient.writeClientStateValue(A10_NAMESPACE, char.id, remoteDisabledSettings(settings, cred));
  } catch (error) {
    console.warn('[A10] 关闭远端后台活动失败，保留待同步状态', error);
  }
};

const a10SyncQueues = new Map<string, Promise<void>>();
const enqueueA10Sync = (charId: string, task: () => Promise<void>): Promise<void> => {
  const previous = a10SyncQueues.get(charId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  a10SyncQueues.set(charId, next);
  const clear = () => { if (a10SyncQueues.get(charId) === next) a10SyncQueues.delete(charId); };
  next.then(clear, clear);
  return next;
};

const performA10Sync = async (char: CharacterProfile, apiConfig: APIConfig): Promise<void> => {
  const settings = await readA10Settings(char);
  const anyEnabled = roleKeys.some(key => settings.roles[key].enabled);
  const cred = buildCharChatCredRow(char, char.activeMsg2Config, apiConfig);
  await markA10SyncPending(char.id).catch(error => console.warn('[A10] 记录待同步状态失败，继续尝试同步', error));
  try {
    if (anyEnabled) {
      if (settings.activeHours.start === settings.activeHours.end) throw new Error('活动开始和结束时间不能相同');
      if (settings.roles.submission.enabled && !settings.imageUrl) throw new Error('图文投稿需要一张不超过 2048 字符的 HTTPS 图片地址');
      if (!settings.prompt?.trim()) throw new Error('请填写角色活动口吻');
      if (!cred) {
        // 本地模型配置被移除后，不能让远端旧配置继续排程。网络不可用时仍保留待同步底账。
        await disableA10RemoteBestEffort(char, settings, cred);
        throw new Error('请先配置角色对话模型，再开启后台活动');
      }
      if (!(await ActiveMsgClient.probeA10ActivitySupport())) {
        await disableA10RemoteBestEffort(char, settings, cred);
        throw new Error('当前连接的 Worker 尚无角色后台活动能力，请先更新到本轮 Worker 后再同步。');
      }
      const subscription = await ActiveMsgClient.getRemotePushSubscription();
      if (!subscription?.exists) {
        await disableA10RemoteBestEffort(char, settings, cred);
        throw new Error('角色后台活动依赖主动消息 Worker 的推送订阅。请先在「主动消息 2.0 → 通知与设备」完成一次订阅并验证连接。');
      }
      await ActiveMsgClient.putLlmCredentials([cred]);
      await ActiveMsgClient.writeClientStateValue(A10_NAMESPACE, char.id, JSON.stringify({...settings, credId: cred.credId}));
    } else {
      // 关闭活动时不校验模型/Worker 能力/推送订阅：这些都不该拦住「把远端关掉」。
      await ActiveMsgClient.writeClientStateValue(A10_NAMESPACE, char.id, remoteDisabledSettings(settings, cred));
    }
  } catch (error) {
    await markA10SyncPending(char.id, error).catch(() => {});
    throw error;
  }
  const latest = await readA10Settings(char);
  // 上传期间本地又改过设置时不能替新设置销账，让它接下来的保存/重放继续负责。
  if (JSON.stringify(latest) === JSON.stringify(settings)) {
    await clearA10SyncPending(char.id).catch(() => {});
  }
};

/** 先本地后云端：失败保留待同步底账；成功后清除该角色的待同步标记。 */
export function syncA10Settings(char: CharacterProfile, apiConfig: APIConfig): Promise<void> {
  return enqueueA10Sync(char.id, () => performA10Sync(char, apiConfig));
}

const readStoredA10ApiConfig = (): APIConfig => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('os_api_config') : null;
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as APIConfig;
  } catch { /* 配置读不到时用空配置，开启的活动会在校验处继续保留待同步。 */ }
  return {baseUrl: '', apiKey: '', model: '', temperature: 0.7, maxTokens: 4096} as APIConfig;
};

/**
 * 应用启动 / Worker 就绪后重放本机已保存的 A10 设置。
 * 成功由 syncA10Settings 清掉该角色的底账；失败原样保留，等待下一次启动或连接变化。
 */
export async function resumePendingA10ActivitySync(options: {characters?: CharacterProfile[]; apiConfig?: APIConfig} = {}): Promise<{attempted: number; synced: number; failed: number}> {
  const ids = await listA10PendingSyncIds();
  if (ids.length === 0) return {attempted: 0, synced: 0, failed: 0};
  let characters = options.characters;
  if (!characters) {
    try { characters = await DB.getAllCharacters(); } catch { characters = []; }
  }
  const apiConfig = options.apiConfig ?? readStoredA10ApiConfig();
  let attempted = 0;
  let synced = 0;
  let failed = 0;
  for (const charId of ids) {
    if (!(await getA10SyncPending(charId))) continue;
    const char = characters.find(candidate => candidate.id === charId);
    if (!char) {
      // 角色已经删除：云端配置由删除路径清，底账也无需再留。
      await clearA10SyncPending(charId).catch(() => {});
      continue;
    }
    attempted += 1;
    try { await syncA10Settings(char, apiConfig); synced += 1; }
    catch (error) { failed += 1; console.warn('[A10] 待同步设置重放失败，保留待同步状态', charId, error); }
  }
  return {attempted, synced, failed};
}

/** 删除角色时一并清掉本机 A10 设置与待同步底账，避免已删角色的配置残留。 */
export async function removeA10ActivityLocalState(charId: string): Promise<void> {
  if (!charId) return;
  const db = await openDB();
  let changed = false;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('assets', 'readwrite');
    const store = tx.objectStore('assets');
    const req = store.get(A10_SETTINGS_KEY);
    req.onsuccess = () => {
      try {
        const all = JSON.parse(req.result?.data || '{}');
        if (all && typeof all === 'object' && !Array.isArray(all) && Object.prototype.hasOwnProperty.call(all, charId)) {
          delete all[charId];
          changed = true;
          if (Object.keys(all).length === 0) store.delete(A10_SETTINGS_KEY);
          else store.put({id: A10_SETTINGS_KEY, data: JSON.stringify(all)});
        }
      } catch (error) {
        try { tx.abort(); } catch { /* 事务可能已经结束 */ }
        reject(error);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('活动设置删除失败'));
  });
  await clearA10SyncPending(charId).catch(() => {});
  if (changed && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(A10_SETTINGS_CHANGED, {detail: charId}));
}

type A10Payload = {resultKind: string; taskId: string; activityKind: A10Role; charId: string; createdAt: number;
  title?: string; text: string; imageUrl?: string; metadata?: Record<string, unknown>};
export function parseA10Result(value: unknown): A10Payload | null {
  if (!value || typeof value !== 'object') return null;
  const p = value as Partial<A10Payload>;
  if (p.resultKind !== A10_RESULT_KIND || !p.taskId || typeof p.taskId !== 'string' || p.taskId.length > 200 ||
      !roleKeys.includes(p.activityKind as A10Role) || !p.charId || typeof p.charId !== 'string' ||
      typeof p.text !== 'string' || !p.text.trim() || p.text.length > 12000 ||
      typeof p.createdAt !== 'number' || !Number.isFinite(p.createdAt) || p.createdAt <= 0 ||
      (p.title != null && (typeof p.title !== 'string' || p.title.length > 80)) ||
      (p.imageUrl != null && (typeof p.imageUrl !== 'string' || !/^https:\/\//.test(p.imageUrl)))) return null;
  return p as A10Payload;
}

const fallbackIllustration = async (title: string, text: string): Promise<string> => {
  const safe = (input: string) => input.replace(/[<>&"']/g, char => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[char] || char));
  const label = safe(title.slice(0, 24));
  const subtitle = safe(text.replace(/\s+/g, ' ').slice(0, 42));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fce7f3"/><stop offset="1" stop-color="#bfdbfe"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="525" cy="76" r="42" fill="#fbbf24"/><path d="M0 300 155 160 280 250 400 185 640 310V360H0" fill="#93c5fd"/><text x="32" y="62" font-size="28" font-family="sans-serif" fill="#1e293b">${label}</text><text x="32" y="98" font-size="18" font-family="sans-serif" fill="#475569">${subtitle}</text></svg>`;
  return putImageBlob(new Blob([svg], {type: 'image/svg+xml'}));
};

/** Fetch the configured illustration into the same local media path used by ordinary posts.
 * Remote hosts may refuse CORS from the app; a legible local illustration keeps the submission
 * playable instead of losing the text or writing an image URL that feed validation rejects. */
const captureSubmissionImage = async (url: string, title: string, text: string): Promise<string> => {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
    const response = await fetch(url, {signal: controller?.signal, credentials: 'omit', mode: 'cors'});
    if (timer) clearTimeout(timer);
    const type = response.headers.get('content-type') || '';
    const blob = response.ok && /^image\//i.test(type) ? await response.blob() : null;
    if (blob && blob.size > 0 && blob.size <= 10 * 1024 * 1024) return await putImageBlob(blob);
  } catch { /* The local illustrated fallback below remains usable offline. */ }
  return fallbackIllustration(title, text);
};

/** Returns true only after a committed local transaction (including an existing task ID). */
export async function applyA10ActivityResult(value: unknown): Promise<boolean> {
  const result = parseA10Result(value);
  if (!result) return false;
  const db = await openDB();
  const char = await new Promise<CharacterProfile | undefined>((resolve, reject) => {
    const tx = db.transaction('characters', 'readonly');
    const req = tx.objectStore('characters').get(result.charId);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (!char) return false;
  // 住院中的角色不应该继续发帖、投稿或自由活动；云端已排程的结果也只确认收到，不落到动态。
  if ((char.medical?.conditions || []).some(condition => condition.hospitalized)) return true;
  const id = `a10:${result.taskId}`;
  if (result.activityKind === 'free_roam') {
    const activity: XhsActivityRecord = {id, characterId: result.charId, timestamp: result.createdAt, actionType: 'post',
      content: {title: result.title || '自由活动', body: result.text}, thinking: '', result: 'success', resultMessage: '后台自由活动'};
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('xhs_activities', 'readwrite');
      const store = tx.objectStore('xhs_activities');
      const req = store.get(id);
      req.onsuccess = () => { if (!req.result) store.add(activity); };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('自由活动保存失败'));
    });
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('a10-activity-changed'));
    return true;
  }
  if (result.activityKind === 'forum_post') {
    // The Worker may have generated this before the permission changed. Acknowledge the
    // stale result without writing a post so that subsequent inbox drains cannot revive it.
    if (!isWeChatAutonomyAllowed(char, 'forumPost')) return true;
    await createForumPost({
      id, taskId: result.taskId, boardId: FORUM_DEFAULT_BOARD_ID,
      title: result.title?.trim().slice(0, 80) || '角色动态',
      text: result.text.trim().slice(0, FORUM_POST_TEXT_LIMIT),
      authorId: result.charId, authorName: char.name, authorKind: 'character', createdAt: result.createdAt,
    });
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('a10-activity-changed'));
    return true;
  }
  const feed = await readFriendFeed();
  if (feed.posts.some(post => post.id === id)) return true;
  const text = result.text.trim().slice(0, FRIEND_POST_TEXT_LIMIT);
  const segments: string[] = [];
  if (result.activityKind === 'submission') {
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      for (let i = 0; i < trimmed.length && segments.length < 40; i += 200) segments.push(trimmed.slice(i, i + 200));
    }
  }
  const title = result.title?.trim().slice(0, 80) || (result.activityKind === 'submission' ? '图文投稿' : '角色动态');
  const mediaRef = result.activityKind === 'submission'
    ? await captureSubmissionImage(result.imageUrl!, title, text)
    : undefined;
  await mutateFriendFeed((state, chars) => {
    if (state.posts.some(post => post.id === id)) return;
    if (!chars.some(c => c.id === result.charId)) throw new Error('角色已删除');
    let circle = state.circles.find(c => c.id === PUBLIC_FRIEND_FEED)
      || (state.publicFeed ? undefined : state.circles.find(c => c.memberIds.includes(result.charId)));
    if (!circle) {
      if (state.publicFeed) throw new Error('公共广场还没有初始化');
      circle = {id: `a10:${result.charId}`, name: `${char.name}的动态`, description: '角色后台活动', memberIds: [result.charId], createdAt: result.createdAt};
      state.circles.push(circle);
    }
    state.posts.push({id, circleId: circle.id,
      audienceIds: circle.id === PUBLIC_FRIEND_FEED ? circle.memberIds : circle.memberIds.filter(member => chars.some(c => c.id === member)),
      authorId: result.charId, authorName: char.name, text, createdAt: result.createdAt, comments: [], accountId: 'main',
      ...(result.activityKind === 'submission' ? {submission: {title, segments: segments.length ? segments : [text]}, images: mediaRef ? [{url: mediaRef, thumbnail: mediaRef}] : []} : {})});
  });
  return true;
}
