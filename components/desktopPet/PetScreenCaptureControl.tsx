import React, {useEffect, useState} from 'react';
import {
    externalPetAvailable, getPetScreenCaptureStatus, requestPetScreenCapture,
    requestPetUsagePermission, setPetScreenCaptureObservation, stopPetScreenCapture,
    type PetScreenCaptureStatus,
} from '../../utils/desktopPet/externalPet';

/** Settings for the Android-only external screen look. Capture frames stay in native RAM
 * until the foreground runtime consumes one and sends it to the configured pet model. */
export function PetScreenCaptureControl() {
    const supported = externalPetAvailable();
    const [status, setStatus] = useState<PetScreenCaptureStatus | null>(null);
    const [packages, setPackages] = useState('');
    const [frequency, setFrequency] = useState<'low' | 'medium' | 'high'>('low');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const refresh = async () => {
        if (!supported) return;
        try {
            const next = await getPetScreenCaptureStatus();
            setStatus(next);
            setFrequency(next.frequency);
        } catch (cause) { setError(cause instanceof Error ? cause.message : '看屏状态读取失败'); }
    };
    useEffect(() => {
        void refresh();
        const timer = window.setInterval(() => void refresh(), 2500);
        const onVisible = () => { if (!document.hidden) void refresh(); };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onVisible);
        };
    }, [supported]);
    if (!supported) return null;
    const run = async (operation: () => Promise<PetScreenCaptureStatus>) => {
        if (busy) return;
        setBusy(true); setError('');
        try { const next = await operation(); setStatus(next); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '看屏操作失败'); }
        finally { setBusy(false); }
    };
    const enabledPackages = packages.split(/\s+/).filter(Boolean);
    return <section className="pet-card pet-local" aria-label="安卓外置桌宠看屏">
        <h3>外置桌宠看屏</h3>
        <p className="pet-hint">看屏需要每次由系统弹窗允许投屏；先点「授权屏幕看屏」，或双击悬浮桌宠。截屏只在内存中临时保留最近 3 张，回到蟑蟑机后再分批交给已配置的桌宠对话／识图 API 生成短评，不保存到相册，也不写入长期记忆。</p>
        <p className="pet-hint">自动模式只有在本次投屏授权仍有效且你指定的应用进入前台时，偶尔截一帧；锁屏、熄屏、受保护的黑画面和不在允许范围的应用会被跳过，退出蟑蟑机期间来不及处理的旧截屏会按数量上限丢弃。关闭开关立即停止。</p>
        <div className="a02-controls">
            <button type="button" disabled={busy} onClick={() => void run(requestPetUsagePermission)}>授予使用情况访问权限</button>
            <button type="button" disabled={busy} onClick={() => void run(async () => { const next = await requestPetScreenCapture(); await new Promise(resolve => window.setTimeout(resolve, 500)); return getPetScreenCaptureStatus(); })}>授权屏幕看屏</button>
            {status?.projectionActive && <button type="button" disabled={busy} onClick={() => void run(stopPetScreenCapture)}>停止投屏并关闭看屏</button>}
        </div>
        <label className="pet-setting"><span>允许自动看屏的应用包名（每行一个）</span><textarea rows={3} disabled={busy} placeholder="例如 com.tencent.mm" value={packages} onChange={event => setPackages(event.target.value)}/></label>
        <label className="pet-setting"><span>自动看屏频率</span><select disabled={busy} value={frequency} onChange={event => setFrequency(event.target.value as 'low' | 'medium' | 'high')}>
            <option value="low">低</option><option value="medium">中</option><option value="high">高</option>
        </select></label>
        <div className="a02-controls">
            <button type="button" disabled={busy || !status?.usagePermissionGranted || !enabledPackages.length || status?.enabled} onClick={() => void run(() => setPetScreenCaptureObservation(true, enabledPackages, frequency))}>开启自动看屏</button>
            {status?.enabled && <button type="button" disabled={busy} onClick={() => void run(() => setPetScreenCaptureObservation(false))}>关闭自动看屏</button>}
        </div>
        {status && <p className="pet-hint" role="status">
            {status.projectionActive ? '投屏已授权' : '尚未授权投屏'} · 自动看屏{status.enabled ? '已开启' : '未开启'} ·
            使用情况访问{status.usagePermissionGranted ? '已授权' : '未授权'}
            {!!status.pendingFrameCount && ` · 待处理 ${status.pendingFrameCount} 张`}
            {!!status.droppedFrames && ` · 超时/超出上限丢弃 ${status.droppedFrames} 张`}
            {!!status.skippedSensitive && ` · 跳过敏感画面 ${status.skippedSensitive} 张`}
        </p>}
        {error && <p className="pet-hint" role="alert">{error}</p>}
    </section>;
}
