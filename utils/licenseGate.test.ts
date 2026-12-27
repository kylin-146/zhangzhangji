import { describe, expect, it, vi } from 'vitest';
import {
    activateLicense, checkLicense, clearLicenseCredential, getLicenseDeviceId, isCredentialRejected, LicenseGateError,
    readLicenseCredential, saveLicenseCredential,
} from './licenseGate';

function memoryStorage() {
    const values = new Map<string, string>();
    return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); },
    } as unknown as Storage;
}
const deviceId = 'device-test-000001';
const credential = { deviceId, deviceToken: 'a'.repeat(43), licenseLabel: '朋友 A' };

describe('安装邀请码门禁客户端', () => {
    it('设备 ID 首次生成后持久化，损坏或缺失凭证不会误放行', () => {
        const storage = memoryStorage();
        const first = getLicenseDeviceId(storage);
        expect(first).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
        expect(getLicenseDeviceId(storage)).toBe(first);
        expect(readLicenseCredential(storage)).toBeNull();
        storage.setItem('sullyos_install_license_v1', '{bad json');
        expect(readLicenseCredential(storage)).toBeNull();
        saveLicenseCredential(credential, storage);
        expect(readLicenseCredential(storage)).toMatchObject(credential);
        clearLicenseCredential(storage);
        expect(readLicenseCredential(storage)).toBeNull();
    });

    it('邀请码激活返回设备凭证，后续 check 只读取服务端结果', async () => {
        const calls: Array<{ url: string; body: any }> = [];
        const fetchMock = vi.fn(async (input: any, init?: RequestInit) => {
            calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
            return new Response(JSON.stringify({ ok: true, deviceToken: 'b'.repeat(43), licenseLabel: '朋友 A', expiresAt: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        });
        vi.stubGlobal('fetch', fetchMock);
        const activated = await activateLicense('https://license.example', { code: ' azhang-AAAA-BBBB-CCCC ', deviceId, deviceName: 'Android' });
        expect(calls[0]).toMatchObject({ url: 'https://license.example/v1/activate', body: { code: 'azhang-AAAA-BBBB-CCCC', deviceId, deviceName: 'Android' } });
        expect(activated.deviceToken).toBe('b'.repeat(43));
        expect(activated.licenseLabel).toBe('朋友 A');
        const checked = await checkLicense('https://license.example', activated);
        expect(calls[1]).toMatchObject({ url: 'https://license.example/v1/check', body: { deviceId, deviceToken: 'b'.repeat(43) } });
        expect(checked).toMatchObject({ licenseLabel: '朋友 A', expiresAt: null });
        expect(JSON.stringify(calls[1])).not.toContain('SULLY');
    });

    it('停用、移除设备、过期都是拒绝态；断网和服务器异常不会被误判为可重新申请', async () => {
        for (const code of ['license_disabled', 'device_revoked', 'license_expired', 'invalid_credentials', 'device_limit']) {
            vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false, code, message: '拒绝' }), { status: 403 })));
            const error = await checkLicense('https://license.example', credential).catch(cause => cause);
            expect(error).toBeInstanceOf(LicenseGateError);
            expect(error.code).toBe(code);
            expect(isCredentialRejected(error)).toBe(true);
        }
        vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
        const network = await checkLicense('https://license.example', credential).catch(cause => cause);
        expect(network.code).toBe('network_error');
        expect(isCredentialRejected(network)).toBe(false);
        vi.stubGlobal('fetch', vi.fn(async () => new Response('unavailable', { status: 503 })));
        const server = await checkLicense('https://license.example', credential).catch(cause => cause);
        expect(server.code).toBe('server_error');
        expect(isCredentialRejected(server)).toBe(false);
    });
});
