import React, { useEffect, useState } from 'react';
import { readAiImageAvailability } from '../../utils/aiImage';
import { readRoleAppearance } from '../../utils/roleAppearance';

/** 聊天设置里的 AI 生图状态，避免“测试没图”时没有任何可见原因。 */
export default function ChatAiImageStatus({ roleId }: { roleId: string }) {
    const [state, setState] = useState<{ loading: boolean; configured?: boolean; autoGenerate?: boolean; dailyLimit?: number }>({ loading: true });

    useEffect(() => {
        let cancelled = false;
        Promise.all([readAiImageAvailability(), readRoleAppearance(roleId)])
            .then(([availability, appearance]) => {
                if (cancelled) return;
                setState({ loading: false, configured: availability.configured, autoGenerate: appearance.autoGenerate === true, dailyLimit: appearance.dailyLimit });
            })
            .catch(() => { if (!cancelled) setState({ loading: false, configured: false }); });
        return () => { cancelled = true; };
    }, [roleId]);

    if (state.loading) return <p className="text-[11px] text-slate-400">正在检查生图配置…</p>;
    if (!state.configured) {
        return <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-700">
            未配置生图模型，角色不会输出或发送图片。请到 设置 → 角色卡池模型 配置图片模型。
        </div>;
    }
    return <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600">
        <p className="font-bold text-slate-700">生图模型已就绪</p>
        <p className="mt-1">{state.autoGenerate ? '已允许角色主动发图；被要求发图时也会发送。' : '当前只会在用户明确要求时发图，角色不会主动发图。'}</p>
        <p className="mt-1 text-slate-400">主动发图由角色外观设置控制{state.dailyLimit ? `，每日最多 ${state.dailyLimit} 张` : '，每日上限不限制'}。</p>
    </div>;
}
