import React, { useEffect, useState } from 'react';
import { readAiImageAvailability } from '../../utils/aiImage';
import { readRoleAppearance } from '../../utils/roleAppearance';

/** 群聊设置里的 AI 生图状态：显示模型是否就绪、多少成员允许主动发图。 */
export default function GroupAiImageStatus({ roleIds }: { roleIds: string[] }) {
    const [state, setState] = useState<{ loading: boolean; configured?: boolean; proactive?: number }>({ loading: true });

    useEffect(() => {
        let cancelled = false;
        Promise.all([
            readAiImageAvailability(),
            Promise.all(roleIds.map(async id => {
                try { return (await readRoleAppearance(id)).autoGenerate === true; } catch { return false; }
            })),
        ]).then(([availability, proactive]) => {
            if (cancelled) return;
            setState({ loading: false, configured: availability.configured, proactive: proactive.filter(Boolean).length });
        }).catch(() => { if (!cancelled) setState({ loading: false, configured: false }); });
        return () => { cancelled = true; };
    }, [roleIds.join('|')]);

    if (state.loading) return <p className="text-[11px] text-slate-400">正在检查生图配置…</p>;
    if (!state.configured) {
        return <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-700">
            未配置生图模型，群成员不会输出或发送图片。请到 设置 → 角色卡池模型 配置图片模型。
        </div>;
    }
    return <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600">
        <p className="font-bold text-slate-700">生图模型已就绪</p>
        <p className="mt-1">{state.proactive ? `${state.proactive} / ${roleIds.length} 位群成员允许主动发图；被要求发图时也可发送。` : '当前没有群成员开启主动发图，只有被要求时才会发图。'}</p>
        <p className="mt-1 text-slate-400">主动发图由每个角色的外观设置控制。</p>
    </div>;
}
