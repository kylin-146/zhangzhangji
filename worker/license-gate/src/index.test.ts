import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from './index';

// Vite 5's builtin list predates node:sqlite; load Node's built-in driver dynamically for the D1 test adapter.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as any;
const schema = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const adminToken = 'test-admin-password-long-enough';
let sqlite: any;
let env: any;

class MemoryStatement {
    sql: string; params: unknown[] = [];
    constructor(sql: string) { this.sql = sql; }
    bind(...params: unknown[]) { const next = new MemoryStatement(this.sql); next.params = params; return next; }
    async first() { return sqlite.prepare(this.sql).get(...this.params as any[]) ?? null; }
    async all() { return { results: sqlite.prepare(this.sql).all(...this.params as any[]) }; }
    async run() { const result = sqlite.prepare(this.sql).run(...this.params as any[]); return { success: true, meta: { changes: Number(result.changes) } }; }
}
const db = { prepare: (sql: string) => new MemoryStatement(sql) };
const base = 'https://license.example';
const request = (path: string, init?: RequestInit) => worker.fetch(new Request(base + path, init), env);
const post = (path: string, body: unknown, token?: string) => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const adminPost = (path: string, body: unknown) => post(path, body, adminToken);
const createCode = async (label: string, maxDevices = 1) => (await adminPost('/admin/api/codes', { label, maxDevices })).json();

beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schema);
    env = { DB: db, LICENSE_ADMIN_TOKEN: adminToken };
});

describe('SullyOS 安装授权 Worker', () => {
    it('管理员生成邀请码后，设备可激活并用凭证持续检查；无密码不能管理', async () => {
        expect((await request('/admin/api/codes')).status).toBe(401);
        expect((await post('/admin/api/codes', { label: 'no auth' })).status).toBe(401);
        const created = await request('/admin/api/codes', { method: 'POST', headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ label: '朋友A', maxDevices: 2, note: '测试' }) });
        expect(created.status).toBe(201);
        const { code, license } = await created.json();
        expect(code).toMatch(/^SULLY-/);
        const activated = await post('/v1/activate', { code: code.toLowerCase().replace(/-/g, ' '), deviceId: 'device-alpha-0001', deviceName: 'Android' });
        expect(activated.status).toBe(200);
        const { deviceToken } = await activated.json();
        expect(deviceToken.length).toBeGreaterThan(30);
        expect((await post('/v1/check', { deviceId: 'device-alpha-0001', deviceToken })).status).toBe(200);
        expect((await post('/v1/check', { deviceId: 'different-device', deviceToken })).status).toBe(401);
        const list = await request('/admin/api/codes', { headers: { Authorization: `Bearer ${adminToken}` } }).then(r => r.json());
        expect(list.codes[0]).toMatchObject({ id: license.id, label: '朋友A', maxDevices: 2 });
        expect(list.codes[0].devices).toHaveLength(1);
        expect(JSON.stringify(list)).not.toContain(code);
        expect(JSON.stringify(list)).not.toContain(deviceToken);
    });

    it('停用邀请码后新激活和已绑定设备都立刻被拒绝，重新启用可恢复', async () => {
        const { code, license } = await createCode('可以收回', 2);
        const token = await (await post('/v1/activate', { code, deviceId: 'device-revoke-0001' })).json().then(d => d.deviceToken);
        expect((await adminPost(`/admin/api/codes/${license.id}/disable`, {})).status).toBe(200);
        expect(await post('/v1/check', { deviceId: 'device-revoke-0001', deviceToken: token }).then(r => r.json())).toMatchObject({ ok: false, code: 'license_disabled' });
        expect(await post('/v1/activate', { code, deviceId: 'device-new-00000001' }).then(r => r.json())).toMatchObject({ code: 'invalid_code' });
        await adminPost(`/admin/api/codes/${license.id}/enable`, {});
        expect((await post('/v1/check', { deviceId: 'device-revoke-0001', deviceToken: token })).status).toBe(200);
        await adminPost('/admin/api/devices/' + (await request('/admin/api/codes', { headers: { Authorization: `Bearer ${adminToken}` } }).then(r => r.json())).codes[0].devices[0].id + '/revoke', {});
        expect(await post('/v1/check', { deviceId: 'device-revoke-0001', deviceToken: token }).then(r => r.json())).toMatchObject({ code: 'device_revoked' });
    });

    it('设备数有上限，同设备重新激活会轮换旧凭证，旧凭证不能再用', async () => {
        const { code } = await createCode('单设备', 1);
        const first = await (await post('/v1/activate', { code, deviceId: 'device-single-0001' })).json();
        const secondDevice = await post('/v1/activate', { code, deviceId: 'device-single-0002' });
        expect(secondDevice.status).toBe(409);
        expect(await secondDevice.json()).toMatchObject({ code: 'device_limit' });
        const again = await (await post('/v1/activate', { code, deviceId: 'device-single-0001' })).json();
        expect(again.deviceToken).not.toBe(first.deviceToken);
        expect((await post('/v1/check', { deviceId: 'device-single-0001', deviceToken: first.deviceToken })).status).toBe(401);
        expect((await post('/v1/check', { deviceId: 'device-single-0001', deviceToken: again.deviceToken })).status).toBe(200);
    });

    it('过期时间到后激活和设备复核都会失败，缺少配置时安全拒绝', async () => {
        const expiresAt = Date.now() + 40;
        const { code } = await adminPost('/admin/api/codes', { label: '限时', maxDevices: 1, expiresAt }).then(r => r.json());
        await new Promise(resolve => setTimeout(resolve, 70));
        const expired = await post('/v1/activate', { code, deviceId: 'device-expiry-0001' });
        expect(expired.status).toBe(403);
        expect(await expired.json()).toMatchObject({ code: 'license_expired' });
        expect((await worker.fetch(new Request(base + '/v1/activate', { method: 'POST', body: '{}' }), {})).status).toBe(503);
        expect((await worker.fetch(new Request(base + '/admin/api/codes'), { DB: db } as any)).status).toBe(503);
        expect((await request('/admin', { method: 'GET' })).status).toBe(200);
        expect((await request('/health')).headers.get('cache-control')).toBe('no-store');
    });
});
