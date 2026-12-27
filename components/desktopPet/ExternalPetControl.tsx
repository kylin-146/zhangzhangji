import React, {useCallback, useEffect, useState} from 'react';
import {
    externalPetAvailable, getExternalPetStatus, requestExternalPetPermission,
    startExternalPet, stopExternalPet, type ExternalPetStatus,
} from '../../utils/desktopPet/externalPet';

/** External Android overlay has a separate lifecycle from the in-app pet. */
export function ExternalPetControl() {
    const [status, setStatus] = useState<ExternalPetStatus | null>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const supported = externalPetAvailable();
    const refresh = useCallback(async () => {
        if (!supported) return;
        try { setStatus(await getExternalPetStatus()); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '悬浮状态读取失败'); }
    }, [supported]);
    useEffect(() => {
        void refresh();
        const onResume = () => void refresh();
        window.addEventListener('focus', onResume);
        document.addEventListener('visibilitychange', onResume);
        return () => {
            window.removeEventListener('focus', onResume);
            document.removeEventListener('visibilitychange', onResume);
        };
    }, [refresh]);
    const toggle = async () => {
        if (pending) return;
        setPending(true); setError('');
        try {
            if (status?.running) setStatus(await stopExternalPet());
            else {
                const permission = status?.permissionGranted ? status : await requestExternalPetPermission();
                if (!permission.permissionGranted) { setStatus(permission); setError('请在安卓设置中允许蟑蟑机显示在其他应用上层。'); return; }
                await startExternalPet();
                // Android starts a foreground service asynchronously; check the actual window after dispatch.
                await new Promise(resolve => window.setTimeout(resolve, 400));
                const current = await getExternalPetStatus();
                setStatus(current);
                if (!current.running) setError('悬浮窗未启动，请检查系统授权后重试。');
            }
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '无法切换外置桌宠');
            await refresh();
        } finally { setPending(false); }
    };
    return <section className="pet-card pet-local" aria-label="安卓外置桌宠">
        <h3>安卓外置桌宠</h3>
        <p className="pet-hint">在手机桌面和其他应用上方显示可拖动的悬浮伙伴；长按收起或展开，点按返回蟑蟑机，双击发起看屏授权或截一帧。悬浮形象跟随当前出勤角色的头像或立绘，切换角色或更换形象后自动刷新；形象暂时不可用时显示基础图形。通知与看屏由下方独立权限和开关控制。</p>
        {supported ? <button type="button" className="pet-inline-search" disabled={pending || !status} onClick={() => void toggle()}>
            {pending ? '处理中…' : status?.running ? '关闭外置桌宠' : '授权并开启外置桌宠'}
        </button> : <p className="pet-hint">请在安卓安装包中使用此功能。</p>}
        {status?.running && <p className="pet-hint" role="status">当前显示：{status.hasImage ? '出勤角色形象' : '基础图形'}</p>}
        {error && <p role="alert" className="pet-hint">{error}</p>}
    </section>;
}
