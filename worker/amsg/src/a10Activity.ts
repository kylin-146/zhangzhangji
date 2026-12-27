import { decryptFromStorage, deriveUserEncryptionKey, encryptPayload } from '@rei-standard/amsg-server/cloudflare';
import { unpackStateValue } from '../../../utils/amsgFirePack';
import { AMSG_BACKGROUND_JOB_SUBTYPE } from '../../../utils/amsgTaskKinds';
import type { FireKindHandler } from './fireKinds';

/** 通过已有加密 PUT /client-state 写入；不为 A10 增设身份不明的写入端点。 */
export const A10_NAMESPACE = 'a10_activity';
export const A10_KIND = 'a10_activity';
export const A10_ROLES = ['forum_post', 'submission', 'free_roam'] as const;
export type A10Role = typeof A10_ROLES[number];
export interface A10Config {
  v: 1;
  charId: string;
  contactName: string;
  timezone: string;
  /** 允许执行的当地时间窗口；跨午夜可写 start > end。 */
  activeHours: { start: string; end: string };
  roles: Record<A10Role, { enabled: boolean; intervalMinutes: number }>;
  /** 上游 /llm-credentials 中已有的 credId，不含密钥。 */
  credId: string;
  /** 角色设定由客户端在已有授权上下文中准备。 */
  prompt: string;
  /** 图文投稿使用已托管且可展示的 HTTPS 图片。 */
  imageUrl?: string;
}

const clockMinutes = (clock: string): number | null => {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)) return null;
  return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
};
const allowedZone = (zone: string): boolean => {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
};
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export const parseA10Config = (raw: unknown): A10Config | null => {
  if (!isObject(raw) || raw.v !== 1 || typeof raw.charId !== 'string' || !raw.charId || raw.charId.length > 160
    || typeof raw.contactName !== 'string' || !raw.contactName || raw.contactName.length > 160
    || typeof raw.timezone !== 'string' || !allowedZone(raw.timezone)
    || typeof raw.credId !== 'string' || !raw.credId || raw.credId.length > 200
    || typeof raw.prompt !== 'string' || !raw.prompt || raw.prompt.length > 16_000
    || !isObject(raw.activeHours) || !isObject(raw.roles)) return null;
  const start = clockMinutes(String(raw.activeHours.start));
  const end = clockMinutes(String(raw.activeHours.end));
  if (start === null || end === null || start === end) return null;
  for (const role of A10_ROLES) {
    const value = raw.roles[role];
    if (!isObject(value) || typeof value.enabled !== 'boolean' || !Number.isInteger(value.intervalMinutes)
      || (value.intervalMinutes as number) < 240 || (value.intervalMinutes as number) > 10_080) return null;
  }
  if (raw.imageUrl !== undefined && (typeof raw.imageUrl !== 'string' || !/^https:\/\/[^\s]+$/i.test(raw.imageUrl) || raw.imageUrl.length > 2048)) return null;
  return raw as unknown as A10Config;
};

/** 依角色当地钟取分钟；使用服务器事件时刻，避免延迟执行生成错日的执行 ID。 */
export const a10WallClock = (nowMs: number, zone: string): { day: string; minute: number } => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(nowMs));
  const get = (name: string) => parts.find(part => part.type === name)?.value ?? '00';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, minute: Number(get('hour')) * 60 + Number(get('minute')) };
};
export const a10Due = (config: A10Config, role: A10Role, nowMs: number): boolean => {
  const setting = config.roles[role];
  if (!setting.enabled || (role === 'submission' && !config.imageUrl)) return false;
  const { minute } = a10WallClock(nowMs, config.timezone);
  const start = clockMinutes(config.activeHours.start)!;
  const end = clockMinutes(config.activeHours.end)!;
  const offset = (minute - start + 1440) % 1440;
  const length = (end - start + 1440) % 1440;
  return offset < length && offset % setting.intervalMinutes === 0;
};

/** UUID v4 shape backed by SHA-256, stable for repeated cron delivery of the same minute. */
export const a10TaskId = async (userId: string, charId: string, role: A10Role, epochMinute: number): Promise<string> => {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([userId, charId, role, epochMinute]))));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes.slice(0, 16)].map(n => n.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

type D1 = { prepare(sql: string): { bind(...values: unknown[]): { all(): Promise<{ results: Array<Record<string, unknown>> }> } } };
type Scheduler = { fetch(request: Request, env: unknown): Promise<Response> };
export const enqueueA10Due = async (args: { db: D1; masterKey: string; token?: string; upstream: Scheduler; env: unknown; nowMs: number }): Promise<number> => {
  const rows = (await args.db.prepare('SELECT user_id, key, value FROM client_state WHERE namespace = ?').bind(A10_NAMESPACE).all()).results;
  let created = 0;
  for (const row of rows) {
    const userId = row.user_id;
    if (typeof userId !== 'string' || typeof row.key !== 'string' || typeof row.value !== 'string') continue;
    let config: A10Config | null = null;
    let userKey: string;
    try {
      userKey = await deriveUserEncryptionKey(userId, args.masterKey);
      config = parseA10Config(JSON.parse(await decryptFromStorage(row.value, userKey)));
    } catch { continue; }
    if (!config || config.charId !== row.key) continue;
    for (const role of A10_ROLES) {
      if (!a10Due(config, role, args.nowMs)) continue;
      const epochMinute = Math.floor(args.nowMs / 60_000);
      const taskId = await a10TaskId(userId, config.charId, role, epochMinute);
      // The scheduler keeps completed rows briefly. Re-invoking the same minute must not
      // enqueue the same slot again, which would otherwise spend a second model call.
      const existing = await args.db.prepare('SELECT uuid FROM scheduled_messages WHERE uuid = ? LIMIT 1').bind(taskId).all();
      if (existing.results.length) continue;
      const task = {
        uuid: taskId, clientTaskId: taskId, contactName: config.contactName,
        messageType: 'instant', messageSubtype: AMSG_BACKGROUND_JOB_SUBTYPE, recurrenceType: 'none',
        messages: [{ role: 'user', content: 'A10 activity placeholder' }],
        credRefs: { chat: config.credId },
        metadata: { charId: config.charId, charName: config.contactName, source: 'active_msg_2', amsgKind: A10_KIND, a10Role: role, a10TaskId: taskId, a10Slot: epochMinute },
      };
      try {
        const url = new URL('https://amsg.internal/schedule-message');
        const response = await args.upstream.fetch(new Request(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-User-Id': userId, 'X-Payload-Encrypted': 'true',
            'X-Encryption-Version': '1', ...(args.token ? { 'X-Client-Token': args.token } : {}) },
          body: JSON.stringify(await encryptPayload(task, userKey)),
        }), args.env);
        // 上游的重复 UUID 返回 200 的 already_scheduled 或 409；下一跳使用同一个 ID 安全重放。
        if (response.status === 409) {
          const body = await response.clone().text().catch(() => '');
          console.error('[amsg:a10] task enqueue conflict', { status: response.status, taskId, body: body.slice(0, 300) });
          continue;
        }
        if (!response.ok) {
          console.error('[amsg:a10] task enqueue failed', { status: response.status, taskId });
          continue;
        }
        created += 1;
      } catch (error) {
        // One tenant/role failure must not suppress every later character in this cron tick.
        console.error('[amsg:a10] task enqueue threw, retrying next minute', { taskId, error });
      }
    }
  }
  return created;
};

export const a10ActivityHandler: FireKindHandler = {
  async beforeFire({ ctx, charId, taskMeta }) {
    const role = taskMeta.a10Role;
    const taskId = taskMeta.a10TaskId;
    if (!A10_ROLES.includes(role as A10Role) || typeof taskId !== 'string' || ctx.task.uuid !== taskId) {
      throw new Error('A10 task metadata does not match task identity');
    }
    const rows = await ctx.readState(A10_NAMESPACE);
    const stored = rows.find(row => row.key === charId)?.value;
    let config: A10Config | null = null;
    if (stored) {
      try { config = parseA10Config(JSON.parse(await unpackStateValue(stored))); } catch { config = null; }
    }
    // A cron/user-scheduling delay must not make an already due slot disappear. Validate the
    // original slot (metadata), while still honoring a later disable/removal immediately.
    const slot = typeof taskMeta.a10Slot === 'number' && Number.isFinite(taskMeta.a10Slot)
      ? taskMeta.a10Slot * 60_000 : ctx.now.getTime();
    if (!config || config.charId !== charId || !a10Due(config, role as A10Role, slot)) return { skip: true, reason: 'A10 role disabled, outside active hours, or config removed' };
    if (role === 'submission' && !config.imageUrl) return { skip: true, reason: 'A10 submission image missing' };
    const instruction = role === 'forum_post' ? '写一条可以发在角色动态里的普通帖子' : role === 'submission' ? '为图文投稿写多段字幕，每行一段，每段不超过 200 字' : '写一条自由活动记录';
    return {
      messages: [{ role: 'system', content: config.prompt }, { role: 'user', content: `${instruction}。只输出正文，不写格式标记。` }],
      state: { role, taskId, charId, imageUrl: role === 'submission' ? config.imageUrl : undefined },
    };
  },
  async llmOutput({ ctx, state }) {
    const data = state as { role: A10Role; taskId: string; charId: string; imageUrl?: string };
    const text = ctx.llmOutputText?.trim();
    if (!text) return { decision: 'skip-push', reason: 'a10-empty-output' };
    if (typeof ctx.emitResult !== 'function') {
      console.warn('[amsg:a10] this worker has no persistent result outbox; skip without retrying the LLM', data.taskId);
      return { decision: 'skip-push', reason: 'a10-outbox-unsupported' };
    }
    try {
      await ctx.emitResult({
        resultKind: A10_KIND, messageKind: 'result', taskId: data.taskId, activityKind: data.role,
        charId: data.charId, createdAt: Date.now(), text: text.slice(0, 4000),
        ...(data.imageUrl ? { imageUrl: data.imageUrl } : {}), notification: { show: false },
      });
    } catch (error) {
      console.warn('[amsg:a10] result could not enter outbox; skip without retrying the LLM', data.taskId, error);
      return { decision: 'skip-push', reason: 'a10-outbox-failed' };
    }
    return { decision: 'skip-push', reason: 'a10-result-emitted' };
  },
};
