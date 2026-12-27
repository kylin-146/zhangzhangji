import React, { useEffect, useState } from 'react';
import {
    emptyCardPoolModelSettings,
    readCardPoolModelSettings,
    saveCardPoolModelSettings,
    testCardPoolModelConnection,
    type CardPoolModelSettings,
    type GenerationConfig,
} from '../../utils/characterCardPool';

type ModelKind = 'image' | 'video';
type ModelField = keyof GenerationConfig;

const kindLabels: Record<ModelKind, string> = { image: '卡面模型', video: '视频模型' };
const fieldLabels: Record<ModelField, string> = { endpoint: '模型地址', model: '模型 ID', apiKey: '模型密钥' };
const fieldPlaceholders: Record<ModelField, string> = {
    endpoint: 'API 根地址，例如 https://.../v1',
    model: '模型 ID',
    apiKey: 'API 密钥',
};

/**
 * 角色卡池的卡面/视频模型配置。放在系统设置中，卡池主界面只保留抽卡和生成功能。
 * 地址、密钥、模型 ID 写入原来的卡池资产，抽卡、卡面生图、视频和其他卡池配图入口继续共用。
 */
const CardPoolModelSettingsSection: React.FC = () => {
    const [draft, setDraft] = useState<CardPoolModelSettings>(emptyCardPoolModelSettings);
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState<ModelKind | 'save' | null>(null);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        readCardPoolModelSettings()
            .then(saved => {
                if (!active) return;
                setDraft(saved);
                setReady(true);
            })
            .catch(() => {
                if (!active) return;
                setReady(true);
                setError('卡池模型设置读取失败，请重新打开设置。');
            });
        return () => { active = false; };
    }, []);

    const updateField = (kind: ModelKind, field: ModelField, value: string) => {
        setDraft(previous => ({ ...previous, [kind]: { ...previous[kind], [field]: value } }));
        setMessage('');
        setError('');
    };

    const save = async () => {
        if (busy) return;
        setBusy('save');
        setMessage('');
        setError('');
        try {
            await saveCardPoolModelSettings(draft);
            setMessage('模型设置已保存，下次打开会自动读取。');
        } catch {
            setError('保存模型设置失败，请重试。');
        } finally {
            setBusy(null);
        }
    };

    const testConnection = async (kind: ModelKind) => {
        if (busy) return;
        setBusy(kind);
        setMessage('');
        setError('');
        try {
            const { modelIds } = await testCardPoolModelConnection(draft[kind]);
            const label = kindLabels[kind];
            if (modelIds.length && !modelIds.includes(draft[kind].model.trim())) {
                setMessage(`${label}地址和密钥可用，但没有在模型列表里看到 ${draft[kind].model.trim()}。`);
            } else {
                setMessage(`${label}连接成功${modelIds.length ? `，服务器返回 ${modelIds.length} 个可用模型。` : '。'}`);
            }
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '连接测试失败，请检查模型设置。');
        } finally {
            setBusy(null);
        }
    };

    const renderFields = (kind: ModelKind) => (
        <section key={kind} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3" aria-label={`${kindLabels[kind]}配置`}>
            <h3 className="text-xs font-semibold text-slate-600">{kindLabels[kind]}</h3>
            {(['endpoint', 'model', 'apiKey'] as const).map(field => (
                <label key={field} className="block">
                    <span className="text-[10px] text-slate-400">{fieldLabels[field]}</span>
                    <input
                        aria-label={`${kind === 'image' ? '卡面' : '视频'}${fieldLabels[field]}`}
                        placeholder={fieldPlaceholders[field]}
                        type={field === 'apiKey' ? 'password' : 'text'}
                        autoComplete={field === 'apiKey' ? 'new-password' : 'off'}
                        value={draft[kind][field]}
                        onChange={event => updateField(kind, field, event.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none placeholder:text-slate-300 focus:border-primary/60"
                    />
                </label>
            ))}
            <button
                type="button"
                aria-label={`测试${kindLabels[kind]}连接`}
                disabled={!ready || !!busy}
                onClick={() => { void testConnection(kind); }}
                className="w-full rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"
            >
                {busy === kind ? '正在测试连接…' : '测试连接'}
            </button>
        </section>
    );

    return (
        <div className="space-y-4" data-card-pool-model-settings>
            <p className="text-[11px] leading-relaxed text-slate-400">
                卡面生图、角色立绘和卡面视频模型。聊天/群聊的 AI 发图、朋友圈 AI 配图也共用这里的图片模型。
                保存后下次打开自动读取。测试连接只读取模型列表，不会生成图片或视频。
            </p>
            <p className="text-[11px] leading-relaxed text-slate-400">
                聊天、群聊与朋友圈的 AI 生图使用这里的图片模型。角色主动发图/自动配图在「角色 → 生图与外貌」里的「允许自动生图」控制，升级后默认开启，仍可手动关闭。
            </p>
            {!ready ? <p role="status" className="text-xs text-slate-400">正在读取模型设置…</p> : (
                <>
                    {(['image', 'video'] as const).map(renderFields)}
                    {message && <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">{message}</p>}
                    {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-600">{error}</p>}
                    <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => { void save(); }}
                        className="w-full rounded-xl bg-primary px-4 py-3 text-xs font-semibold text-white disabled:opacity-50"
                    >
                        {busy === 'save' ? '正在保存…' : '保存模型设置'}
                    </button>
                </>
            )}
        </div>
    );
};

export default CardPoolModelSettingsSection;
