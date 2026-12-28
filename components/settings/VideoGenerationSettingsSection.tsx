import React, { useEffect, useState } from 'react';
import { ApiInput, ApiSecretInput, ApiTextarea } from './ApiInput';
import Switch from '../os/Switch';
import {
    VIDEO_GENERATION_PROVIDERS,
    defaultVideoGenerationSettings,
    loadVideoGenerationSettings,
    saveVideoGenerationSettings,
    type VideoGenerationInterfacePreset,
    type VideoGenerationPromptPreset,
    type VideoGenerationProviderId,
    type VideoGenerationSettings,
} from '../../utils/videoGenerationSettings';

const newPresetId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const sameName = (a: string, b: string): boolean => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** 设置 → 视频生成：接口预设、站点选择、密钥与提示词预设。 */
export default function VideoGenerationSettingsSection() {
    const [draft, setDraft] = useState<VideoGenerationSettings>(defaultVideoGenerationSettings);
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [interfaceName, setInterfaceName] = useState('');
    const [promptName, setPromptName] = useState('');
    const [showHelp, setShowHelp] = useState(true);

    useEffect(() => {
        let alive = true;
        loadVideoGenerationSettings().then(value => { if (alive) { setDraft(value); setReady(true); } })
            .catch(() => { if (alive) { setReady(true); setMessage('视频生成设置读取失败，请重新打开设置。'); } });
        return () => { alive = false; };
    }, []);

    const patch = (value: Partial<VideoGenerationSettings>) => {
        setDraft(previous => ({ ...previous, ...value }));
        setMessage('');
    };
    const patchApi = (value: Partial<Pick<VideoGenerationSettings, 'provider' | 'baseUrl' | 'apiKey' | 'model'>>) => patch(value);
    const chooseProvider = (provider: VideoGenerationProviderId | 'off') => {
        if (provider === 'off') { patch({ enabled: false }); return; }
        patch({ enabled: true, provider });
    };
    const selectInterfacePreset = (id: string) => {
        if (!id) { patch({ selectedInterfacePresetId: undefined }); return; }
        const selected = draft.interfacePresets.find(preset => preset.id === id);
        if (!selected) return;
        patch({
            selectedInterfacePresetId: id, provider: selected.provider, baseUrl: selected.baseUrl,
            apiKey: selected.apiKey, model: selected.model, enabled: true,
        });
    };
    const saveInterfacePreset = () => {
        const name = interfaceName.trim();
        if (!name) { setMessage('先给接口预设起个名字，再点「存为预设」。'); return; }
        const existing = draft.interfacePresets.find(preset => sameName(preset.name, name));
        const preset: VideoGenerationInterfacePreset = {
            id: existing?.id || newPresetId('interface'),
            name,
            provider: draft.provider, baseUrl: draft.baseUrl.trim(), apiKey: draft.apiKey.trim(), model: draft.model.trim(),
        };
        setDraft(previous => ({
            ...previous,
            interfacePresets: existing
                ? previous.interfacePresets.map(item => item.id === existing.id ? preset : item)
                : [...previous.interfacePresets, preset],
            selectedInterfacePresetId: preset.id,
        }));
        setInterfaceName('');
        setMessage(`接口预设「${name}」已填入，点「保存」后生效。`);
    };
    const selectPromptPreset = (id: string) => {
        if (!id) { patch({ selectedPromptPresetId: undefined }); return; }
        const selected = draft.promptPresets.find(preset => preset.id === id);
        if (selected) patch({ selectedPromptPresetId: id, positivePrompt: selected.positivePrompt, negativePrompt: selected.negativePrompt });
    };
    const savePromptPreset = () => {
        const name = promptName.trim();
        if (!name) { setMessage('先给提示词预设起个名字，再点「存为预设」。'); return; }
        const existing = draft.promptPresets.find(preset => sameName(preset.name, name));
        const preset: VideoGenerationPromptPreset = {
            id: existing?.id || newPresetId('prompt'), name,
            positivePrompt: draft.positivePrompt, negativePrompt: draft.negativePrompt,
        };
        setDraft(previous => ({
            ...previous,
            promptPresets: existing
                ? previous.promptPresets.map(item => item.id === existing.id ? preset : item)
                : [...previous.promptPresets, preset],
            selectedPromptPresetId: preset.id,
        }));
        setPromptName('');
        setMessage(`提示词预设「${name}」已填入，点「保存」后生效。`);
    };
    const save = async () => {
        if (busy) return;
        setBusy(true);
        setMessage('');
        try {
            await saveVideoGenerationSettings(draft);
            setDraft(previous => ({ ...previous, updatedAt: Date.now() }));
            setMessage('视频生成设置已保存。');
        } catch { setMessage('保存失败，请稍后重试。'); }
        finally { setBusy(false); }
    };

    const fieldClass = 'mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-700 outline-none placeholder:text-slate-300 focus:border-primary/60';
    const captionClass = 'text-[11px] font-medium text-slate-500';
    const rowClass = 'rounded-2xl border border-slate-200 bg-slate-50/80 p-3';

    return <div className="space-y-3" data-video-generation-settings>
        <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
                <div className="text-[15px] font-semibold text-slate-800">视频生成</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">开关放在这里。保存后，接口与提示词会保存在本机。</p>
            </div>
            <button type="button" disabled={!ready || busy} onClick={() => void save()} className="min-h-10 shrink-0 rounded-xl bg-[#007aff] px-4 text-sm font-semibold text-white disabled:opacity-40">{busy ? '保存中…' : '保存'}</button>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="min-w-0">
                <div className="text-[14px] font-semibold text-slate-800">启用视频生成</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">打开后才会使用已保存的视频接口。每段生成由对应服务计费，通常需要几分钟。</p>
            </div>
            <Switch size="sm" aria-label="启用视频生成" checked={draft.enabled} onChange={value => patch({ enabled: value })} />
        </div>

        {!ready ? <p className="py-8 text-center text-xs text-slate-400">正在读取视频生成设置…</p> : <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="视频生成接口">
                <button type="button" aria-pressed={!draft.enabled} onClick={() => chooseProvider('off')}
                    className={`min-h-9 rounded-full border px-3 text-xs ${!draft.enabled ? 'border-slate-300 bg-slate-200 font-semibold text-slate-800' : 'border-slate-200 bg-white text-slate-500'}`}>关闭</button>
                {VIDEO_GENERATION_PROVIDERS.map(provider => <button type="button" key={provider.id} aria-pressed={draft.enabled && draft.provider === provider.id}
                    onClick={() => chooseProvider(provider.id)}
                    className={`min-h-9 rounded-full border px-3 text-xs ${draft.enabled && draft.provider === provider.id ? 'border-[#007aff] bg-[#eaf4ff] font-semibold text-[#007aff]' : 'border-slate-200 bg-white text-slate-500'}`}>{provider.label}</button>)}
            </div>

            <div className={rowClass}>
                <label className="block">
                    <span className={captionClass}>接口预设</span>
                    <select aria-label="接口预设" value={draft.selectedInterfacePresetId || ''} onChange={event => selectInterfacePreset(event.target.value)} className={fieldClass}>
                        <option value="">未选择（手动输入）</option>
                        {draft.interfacePresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                    </select>
                </label>
                <div className="mt-2 flex gap-2">
                    <input aria-label="接口预设名称" placeholder="例如：某第三方站" value={interfaceName} onChange={event => setInterfaceName(event.target.value)} className={fieldClass + ' mt-0 min-w-0 flex-1'} />
                    <button type="button" onClick={saveInterfacePreset} className="min-h-10 shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">存为预设</button>
                </div>
                {draft.selectedInterfacePresetId && <button type="button" onClick={() => patch({ selectedInterfacePresetId: undefined })}
                    className="mt-1 text-[11px] text-slate-400">改为手动填写</button>}
            </div>

            <div className={rowClass}>
                <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-xs text-slate-600">
                    <span className="font-medium text-slate-700">站点收藏</span>
                    <span className="ml-auto text-slate-400">手动输入 ›</span>
                </div>
                <div className="mt-3">
                    <div className={captionClass}>API 密钥</div>
                    <ApiSecretInput aria-label="视频生成 API 密钥" placeholder="填写密钥" value={draft.apiKey} onApply={value => patchApi({ apiKey: value })}
                        className="mt-1 flex h-10 w-full items-center rounded-xl border border-slate-200 bg-white px-3 text-left font-mono text-[13px] text-slate-700" />
                </div>
                <label className="mt-3 block">
                    <span className={captionClass}>接口地址</span>
                    <ApiInput aria-label="视频生成接口地址" placeholder="https://api.example.com/v1" value={draft.baseUrl} onChange={event => patchApi({ baseUrl: event.target.value })} className={fieldClass} />
                </label>
                <label className="mt-3 block">
                    <span className={captionClass}>模型</span>
                    <ApiInput aria-label="视频生成模型" placeholder="模型 ID" value={draft.model} onChange={event => patchApi({ model: event.target.value })} className={fieldClass} />
                </label>
                {showHelp && <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                    定妆照在角色资料里设置。部分接口只能把参考图当第一帧用；SeeGen、reAPI 可能只接受可公网访问的图片地址，需要先配置图床。提示词会随每次生成一起发送，具体支持的能力以所选接口为准。
                </p>}
            </div>

            <div className={rowClass}>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-slate-700">提示词</span>
                    <button type="button" onClick={() => setShowHelp(value => !value)} className="min-h-8 rounded-full border border-[#007aff]/25 bg-[#eaf4ff] px-3 text-[11px] text-[#007aff]">{showHelp ? '收起说明' : '展开说明'}</button>
                </div>
                <label className="mt-2 block">
                    <span className={captionClass}>提示词预设</span>
                    <select aria-label="提示词预设" value={draft.selectedPromptPresetId || ''} onChange={event => selectPromptPreset(event.target.value)} className={fieldClass}>
                        <option value="">未选择（手动输入）</option>
                        {draft.promptPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                    </select>
                </label>
                <div className="mt-2 flex gap-2">
                    <input aria-label="提示词预设名称" placeholder="例如：电影感" value={promptName} onChange={event => setPromptName(event.target.value)} className={fieldClass + ' mt-0 min-w-0 flex-1'} />
                    <button type="button" onClick={savePromptPreset} className="min-h-10 shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">存为预设</button>
                </div>
                <label className="mt-3 block">
                    <span className={captionClass}>正向提示词</span>
                    <ApiTextarea aria-label="正向提示词" rows={4} value={draft.positivePrompt} onChange={event => patch({ positivePrompt: event.target.value, selectedPromptPresetId: undefined })} className={fieldClass + ' h-auto min-h-24 py-2 leading-relaxed'} />
                </label>
                <label className="mt-3 block">
                    <span className={captionClass}>负向提示词</span>
                    <ApiTextarea aria-label="负向提示词" rows={4} value={draft.negativePrompt} onChange={event => patch({ negativePrompt: event.target.value, selectedPromptPresetId: undefined })} className={fieldClass + ' h-auto min-h-24 py-2 leading-relaxed'} />
                </label>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-400">正向提示词会加在每次生成的描述后面，用来固定风格；负向提示词写不想出现的东西。</p>
            </div>
        </>}
        {message && <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">{message}</p>}
    </div>;
}
