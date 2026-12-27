import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { createD1Adapter, deriveUserEncryptionKey, encryptForStorage } from '@rei-standard/amsg-server/cloudflare';
import worker, { inspectWorkerEnv } from './index';
import { A10_NAMESPACE, a10Due, parseA10Config } from './a10Activity';
import { charCredId } from '../../../utils/amsgLlmCredentials';

vi.mock('../../../utils/activeMsgStore', () => ({ ActiveMsgStore: {} }));

type SqliteModule = { DatabaseSync: new (path: string) => any };
const require_ = createRequire(import.meta.url);
const sqlite = require_('node:sqlite') as SqliteModule;
const webpush = require_('web-push');

const createD1 = () => {
  const db = new sqlite.DatabaseSync(':memory:');
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values.map(v => (v === undefined ? null : v))),
    first: async () => { const row = db.prepare(sql).get(...params); return row ? { ...row } : null; },
    all: async () => ({ results: db.prepare(sql).all(...params).map((row: object) => ({ ...row })), success: true, meta: {} }),
    run: async () => {
      const info = db.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
    },
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: { run(): Promise<unknown> }[]) => {
      const results = [];
      for (const item of statements) results.push(await item.run());
      return results;
    },
    raw: db,
  };
};

const CHAR_ID = 'char-a10-sim';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const MASTER_KEY = 'a'.repeat(64);

const currentUtcClock = () => {
  const now = new Date();
  const start = now.getUTCHours() * 60 + now.getUTCMinutes();
  const end = (start + 1) % 1440;
  const clock = (value: number) => `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
  return { start: clock(start), end: clock(end) };
};

describe('A10 本地 Worker 全链路模拟', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('从加密角色配置排程到模型结果 outbox，不依赖 Cloudflare', async () => {
    // Keep the one-minute active window from rolling while the test sets up.
    if (new Date().getUTCSeconds() >= 55) {
      await new Promise(resolve => setTimeout(resolve, (60 - new Date().getUTCSeconds()) * 1000));
    }
    const d1 = createD1();
    await createD1Adapter(d1 as any).initSchema();
    const key = await deriveUserEncryptionKey(USER_ID, MASTER_KEY);
    const hours = currentUtcClock();
    const config = {
      v: 1, charId: CHAR_ID, contactName: '小满', timezone: 'UTC', activeHours: hours,
      roles: {
        forum_post: { enabled: true, intervalMinutes: 240 },
        submission: { enabled: false, intervalMinutes: 240 },
        free_roam: { enabled: false, intervalMinutes: 240 },
      },
      credId: charCredId(CHAR_ID, 'chat'), prompt: '用温柔简短的口吻写日常。', imageUrl: undefined,
    };
    d1.raw.prepare('INSERT INTO client_state (user_id, namespace, key, value, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(USER_ID, A10_NAMESPACE, CHAR_ID, await encryptForStorage(JSON.stringify(config), key), Date.now());
    d1.raw.prepare('INSERT INTO llm_credentials (user_id, cred_id, encrypted_value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(USER_ID, config.credId, await encryptForStorage(JSON.stringify({
        apiUrl: 'https://llm.test/v1/chat/completions', apiKey: 'sk-sim', primaryModel: 'sim-model',
      }), key), new Date().toISOString(), new Date().toISOString());
    // Upstream schedule-message requires a registered subscription even though A10 results
    // are outbox-only (notification.show=false). Seed an offline test subscription.
    d1.raw.prepare('INSERT INTO push_subscriptions (user_id, subscription, updated_at) VALUES (?, ?, ?)')
      .run(USER_ID, await encryptForStorage(JSON.stringify({
        endpoint: 'https://push.test/subscription', keys: { p256dh: 'test-p256dh', auth: 'test-auth' },
      }), key), Date.now());

    const vapid = webpush.generateVAPIDKeys();
    const kicked: string[] = [];
    const env = {
      AMSG_MASTER_KEY: MASTER_KEY, VAPID_EMAIL: 'mailto:a10-sim@example.com',
      VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey,
      AMSG_SERVER_TOKEN: 'sim-token', DB: d1,
      INSTANT_TICK: { idFromName: (name: string) => name, get: () => ({ fetch: async (_url: string, init: { body: string }) => {
        kicked.push(String(init.body)); return new Response(null, { status: 204 });
      } }) },
    } as any;
    const waitUntil: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => { waitUntil.push(p.catch(() => {})); } };
    const calls: string[] = [];
    const errors: unknown[][] = [];
    const warnings: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args); });
    vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => { warnings.push(args); });
    vi.stubGlobal('fetch', async (input: any, init: any = {}) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.startsWith('https://llm.test/')) {
        const body = JSON.parse(init.body);
        calls.push(JSON.stringify(body));
        return Response.json({ choices: [{ message: { role: 'assistant', content: '今天风很轻，我在窗边记下这一刻。' } }] });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const tick = async (scheduledTime: number) => {
      await (worker as any).scheduled({ scheduledTime, cron: '* * * * *' }, env, ctx);
      await Promise.allSettled(waitUntil.splice(0));
    };
    const now = Date.now();
    const parsed = parseA10Config(config);
    expect(parsed && a10Due(parsed, 'forum_post', now)).toBe(true);
    const envReport = inspectWorkerEnv(env);
    expect(envReport.ok).toBe(true);
    await tick(now);
    const tasks = d1.raw.prepare('SELECT uuid, message_type, status FROM scheduled_messages').all() as Array<Record<string, unknown>>;
    expect(tasks.some(task => String(task.uuid).length > 10 && task.message_type === 'instant')).toBe(true);

    await tick(now + 1000);
    // 上游 scheduled 会在同一任务可执行时领取它；若起跳器尚未运行，再补一跳模拟延迟。
    if (!calls.length) await tick(now + 2000);
    const tasksAfter = d1.raw.prepare('SELECT uuid FROM scheduled_messages').all() as Array<Record<string, unknown>>;
    expect(tasksAfter.length).toBe(tasks.length);
    const outbox = d1.raw.prepare('SELECT message_id, task_uuid, payload, created_at FROM message_outbox').all() as Array<Record<string, unknown>>;
    expect(calls.length).toBeGreaterThanOrEqual(1);
    expect(outbox.length).toBeGreaterThanOrEqual(1);
    expect(outbox[0].message_id).toBeTruthy();
    expect(calls[0]).toContain('用温柔简短的口吻');
  });
});
