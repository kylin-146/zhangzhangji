import {describe, expect, it, vi} from 'vitest';
import {decryptPayload, deriveUserEncryptionKey, encryptForStorage, encryptPayload} from '@rei-standard/amsg-server/cloudflare';
import {A10_KIND, a10ActivityHandler, a10Due, a10TaskId, enqueueA10Due, parseA10Config} from './a10Activity';

const CHAR_ID = 'char-a10';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const MASTER_KEY = 'a'.repeat(64);

const config = (overrides: Record<string, unknown> = {}) => ({
  v: 1,
  charId: CHAR_ID,
  contactName: '小满',
  timezone: 'UTC',
  activeHours: {start: '00:00', end: '23:59'},
  roles: {
    forum_post: {enabled: true, intervalMinutes: 240},
    submission: {enabled: false, intervalMinutes: 240},
    free_roam: {enabled: false, intervalMinutes: 240},
  },
  credId: 'chat:char-a10',
  prompt: '以角色口吻记录日常',
  ...overrides,
});

describe('A10 后台活动配置与到点判定', () => {
  it('按角色当地时间、活动窗口和间隔判定，不触发关闭的活动', () => {
    const value = parseA10Config(config())!;
    expect(a10Due(value, 'forum_post', Date.parse('2026-01-01T08:00:00Z'))).toBe(true);
    expect(a10Due(value, 'forum_post', Date.parse('2026-01-01T08:01:00Z'))).toBe(false);
    expect(a10Due(value, 'submission', Date.parse('2026-01-01T08:00:00Z'))).toBe(false);
    expect(a10Due(config({timezone: 'Asia/Shanghai', activeHours: {start: '17:00', end: '18:00'}}) as any, 'forum_post', Date.parse('2026-01-01T08:00:00Z'))).toBe(false);
  });
  it('拒绝缺少凭据或图文图片的坏配置，执行 ID 对同一分钟稳定', async () => {
    expect(parseA10Config(config({credId: ''}))).toBeNull();
    expect(parseA10Config(config({imageUrl: 'http://example.com/a.png'}))).toBeNull();
    const id = await a10TaskId(USER_ID, CHAR_ID, 'forum_post', 100);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await a10TaskId(USER_ID, CHAR_ID, 'forum_post', 100)).toBe(id);
  });
});

describe('A10 后台任务执行和结果出箱', () => {
  const makeCtx = (value: unknown) => {
    const taskId = 'task-1';
    return {
      charId: CHAR_ID,
      taskId,
      ctx: {
        task: {uuid: taskId},
        now: new Date('2026-01-01T08:00:00Z'),
        readState: async () => [{key: CHAR_ID, value: JSON.stringify(value)}],
      },
    };
  };
  it('到点读取加密状态，关闭后安静跳过；启用时生成可落地的结果', async () => {
    const make = makeCtx(config());
    const plan = await a10ActivityHandler.beforeFire({ctx: make.ctx as any, charId: CHAR_ID, taskMeta: {a10Role: 'forum_post', a10TaskId: 'task-1'}});
    expect('skip' in plan).toBe(false);
    expect((plan as any).messages[1].content).toContain('普通帖子');
    const result = {message: ''};
    const decision = await a10ActivityHandler.llmOutput({
      ctx: {
        llmOutputText: '今天的风很轻。'.repeat(600),
        emitResult: async (payload: Record<string, unknown>) => { result.message = payload.text as string; return {messageId: 'm1', pushed: false}; },
      } as any,
      state: (plan as any).state,
    });
    expect(decision).toEqual({decision: 'skip-push', reason: 'a10-result-emitted'});
    expect(result.message.length).toBeLessThanOrEqual(4000);
    expect(result.message.length).toBeGreaterThan(100);
    const disabled = config({roles: {forum_post: {enabled: false, intervalMinutes: 240}, submission: {enabled: false, intervalMinutes: 240}, free_roam: {enabled: false, intervalMinutes: 240}}});
    const skipped = await a10ActivityHandler.beforeFire({ctx: makeCtx(disabled).ctx as any, charId: CHAR_ID, taskMeta: {a10Role: 'forum_post', a10TaskId: 'task-1'}});
    expect('skip' in skipped && skipped.skip).toBe(true);
  });

  it('任务晚到几分钟仍按原排程槽执行，不会因当下不在间隔整点而漏掉', async () => {
    const delayed = makeCtx(config());
    delayed.ctx.now = new Date('2026-01-01T08:07:00Z');
    const plan = await a10ActivityHandler.beforeFire({ctx: delayed.ctx as any, charId: CHAR_ID, taskMeta: {a10Role: 'forum_post', a10TaskId: 'task-1', a10Slot: Date.parse('2026-01-01T08:00:00Z') / 60_000}});
    expect('skip' in plan).toBe(false);
  });

  it('删除角色清掉 A10 配置后，Cron 不再取到该配置也不生成任务', async () => {
    const userKey = await deriveUserEncryptionKey(USER_ID, MASTER_KEY);
    const stored = await encryptForStorage(JSON.stringify(config()), userKey);
    const stateRows: Array<Record<string, unknown>> = [{ user_id: USER_ID, key: CHAR_ID, value: stored }];
    const db = {
      prepare: (sql: string) => ({
        bind: (..._args: unknown[]) => ({
          all: async () => ({ results: sql.includes('scheduled_messages') ? [] : stateRows }),
        }),
      }),
    };
    const upstream = { fetch: vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })) } as any;
    expect(await enqueueA10Due({ db, masterKey: MASTER_KEY, token: 'token', upstream, env: {}, nowMs: Date.parse('2026-01-01T08:00:00Z') })).toBe(1);
    expect(upstream.fetch).toHaveBeenCalledTimes(1);

    // 删除角色用的 clearClientStateValue 在老 Worker 上写空串、新 Worker 上删行；两种终态都不得再排任务。
    stateRows[0].value = '';
    expect(await enqueueA10Due({ db, masterKey: MASTER_KEY, token: 'token', upstream, env: {}, nowMs: Date.parse('2026-01-01T08:00:00Z') })).toBe(0);
    stateRows.length = 0;
    expect(await enqueueA10Due({ db, masterKey: MASTER_KEY, token: 'token', upstream, env: {}, nowMs: Date.parse('2026-01-01T08:00:00Z') })).toBe(0);
    expect(upstream.fetch).toHaveBeenCalledTimes(1);
  });

  it('定时扫描把到期角色加密成固定任务 ID，重复扫描仍交同一任务', async () => {
    const userKey = await deriveUserEncryptionKey(USER_ID, MASTER_KEY);
    const stored = await encryptForStorage(JSON.stringify(config()), userKey);
    const db = {
      prepare: (sql: string) => ({bind: (...args: unknown[]) => ({all: async () => ({
        results: sql.includes('scheduled_messages') ? [] : [{user_id: USER_ID, key: CHAR_ID, value: stored}],
      })})}),
    };
    const requests: Array<{userId: string; body: any; path: string}> = [];
    const upstream = ({
      fetch: async (request: Request) => {
        const body = JSON.parse(await request.text());
        requests.push({userId: request.headers.get('X-User-Id') || '', body: await decryptPayload(body, userKey), path: new URL(request.url).pathname});
        return new Response(JSON.stringify({success: true, data: {uuid: 'task-id'}}), {status: 200, headers: {'content-type': 'application/json'}});
      },
    }) as any;
    const count = await enqueueA10Due({db, masterKey: MASTER_KEY, token: 'token', upstream, env: {}, nowMs: Date.parse('2026-01-01T08:00:00Z')});
    expect(count).toBe(1);
    expect(requests).toHaveLength(1);
    expect(requests[0].path).toBe('/schedule-message');
    expect(requests[0].userId).toBe(USER_ID);
    expect(requests[0].body.metadata).toMatchObject({amsgKind: A10_KIND, a10Role: 'forum_post', charId: CHAR_ID});
    expect(requests[0].body.messageSubtype).toBe('job');
    expect(requests[0].body.messageType).toBe('instant');
    await enqueueA10Due({db, masterKey: MASTER_KEY, token: 'token', upstream, env: {}, nowMs: Date.parse('2026-01-01T08:00:00Z')});
    expect(requests[1].body.uuid).toBe(requests[0].body.uuid);
  });
});
