export const LICENSE_DEVICE_KEY = 'sullyos_device_id_v1';
export const LICENSE_CREDENTIAL_KEY = 'sullyos_install_license_v1';

export interface LicenseCredential {
    deviceId: string;
    deviceToken: string;
    licenseLabel?: string;
    activatedAt?: number;
    expiresAt?: number | null;
}

export class LicenseGateError extends Error {
    code: string;
    status: number;
    constructor(code: string, status: number, message: string) {
        super(message); this.name = 'LicenseGateError'; this.code = code; this.status = status;
    }
}

/** 只有打包时配置了授权服务地址才启用门禁；未配置的网页/旧包不受影响。 */
export function licenseGateUrl(): string {
    const configured = typeof import.meta !== 'undefined' ? String(import.meta.env?.VITE_LICENSE_GATE_URL || '') : '';
    return configured.trim().replace(/\/+$/, '');
}
export function isLicenseGateEnabled(): boolean { return !!licenseGateUrl(); }

function storageOrNull(storage?: Storage): Storage | null {
    if (storage) return storage;
    try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

let ephemeralDeviceId = '';
export function getLicenseDeviceId(storage?: Storage): string {
    const target = storageOrNull(storage);
    try {
        const existing = target?.getItem(LICENSE_DEVICE_KEY);
        if (existing && /^[A-Za-z0-9_-]{8,128}$/.test(existing)) return existing;
        const created = crypto.randomUUID();
        target?.setItem(LICENSE_DEVICE_KEY, created);
        return created;
    } catch {
        if (!ephemeralDeviceId) ephemeralDeviceId = crypto.randomUUID();
        return ephemeralDeviceId;
    }
}

export function readLicenseCredential(storage?: Storage): LicenseCredential | null {
    try {
        const raw = storageOrNull(storage)?.getItem(LICENSE_CREDENTIAL_KEY);
        if (!raw) return null;
        const value = JSON.parse(raw) as Partial<LicenseCredential>;
        if (typeof value.deviceId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(value.deviceId)) return null;
        if (typeof value.deviceToken !== 'string' || !/^[A-Za-z0-9_-]{32,200}$/.test(value.deviceToken)) return null;
        return {
            deviceId: value.deviceId, deviceToken: value.deviceToken,
            ...(typeof value.licenseLabel === 'string' ? { licenseLabel: value.licenseLabel } : {}),
            ...(typeof value.activatedAt === 'number' ? { activatedAt: value.activatedAt } : {}),
            ...(value.expiresAt === null || typeof value.expiresAt === 'number' ? { expiresAt: value.expiresAt } : {}),
        };
    } catch { return null; }
}

export function saveLicenseCredential(credential: LicenseCredential, storage?: Storage): void {
    const target = storageOrNull(storage);
    if (!target) throw new LicenseGateError('storage_unavailable', 0, '无法保存本机授权，请检查存储权限');
    try { target.setItem(LICENSE_CREDENTIAL_KEY, JSON.stringify(credential)); }
    catch { throw new LicenseGateError('storage_unavailable', 0, '无法保存本机授权，请检查存储权限'); }
}
export function clearLicenseCredential(storage?: Storage): void {
    try { storageOrNull(storage)?.removeItem(LICENSE_CREDENTIAL_KEY); } catch { /* ignore */ }
}

export function isCredentialRejected(error: unknown): boolean {
    return error instanceof LicenseGateError && ['invalid_credentials', 'invalid_code', 'license_disabled', 'license_expired', 'device_revoked', 'device_limit'].includes(error.code);
}

const fallbackMessages: Record<string, string> = {
    network_error: '无法连接授权服务器，请联网后重试',
    timeout: '连接授权服务器超时，请检查网络后重试',
    invalid_code: '邀请码无效或已停用',
    invalid_credentials: '授权凭证无效，请重新输入邀请码',
    license_disabled: '邀请码已被停用',
    license_expired: '邀请码已过期',
    device_revoked: '这台设备的授权已被移除',
    device_limit: '这个邀请码可绑定的设备数已满',
    misconfigured: '授权服务尚未配置完成，请联系管理员',
    server_error: '授权服务暂时不可用，请稍后重试',
};

async function postLicense(endpoint: string, path: '/v1/activate' | '/v1/check', body: unknown, timeoutMs = 12000): Promise<Record<string, any>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
        response = await fetch(`${endpoint}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal, cache: 'no-store' });
    } catch (error: any) {
        const timedOut = error?.name === 'AbortError' || controller.signal.aborted;
        throw new LicenseGateError(timedOut ? 'timeout' : 'network_error', 0, fallbackMessages[timedOut ? 'timeout' : 'network_error']);
    } finally { clearTimeout(timer); }
    let data: any = null;
    try { data = await response.json(); } catch { /* non-json error */ }
    if (!response.ok || !data?.ok) {
        const code = typeof data?.code === 'string' ? data.code : response.status >= 500 ? 'server_error' : 'invalid_credentials';
        const message = typeof data?.message === 'string' && data.message.trim() ? data.message : (fallbackMessages[code] || '授权验证失败，请重试');
        throw new LicenseGateError(code, response.status, message);
    }
    return data;
}

export async function activateLicense(endpoint: string, input: { code: string; deviceId: string; deviceName?: string }): Promise<LicenseCredential> {
    const code = input.code.trim();
    if (!code) throw new LicenseGateError('invalid_code', 0, '请输入邀请码');
    const data = await postLicense(endpoint, '/v1/activate', { code, deviceId: input.deviceId, deviceName: input.deviceName || '' });
    if (typeof data.deviceToken !== 'string') throw new LicenseGateError('server_error', 500, '授权服务返回异常，请稍后重试');
    return {
        deviceId: input.deviceId, deviceToken: data.deviceToken, activatedAt: Date.now(),
        ...(typeof data.licenseLabel === 'string' ? { licenseLabel: data.licenseLabel } : {}),
        ...(data.expiresAt === null || typeof data.expiresAt === 'number' ? { expiresAt: data.expiresAt } : {}),
    };
}

export async function checkLicense(endpoint: string, credential: LicenseCredential): Promise<{ licenseLabel?: string; expiresAt?: number | null }> {
    const data = await postLicense(endpoint, '/v1/check', { deviceId: credential.deviceId, deviceToken: credential.deviceToken });
    return {
        ...(typeof data.licenseLabel === 'string' ? { licenseLabel: data.licenseLabel } : {}),
        ...(data.expiresAt === null || typeof data.expiresAt === 'number' ? { expiresAt: data.expiresAt } : {}),
    };
}

export function licenseDeviceName(): string {
    if (typeof navigator === 'undefined') return 'SullyOS';
    const platform = (navigator as any).userAgentData?.platform || navigator.platform || 'Web';
    return `SullyOS · ${String(platform).slice(0, 80)}`;
}
