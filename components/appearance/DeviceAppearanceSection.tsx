import React, { useState } from 'react';
import Switch from '../os/Switch';
import { readDeviceAppearance, saveDeviceAppearance, type DeviceAppearanceSettings } from '../../utils/deviceAppearance';

const OFFSETS: Array<{ key: keyof Pick<DeviceAppearanceSettings, 'chromeTopOffset' | 'bottomBarOffset' | 'keyboardOffset' | 'offlineOffset'>; label: string; hint: string }> = [
    { key: 'chromeTopOffset', label: '顶栏高度微调', hint: '所有 App 顶栏整体上下移动，不改刘海安全区。' },
    { key: 'bottomBarOffset', label: '底栏高度微调', hint: '桌面底栏、底部导航和输入栏一起调整。' },
    { key: 'keyboardOffset', label: '键盘高度微调（全局）', hint: '输入框聚焦、键盘出现时额外让位。' },
    { key: 'offlineOffset', label: '线下额外微调', hint: '只作用于见面等线下场景。' },
];

export default function DeviceAppearanceSection() {
    const [settings, setSettings] = useState(readDeviceAppearance);
    const update = (patch: Partial<DeviceAppearanceSettings>) => setSettings(saveDeviceAppearance(patch));
    return <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
        <h2 className="mb-1 text-sm font-bold uppercase tracking-widest text-slate-400">整机外观</h2>
        <p className="mb-4 text-[10px] leading-relaxed text-slate-400">这些设置只在本机生效，不随外观预设或书籍导出。</p>
        <div className="space-y-5">
            {OFFSETS.map(item => <div key={item.key}>
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0"><div className="text-sm font-medium text-slate-700">{item.label}</div><div className="mt-0.5 text-[10px] text-slate-400">{item.hint}</div></div>
                    <div className="flex shrink-0 items-center gap-1">
                        <button type="button" aria-label={`${item.label}减小`} onClick={() => update({ [item.key]: settings[item.key] - 1 } as Partial<DeviceAppearanceSettings>)} className="grid h-11 w-9 place-items-center rounded-xl bg-slate-50 text-lg text-slate-500">−</button>
                        <span className="w-12 text-center font-mono text-xs text-slate-700">{settings[item.key]}px</span>
                        <button type="button" aria-label={`${item.label}增大`} onClick={() => update({ [item.key]: settings[item.key] + 1 } as Partial<DeviceAppearanceSettings>)} className="grid h-11 w-9 place-items-center rounded-xl bg-slate-50 text-lg text-slate-500">+</button>
                        <button type="button" onClick={() => update({ [item.key]: 0 } as Partial<DeviceAppearanceSettings>)} className="min-h-11 rounded-xl px-2 text-[10px] text-slate-400">重置</button>
                    </div>
                </div>
                <input aria-label={item.label} type="range" min={-40} max={40} step={1} value={settings[item.key]} onChange={event => update({ [item.key]: Number(event.target.value) } as Partial<DeviceAppearanceSettings>)} className="mt-2 h-1.5 w-full accent-primary" />
            </div>)}
            <div className="flex min-h-12 items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <div><div className="text-sm font-medium text-slate-700">显示状态栏</div><div className="text-[10px] text-slate-400">关闭后隐藏顶部时间与电量条。</div></div>
                <Switch aria-label="显示状态栏" checked={settings.showStatusBar} onChange={next => update({ showStatusBar: next })} />
            </div>
            <div className="flex min-h-12 items-center justify-between gap-3">
                <div><div className="text-sm font-medium text-slate-700">自定义状态栏</div><div className="text-[10px] text-slate-400">在状态栏中间显示自定义文字。</div></div>
                <Switch aria-label="自定义状态栏" checked={settings.customStatusBar} onChange={next => update({ customStatusBar: next })} />
            </div>
            {settings.customStatusBar && <input aria-label="状态栏自定义文字" value={settings.statusBarText} maxLength={18} onChange={event => update({ statusBarText: event.target.value })} className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-primary" placeholder="状态栏文字" />}
            <div className="border-t border-slate-100 pt-3">
                <div className="mb-2 flex items-center justify-between gap-3"><div><div className="text-sm font-medium text-slate-700">暗黑模式</div><div className="text-[10px] text-slate-400">按关闭、跟随系统或固定时段切换。</div></div><Switch aria-label="暗黑模式" checked={settings.darkModeMode === 'manual' ? settings.darkMode : settings.darkModeMode === 'system' ? true : false} onChange={next => update({ darkModeMode: 'manual', darkMode: next })} /></div>
                <div className="grid grid-cols-3 gap-2">
                    {([['manual', '关闭/手动'], ['system', '跟随系统'], ['schedule', '按时间']] as const).map(([value, label]) => <button type="button" key={value} onClick={() => update({ darkModeMode: value })} className={`min-h-11 rounded-xl text-xs font-medium ${settings.darkModeMode === value ? 'bg-primary text-white' : 'bg-slate-50 text-slate-600'}`}>{label}</button>)}
                </div>
                {settings.darkModeMode === 'schedule' && <div className="mt-2 flex items-center gap-2 text-xs text-slate-600"><input aria-label="暗色开始时间" type="time" value={settings.darkStart} onChange={event => update({ darkStart: event.target.value })} className="min-h-11 rounded-xl border border-slate-200 px-2" /><span>到</span><input aria-label="暗色结束时间" type="time" value={settings.darkEnd} onChange={event => update({ darkEnd: event.target.value })} className="min-h-11 rounded-xl border border-slate-200 px-2" /></div>}
            </div>
            <div className="flex min-h-12 items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <div><div className="text-sm font-medium text-slate-700">振动反馈</div><div className="text-[10px] text-slate-400">点击按钮和开关时轻微振动。</div></div>
                <Switch aria-label="振动反馈" checked={settings.hapticFeedback} onChange={next => update({ hapticFeedback: next })} />
            </div>
        </div>
    </section>;
}
