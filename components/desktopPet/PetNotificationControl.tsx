import React, {useEffect, useState} from 'react';
import {externalPetAvailable, getPetNotificationStatus, getPetNotificationSnapshot,
    requestPetNotificationPermission, setPetNotificationObservation,
    type PetNotificationSnapshot, type PetNotificationStatus} from '../../utils/desktopPet/externalPet';

export function PetNotificationControl() {
    const supported = externalPetAvailable();
    const [status, setStatus] = useState<PetNotificationStatus | null>(null);
    const [packageNames, setPackageNames] = useState('');
    const [snapshot, setSnapshot] = useState<PetNotificationSnapshot | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!supported) return;
        let active = true;
        void getPetNotificationStatus().then(next => {
            if (active) { setStatus(next); setPackageNames(next.allowedPackages.join('\n')); }
        }).catch(() => { if (active) setError('通知权限状态读取失败'); });
        return () => { active = false; };
    }, [supported]);
    const run = async (operation: () => Promise<PetNotificationStatus>) => {
        setBusy(true); setError('');
        try { const result = await operation(); setStatus(result); if (!result.enabled) setSnapshot(null); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '通知设置失败'); }
        finally { setBusy(false); }
    };
    if (!supported) return null;
    return <section className="pet-card pet-local" aria-label="外部应用通知文字">
        <h3>外部应用通知文字</h3>
        <p className="pet-hint">仅临时读取你允许的应用发出的通知标题和文字。填写安卓应用包名，每行一个；关闭即清除已读取内容。内容只交给出勤角色生成短评并写入手记，不进入长期记忆，也不会打开、回复或操作通知来源。重复内容会合并，短评有间隔和次数上限。</p>
        <label className="pet-setting"><span>允许的应用包名</span><textarea value={packageNames} disabled={busy || !!status?.enabled} rows={3} placeholder="例如 com.tencent.mm" onChange={event => setPackageNames(event.target.value)}/></label>
        <div className="a02-controls">
            {!status?.permissionGranted && <button type="button" disabled={busy} onClick={() => void run(requestPetNotificationPermission)}>授予通知读取权限</button>}
            <button type="button" disabled={busy || !status} onClick={() => void run(() => setPetNotificationObservation(!status?.enabled, status?.enabled ? [] : packageNames.split(/\s+/).filter(Boolean)))}>{status?.enabled ? '关闭并清除' : '开启通知读取'}</button>
            {status?.enabled && <button type="button" disabled={busy} onClick={() => void getPetNotificationSnapshot().then(setSnapshot).catch(() => setError('读取通知失败'))}>查看最近通知</button>}
        </div>
        {status?.enabled && <p className="pet-hint">已开启 · {status.allowedPackages.length} 个应用{status.connected ? '' : ' · 等待系统连接'}</p>}
        {snapshot?.entries.map((entry, index) => <p className="pet-hint" key={`${entry.timestamp}-${index}`}>{entry.packageName}：{entry.title} {entry.text}</p>)}
        {error && <p className="pet-hint" role="alert">{error}</p>}
    </section>;
}
