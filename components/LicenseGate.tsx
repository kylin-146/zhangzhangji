import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowClockwise, ShieldCheck } from '@phosphor-icons/react';
import {
    activateLicense, checkLicense, clearLicenseCredential, getLicenseDeviceId, isCredentialRejected, licenseDeviceName, licenseGateUrl,
    readLicenseCredential, saveLicenseCredential, type LicenseCredential,
} from '../utils/licenseGate';
import './license-gate.css';

type Phase = 'checking' | 'activate' | 'ready' | 'blocked';

function recheckInterval(): number {
    const value = Number(import.meta.env.VITE_LICENSE_RECHECK_MS);
    return Number.isFinite(value) && value >= 10_000 ? Math.min(value, 3_600_000) : 60_000;
}

/** 未激活或授权被收回时不会挂载 children，因此主界面和后台任务都不会启动。 */
export default function LicenseGate({ children }: { children: React.ReactNode }) {
    const endpoint = licenseGateUrl();
    const [phase, setPhase] = useState<Phase>(endpoint ? 'checking' : 'ready');
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [errorCode, setErrorCode] = useState('');
    const [busy, setBusy] = useState(false);
    const checkingRef = useRef(false);
    const busyRef = useRef(false);
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    const rememberCredential = (next: LicenseCredential) => {
        saveLicenseCredential(next);
        return next;
    };
    const acceptCheck = (current: LicenseCredential, info: { licenseLabel?: string; expiresAt?: number | null }) => {
        const next = rememberCredential({ ...current, ...(info.licenseLabel !== undefined ? { licenseLabel: info.licenseLabel } : {}), ...(info.expiresAt !== undefined ? { expiresAt: info.expiresAt } : {}) });
        if (!mountedRef.current) return;
        setError(''); setErrorCode(''); setPhase('ready');
    };
    const handleFailure = (cause: unknown, initial: boolean) => {
        const message = cause instanceof Error ? cause.message : '授权验证失败，请重试';
        const errorName = cause instanceof Error && 'code' in cause ? String((cause as any).code) : 'server_error';
        if (!mountedRef.current) return;
        if (isCredentialRejected(cause)) {
            clearLicenseCredential(); setError(message); setErrorCode(errorName); setPhase('activate');
        } else {
            setError(message); setErrorCode(errorName);
            if (initial) setPhase('blocked');
            else setPhase('blocked');
        }
    };
    const verify = useCallback(async (): Promise<void> => {
        if (!endpoint || checkingRef.current) return;
        const current = readLicenseCredential();
        if (!current) { setError(''); setErrorCode(''); setPhase('activate'); return; }
        checkingRef.current = true;
        try {
            const info = await checkLicense(endpoint, current);
            acceptCheck(current, info);
        } catch (cause) { handleFailure(cause, true); }
        finally { checkingRef.current = false; }
    }, [endpoint]);

    useEffect(() => {
        if (!endpoint) return;
        void verify();
    }, [endpoint, verify]);

    useEffect(() => {
        if (!endpoint || phase !== 'ready') return;
        const recheck = async () => {
            if (checkingRef.current) return;
            const current = readLicenseCredential();
            if (!current) { setError('授权凭证已被清除，请重新输入邀请码'); setErrorCode('invalid_credentials'); setPhase('activate'); return; }
            checkingRef.current = true;
            try {
                const info = await checkLicense(endpoint, current);
                acceptCheck(current, info);
            } catch (cause) {
                // App 后台保活/消息任务已经启动；授权被收回或断网时整页重载，确保它们也立刻停止。
                if (isCredentialRejected(cause)) clearLicenseCredential();
                mountedRef.current = false;
                window.location.reload();
            }
            finally { checkingRef.current = false; }
        };
        const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') void recheck(); }, recheckInterval());
        const onVisible = () => { if (document.visibilityState === 'visible') void recheck(); };
        window.addEventListener('focus', onVisible);
        window.addEventListener('online', onVisible);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('focus', onVisible);
            window.removeEventListener('online', onVisible);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [endpoint, phase]);

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (busyRef.current || !endpoint) return;
        if (!code.trim()) { setError('请输入邀请码'); setErrorCode('invalid_code'); return; }
        busyRef.current = true; setBusy(true); setError(''); setErrorCode('');
        try {
            const credential = await activateLicense(endpoint, { code, deviceId: getLicenseDeviceId(), deviceName: licenseDeviceName() });
            saveLicenseCredential(credential);
            if (!mountedRef.current) return;
            setCode(''); setPhase('ready');
        } catch (cause) {
            if (!mountedRef.current) return;
            setError(cause instanceof Error ? cause.message : '激活失败，请重试');
            setErrorCode(cause instanceof Error && 'code' in cause ? String((cause as any).code) : 'server_error');
        } finally { busyRef.current = false; setBusy(false); }
    };

    if (phase === 'ready') return <>{children}</>;
    return <div className="license-gate" data-license-gate={phase}>
        <div className="license-gate-glow license-gate-glow-a" aria-hidden="true" />
        <div className="license-gate-glow license-gate-glow-b" aria-hidden="true" />
        <div className="license-gate-card">
            <div className="license-gate-mark"><ShieldCheck size={34} weight="fill" /></div>
            <p className="license-gate-kicker">SULLYOS · ACCESS</p>
            {phase === 'checking' && <>
                <h1>正在验证使用授权</h1>
                <p className="license-gate-copy">正在确认这台设备的使用权限…</p>
                <div className="license-gate-loader" role="status"><span /><span /><span /></div>
            </>}
            {phase === 'activate' && <>
                <h1>邀请码激活</h1>
                <p className="license-gate-copy">请输入管理员提供的邀请码。激活成功后，这台设备才能进入蟑蟑机。</p>
                {error && <p role="alert" className="license-gate-error">{error}</p>}
                <form onSubmit={submit}>
                    <label htmlFor="license-invite-code">邀请码</label>
                    <input id="license-invite-code" aria-label="邀请码" value={code} onChange={event => setCode(event.target.value)} placeholder="SULLY-XXXX-XXXX-XXXX" autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy} />
                    <button type="submit" disabled={busy}>{busy ? '正在激活…' : '激活并进入'}</button>
                </form>
                <p className="license-gate-footnote">邀请码由管理员发放并绑定本机设备；停用后将无法继续使用。</p>
            </>}
            {phase === 'blocked' && <>
                <h1>暂时无法验证授权</h1>
                <p role="alert" className="license-gate-error">{error || '授权服务暂时不可用'}</p>
                <p className="license-gate-copy">需要连接授权服务器确认使用权限。请检查网络后重试；授权未通过前不会进入主界面。</p>
                <button type="button" className="license-gate-retry" onClick={() => { setError(''); setErrorCode(''); setPhase('checking'); void verify(); }}><ArrowClockwise size={18} weight="bold" />重试验证</button>
                {errorCode === 'misconfigured' && <p className="license-gate-footnote">请联系管理员检查授权 Worker 的数据库绑定。</p>}
            </>}
        </div>
        <p className="license-gate-brand">蟑蟑机 · SullyOS</p>
    </div>;
}
