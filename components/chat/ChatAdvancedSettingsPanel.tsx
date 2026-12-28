import React, { useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import type { CharacterProfile } from '../../types';
import { readRoleAppearance, saveRoleAppearance, type RoleAppearance } from '../../utils/roleAppearance';
import { resolveDialogueApi } from '../../utils/characterApi';
import {
    DEFAULT_CHAT_ADVANCED_TEMPERATURE,
    draftChatAdvancedSettings,
    resolveChatAdvancedSettings,
} from '../../utils/chatAdvancedSettings';
import Switch from '../os/Switch';

const STREAM_OPTIONS = [
    { value: 'inherit', label: '跟随全局设置' },
    { value: 'on', label: '开启流式' },
    { value: 'off', label: '关闭流式' },
] as const;
const ACTING_OPTIONS = [
    { value: 'off', label: '关' },
    { value: 'light', label: '轻量' },
    { value: 'director', label: '导演' },
] as const;

/** 聊天设置 → 进阶控制：专属温度、角色生图、朋友圈生图、生图预设、流式与演艺模式。 */
export default function ChatAdvancedSettingsPanel({ character }: { character: CharacterProfile }) {
    const { apiConfig, updateCharacter } = useOS();
    const [appearance, setAppearance] = useState<RoleAppearance | null>(null);
    const [notice, setNotice] = useState('');
    const advanced = resolveChatAdvancedSettings(character.chatAdvanced);

    useEffect(() => {
        let alive = true;
        setAppearance(null);
        setNotice('');
        readRoleAppearance(character.id).then(value => { if (alive) setAppearance(value); })
            .catch(() => { if (alive) setNotice('角色生图设置读取失败，请稍后重试'); });
        return () => { alive = false; };
    }, [character.id]);

    const effectiveApi = resolveDialogueApi(apiConfig, character);
    const fallbackTemperature = effectiveApi.temperature ?? DEFAULT_CHAT_ADVANCED_TEMPERATURE;
    const draft = draftChatAdvancedSettings(character, fallbackTemperature);
    const patchAdvanced = (patch: Partial<CharacterProfile['chatAdvanced']>) => {
        updateCharacter(character.id, previous => ({ chatAdvanced: { ...resolveChatAdvancedSettings(previous.chatAdvanced), ...patch } }));
    };
    const patchAppearance = async (patch: Partial<RoleAppearance>) => {
        if (!appearance) return;
        const next = { ...appearance, ...patch };
        setAppearance(next);
        setNotice('');
        try { await saveRoleAppearance(character.id, next); }
        catch { setNotice('角色生图设置保存失败，请重试'); }
    };

    const rowClass = 'border-t border-slate-100 py-3 first:border-t-0 first:pt-0';
    const labelClass = 'text-[13px] font-bold text-slate-700';
    const hintClass = 'mt-1 text-[11px] leading-relaxed text-slate-400';

    return <div className="space-y-1 rounded-2xl border border-slate-200 bg-slate-50 p-3.5" aria-label="进阶控制">
        {notice && <p role="status" className="rounded-xl bg-white px-3 py-2 text-[11px] text-slate-500">{notice}</p>}

        <div className={rowClass}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className={labelClass}>专属温度</div>
                    <p className={hintClass}>为此角色独立设定 temperature，关闭则沿用全局温度{effectiveApi.temperature != null ? `（当前 ${Number(fallbackTemperature).toFixed(2)}）` : ''}。</p>
                </div>
                <Switch size="sm" aria-label="专属温度" checked={advanced.temperatureEnabled} onChange={next => patchAdvanced({ temperatureEnabled: next, temperature: next ? draft.temperature : advanced.temperature })} />
            </div>
            {advanced.temperatureEnabled && <label className="mt-2 block rounded-xl bg-white px-3 py-2 text-xs text-slate-600">
                <div className="flex items-center justify-between"><span>temperature</span><span className="font-bold text-slate-800">{draft.temperature.toFixed(2)}</span></div>
                <input type="range" aria-label="专属温度值" min={0} max={2} step={0.05} value={draft.temperature}
                    onChange={event => patchAdvanced({ temperature: Number(event.target.value), temperatureEnabled: true })} className="mt-2 w-full accent-primary" />
                <div className="flex justify-between text-[10px] text-slate-400"><span>0 更稳定</span><span>2 更发散</span></div>
            </label>}
        </div>

        {appearance ? <>
            <div className={rowClass}>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className={labelClass}>启用角色生图</div>
                        <p className={hintClass}>开启后角色才能在聊天里主动/按需使用生图；关闭则不再主动发图，被明确要求时仍可发图。</p>
                    </div>
                    <Switch size="sm" aria-label="启用角色生图" checked={appearance.autoGenerate} onChange={next => void patchAppearance({ autoGenerate: next, autoGenerateExplicit: true })} />
                </div>
            </div>
            <div className={rowClass}>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className={labelClass}>朋友圈也生图</div>
                        <p className={hintClass}>角色发朋友圈时也生成真实配图；关闭后朋友圈配图改用文字图卡片，聊天里生图不受影响。</p>
                    </div>
                    <Switch size="sm" aria-label="朋友圈也生图" checked={appearance.momentsAutoGenerate !== false} onChange={next => void patchAppearance({ momentsAutoGenerate: next })} />
                </div>
            </div>
            <div className={rowClass}>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className={labelClass}>启用角色专属生图预设</div>
                        <p className={hintClass}>关闭时跟随全局生图设定；开启后可为此角色覆写画风、正负向提示和强度。可在神经链接 → 这位角色 → 生图与外貌 里编辑细节；密钥永远走全局。</p>
                    </div>
                    <Switch size="sm" aria-label="启用角色专属生图预设" checked={appearance.style.mode === 'custom'} onChange={next => void patchAppearance({ style: { ...appearance.style, mode: next ? 'custom' : 'inherit' } })} />
                </div>
            </div>
        </> : <p className="py-3 text-xs text-slate-400">正在读取角色生图设置…</p>}

        <div className={rowClass}>
            <label htmlFor="chat-advanced-stream" className={labelClass}>流式模式</label>
            <select id="chat-advanced-stream" aria-label="流式模式" value={advanced.streamMode}
                onChange={event => patchAdvanced({ streamMode: event.target.value as 'inherit' | 'on' | 'off' })}
                className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-700">
                {STREAM_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <p className={hintClass}>只影响和这个角色的线上聊天，不影响线下；不开专属 API 也能单独设置。</p>
        </div>

        <div className={rowClass}>
            <div className={labelClass}>演艺模式</div>
            <p className={hintClass}>AI 回复前先判断当下是什么场景，按角色人设和当前关系自然反应，并记住情绪延续到之后的对话。</p>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1" role="group" aria-label="演艺模式">
                {ACTING_OPTIONS.map(option => <button type="button" key={option.value} aria-pressed={advanced.actingMode === option.value}
                    onClick={() => patchAdvanced({ actingMode: option.value })}
                    className={`min-h-9 rounded-lg px-2 text-xs font-medium ${advanced.actingMode === option.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{option.label}</button>)}
            </div>
            <p className={hintClass}>不额外调用 API，回复速度不变。</p>
        </div>
    </div>;
}
