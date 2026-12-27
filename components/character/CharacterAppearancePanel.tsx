import React, { useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import Switch from '../os/Switch';
import Modal from '../os/Modal';
import TokenImg from '../os/TokenImg';
import { readCardPoolModelSettings, type GenerationConfig } from '../../utils/characterCardPool';
import {
    BASE_IMAGE_STYLE, VISUAL_ANCHOR_FIELDS, ROLE_PORTRAIT_PRESETS, buildRolePortraitPrompt, defaultRoleAppearance, generateRolePortraitKind,
    readRoleAppearance, readRoleGallery, saveRoleAppearance, saveRoleGallery, type RoleAppearance, type RoleImageEntry, type VisualAnchorKey,
} from '../../utils/roleAppearance';
import { makeTransparentPortrait, cropPortraitToAvatar } from '../../utils/portraitImage';
import type { CharacterPortraitKind, CharacterVisualSlot, CharacterProfile } from '../../types';

const EMPTY_GENERATION_CONFIG: GenerationConfig = { endpoint: '', apiKey: '', model: '' };

const APP_TARGETS: Array<{ slot: CharacterVisualSlot; label: string }> = [
    { slot: 'phone', label: '电话 / 桌面' },
    { slot: 'meet', label: '见面' },
    { slot: 'avatar', label: '角色头像' },
    { slot: 'moments', label: '朋友圈' },
    { slot: 'room', label: '小小窝' },
];

const CharacterAppearancePanel: React.FC<{ characterId?: string; characterName: string; characterDescription?: string }> = ({ characterId, characterName, characterDescription }) => {
    const { addToast, characters, updateCharacter } = useOS();
    const [appearance, setAppearance] = useState<RoleAppearance>(defaultRoleAppearance);
    const [gallery, setGallery] = useState<RoleImageEntry[]>([]);
    const [imageModel, setImageModel] = useState<GenerationConfig>(EMPTY_GENERATION_CONFIG);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<'save' | 'generate' | 'crop' | null>(null);
    const [message, setMessage] = useState('');
    const [portraitKind, setPortraitKind] = useState<CharacterPortraitKind>('bust');
    const [cropEntry, setCropEntry] = useState<RoleImageEntry | null>(null);
    const [cropZoom, setCropZoom] = useState(1);
    const character = characters.find(item => item.id === characterId);

    useEffect(() => {
        let active = true;
        setLoading(true); setMessage('');
        if (!characterId) { setLoading(false); return; }
        Promise.all([readRoleAppearance(characterId), readRoleGallery(characterId), readCardPoolModelSettings()])
            .then(([appearanceValue, galleryValue, modelValue]) => {
                if (!active) return;
                setAppearance(appearanceValue); setGallery(galleryValue); setImageModel(modelValue.image);
            })
            .catch(() => { if (active) setMessage('角色生图设置读取失败，请稍后重试。'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [characterId]);

    const update = (patch: Partial<RoleAppearance>) => setAppearance(previous => ({ ...previous, ...patch }));
    const updateAnchor = (key: VisualAnchorKey, value: string) => setAppearance(previous => ({
        ...previous, visualAnchors: { ...previous.visualAnchors, [key]: value },
    }));
    const updateStyle = (patch: Partial<RoleAppearance['style']>) => setAppearance(previous => ({ ...previous, style: { ...previous.style, ...patch } }));
    const save = async () => {
        if (!characterId) return;
        setBusy('save'); setMessage('');
        try { await saveRoleAppearance(characterId, appearance); setMessage('角色外貌和画风设置已保存。'); }
        catch { setMessage('保存失败，请重试。'); }
        finally { setBusy(null); }
    };
    const makeBaseline = async (entryId: string) => {
        if (!characterId) return;
        const nextVersion = Math.max(1, (appearance.baselineVersion || 0) + 1);
        const nextGallery = gallery.map(item => ({ ...item, isBaseline: item.id === entryId, baselineVersion: item.id === entryId ? nextVersion : item.baselineVersion }));
        const nextAppearance = { ...appearance, baselineAssetId: entryId, baselineVersion: nextVersion };
        try {
            await saveRoleGallery(characterId, nextGallery); await saveRoleAppearance(characterId, nextAppearance);
            setGallery(nextGallery); setAppearance(nextAppearance); addToast('已设为角色脸部基准', 'success'); setMessage(`脸部基准已更新为 v${nextVersion}。`);
        } catch { setMessage('设置基准失败，请重试。'); }
    };
    const removeImage = async (entry: RoleImageEntry) => {
        if (!characterId) return;
        if (entry.isBaseline && !window.confirm('删除脸部基准后，后续生图将不再引用这张脸。继续删除吗？')) return;
        const nextGallery = gallery.filter(item => item.id !== entry.id);
        let nextAppearance = appearance;
        if (entry.isBaseline) {
            const nextVersion = (appearance.baselineVersion || 1) + 1;
            nextAppearance = { ...appearance, baselineAssetId: undefined, baselineVersion: nextVersion };
        }
        try {
            await saveRoleGallery(characterId, nextGallery);
            if (entry.isBaseline) await saveRoleAppearance(characterId, nextAppearance);
            setGallery(nextGallery); setAppearance(nextAppearance);
            addToast(entry.isBaseline ? '基准图已删除，下一次生图会重新建立基准' : '图片已从角色生图库删除', 'success');
        } catch { setMessage('删除图片失败，请重试。'); }
    };
    const generate = async () => {
        if (!characterId || busy) return;
        if (!imageModel.endpoint || !imageModel.apiKey || !imageModel.model) {
            setMessage('还没有可用的生图模型。请先到「设置 → 角色卡池模型」中填写模型地址、密钥和模型 ID。');
            return;
        }
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const generatedToday = gallery.filter(item => item.createdAt >= today.getTime()).length;
        if (appearance.dailyLimit > 0 && generatedToday >= appearance.dailyLimit) {
            setMessage(`今天已达到角色每日生图上限（${appearance.dailyLimit} 张）。`);
            return;
        }
        setBusy('generate'); setMessage('');
        try {
            await saveRoleAppearance(characterId, appearance);
            const target = { name: characterName, description: characterDescription || '' };
            const result = await generateRolePortraitKind(target, appearance, imageModel, portraitKind);
            let url = result.url;
            let transparent = false;
            let width: number | undefined;
            let height: number | undefined;
            try {
                const processed = await makeTransparentPortrait(result.url);
                url = processed.url;
                transparent = processed.transparent;
                width = processed.width;
                height = processed.height;
            } catch (cause) {
                setMessage(`立绘已生成，但透明 PNG 处理失败：${cause instanceof Error ? cause.message : '未知原因'}。原图已保留，可以换用支持透明底的模型重试。`);
            }
            const isFirstBaseline = !appearance.baselineAssetId;
            const entry: RoleImageEntry = {
                id: `role_portrait_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                url, createdAt: Date.now(), isBaseline: isFirstBaseline,
                baselineVersion: isFirstBaseline ? 1 : undefined, prompt: result.prompt, source: 'character_appearance',
                kind: result.kind, transparent, width, height,
            };
            const nextGallery = [entry, ...gallery];
            let nextAppearance = appearance;
            if (isFirstBaseline) {
                nextAppearance = { ...appearance, baselineAssetId: entry.id, baselineVersion: 1 };
                await saveRoleAppearance(characterId, nextAppearance);
            }
            await saveRoleGallery(characterId, nextGallery);
            setGallery(nextGallery); setAppearance(nextAppearance);
            if (transparent) addToast(isFirstBaseline ? `${ROLE_PORTRAIT_PRESETS[result.kind].label}已生成（透明 PNG），并设为脸部基准 v1` : `${ROLE_PORTRAIT_PRESETS[result.kind].label}已生成（透明 PNG）`, 'success');
            else addToast('立绘已生成，但透明 PNG 处理失败，请查看提示', 'error');
        } catch (cause) {
            setMessage(cause instanceof Error ? cause.message : '生成失败，请检查生图模型设置。');
        } finally { setBusy(null); }
    };

    const applyPortraitToApp = (entry: RoleImageEntry, slot: CharacterVisualSlot) => {
        if (!characterId) return;
        const current = characters.find(item => item.id === characterId);
        if (!current) { addToast('请先保存角色，再应用到其他软件', 'error'); return; }
        const kind = entry.kind || portraitKind;
        const nextBindings = {
            ...(current.visualBindings || {}),
            [slot]: { url: entry.url, kind, sourceAssetId: entry.id },
        };
        const patch: Partial<CharacterProfile> = { visualBindings: nextBindings };
        if (slot === 'phone') {
            patch.companionAvatar = {
                version: 1,
                ...current.companionAvatar,
                source: 'upload',
                imageRef: entry.url,
                fileName: `${characterName}·${ROLE_PORTRAIT_PRESETS[kind].label}.png`,
                mimeType: 'image/png',
                importedAt: Date.now(),
            };
        } else if (slot === 'avatar') {
            patch.avatar = entry.url;
        } else if (slot === 'room') {
            patch.sprites = { ...(current.sprites || {}), chibi: entry.url };
        }
        updateCharacter(characterId, patch);
        addToast(`已应用到${APP_TARGETS.find(item => item.slot === slot)?.label || slot}`, 'success');
    };

    const saveAvatarCrop = async () => {
        if (!characterId || !cropEntry || busy) return;
        setBusy('crop');
        try {
            const current = characters.find(item => item.id === characterId);
            if (!current) throw new Error('请先保存角色');
            const url = await cropPortraitToAvatar(cropEntry.url, cropZoom);
            updateCharacter(characterId, {
                avatar: url,
                visualBindings: {
                    ...(current.visualBindings || {}),
                    avatar: { url, kind: 'avatar', sourceAssetId: cropEntry.id },
                },
            });
            addToast('已设为角色头像', 'success');
            setCropEntry(null);
        } catch (cause) {
            setMessage(cause instanceof Error ? cause.message : '头像裁剪失败');
        } finally { setBusy(null); }
    };

    if (loading) return <div className="py-10 text-center text-xs text-slate-400">正在读取角色生图设置…</div>;
    if (!characterId) return <div className="rounded-2xl bg-amber-50 p-4 text-xs leading-relaxed text-amber-700">请先保存角色，再配置「生图与外貌」。</div>;
    const custom = appearance.style.mode === 'custom';
    const baseline = gallery.find(item => item.isBaseline);
    const configured = !!(imageModel.endpoint && imageModel.apiKey && imageModel.model);
    return <div className="space-y-5 animate-fade-in">
        <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm space-y-3">
            <div><h3 className="text-sm font-bold text-slate-700">生图与外貌</h3><p className="mt-1 text-[11px] leading-relaxed text-slate-400">画风只影响画面风格，外貌设定和视觉锚点决定这个角色长什么样。首次生图后会自动记为脸部基准 v1；删除基准后下一次生图重新建立。</p></div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]"><span className="rounded-full bg-primary/10 px-2 py-1 font-semibold text-primary">默认：{BASE_IMAGE_STYLE.name}</span><span className="rounded-full bg-slate-100 px-2 py-1 text-slate-500">强度 {appearance.style.strength.toFixed(2)}</span>{baseline ? <span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-700">脸部基准 v{appearance.baselineVersion}</span> : <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-500">尚无脸部基准</span>}</div>
            <p className="text-[10px] leading-relaxed text-slate-400">基础画风：{BASE_IMAGE_STYLE.positive}。负面：{BASE_IMAGE_STYLE.negative}。</p>
        </section>
        <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm space-y-3">
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400">外貌文本设定</label>
            <textarea aria-label="外貌文本设定" value={appearance.appearanceText} onChange={event => update({ appearanceText: event.target.value })} placeholder="可写脸型、五官、气质、常见穿着等。留空也能先用基础画风生成。" className="min-h-24 w-full resize-y rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700 outline-none focus:border-primary" />
            <div className="grid grid-cols-2 gap-2">
                {VISUAL_ANCHOR_FIELDS.map(field => <label key={field.key} className="block"><span className="mb-1 block text-[10px] font-semibold text-slate-400">{field.label}</span><input aria-label={`视觉锚点 ${field.label}`} value={appearance.visualAnchors[field.key] || ''} onChange={event => updateAnchor(field.key, event.target.value)} placeholder={field.placeholder} className="w-full rounded-xl border border-slate-200 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-primary" /></label>)}
            </div>
        </section>
        <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-700">画风继承 / 自定义</h3><p className="text-[11px] text-slate-400">不主动修改就一直继承基础画风。</p></div><Switch aria-label="自定义角色画风" checked={custom} onChange={next => updateStyle({ mode: next ? 'custom' : 'inherit' })} /></div>
            {custom && <div className="space-y-3 pt-1">
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400">风格强度 {appearance.style.strength.toFixed(2)}</label>
                <input aria-label="角色画风强度" type="range" min="0" max="1" step="0.05" value={appearance.style.strength} onChange={event => updateStyle({ strength: Number(event.target.value) })} className="w-full accent-[var(--color-primary,#8b5cf6)]" />
                <label className="block"><span className="mb-1 block text-[10px] font-semibold text-slate-400">正向补充</span><textarea aria-label="正向画风补充" value={appearance.style.positiveExtra} onChange={event => updateStyle({ positiveExtra: event.target.value })} placeholder="例如：水彩质感、低饱和、胶片颗粒" className="min-h-16 w-full rounded-2xl border border-slate-200 p-2 text-xs text-slate-700 outline-none focus:border-primary" /></label>
                <label className="block"><span className="mb-1 block text-[10px] font-semibold text-slate-400">负面补充</span><textarea aria-label="负面画风补充" value={appearance.style.negativeExtra} onChange={event => updateStyle({ negativeExtra: event.target.value })} placeholder="例如：不要写实、不要 3D" className="min-h-16 w-full rounded-2xl border border-slate-200 p-2 text-xs text-slate-700 outline-none focus:border-primary" /></label>
            </div>}
            <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2"><span className="text-[11px] text-slate-600">允许自动生图</span><Switch aria-label="允许角色自动生图" checked={appearance.autoGenerate} onChange={next => update({ autoGenerate: next })} /></label>
                <label className="block"><span className="mb-1 block text-[10px] font-semibold text-slate-400">每日生图上限（0=不限）</span><input aria-label="每日生图上上限" type="number" min="0" value={appearance.dailyLimit} onChange={event => update({ dailyLimit: Math.max(0, Number(event.target.value) || 0) })} className="w-full rounded-xl border border-slate-200 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-primary" /></label>
            </div>
            <p className="text-[10px] leading-relaxed text-slate-400">「允许自动生图」控制角色在聊天、群聊里主动发图以及朋友圈 AI 自动配图；关闭后仍可在被要求时发图。每日上限约束聊天 AI 图片与朋友圈 AI 配图；手动生成立绘按生图库的今日张数另算。</p>
        </section>
        <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-slate-700">生图库</h3><p className="text-[11px] text-slate-400">生成图保存透明 PNG 并留在本机；可以设为头像或按 App 应用。</p></div><button type="button" disabled={busy !== null} onClick={generate} className="rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{busy === 'generate' ? '正在生成立绘…' : '生成透明立绘'}</button></div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="立绘类型">
                {(['avatar', 'bust', 'fullBody', 'detail'] as const).map(kind => (
                    <button key={kind} type="button" aria-pressed={portraitKind === kind} onClick={() => setPortraitKind(kind)} className={`rounded-full border px-3 py-1.5 text-[11px] font-bold ${portraitKind === kind ? 'border-primary bg-primary text-white' : 'border-slate-200 bg-white text-slate-500'}`}>{ROLE_PORTRAIT_PRESETS[kind].label}</button>
                ))}
            </div>
            {!configured && <p className="rounded-2xl bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-700">当前没有生图模型。请先到「设置 → 角色卡池模型」中填写模型地址、密钥和模型 ID，保存后再回来生成。</p>}
            {message && <p role="status" className="rounded-2xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">{message}</p>}
            {gallery.length ? <div className="grid grid-cols-2 gap-3">{gallery.map(item => <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-100 bg-slate-50">
                <div className="relative bg-[linear-gradient(45deg,#eef2f7_25%,transparent_25%,transparent_75%,#eef2f7_75%),linear-gradient(45deg,#eef2f7_25%,transparent_25%,transparent_75%,#eef2f7_75%)] bg-[length:16px_16px] bg-[position:0_0,8px_8px]">
                    <TokenImg value={item.url} alt="角色生图" className="aspect-[3/4] w-full object-contain" />
                    <span className="absolute left-2 top-2 rounded bg-white/85 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">{ROLE_PORTRAIT_PRESETS[item.kind || 'bust'].label}{item.transparent ? ' · 透明' : ''}</span>
                </div>
                <div className="space-y-1 p-2"><div className="flex items-center justify-between gap-1"><span className="text-[10px] text-slate-500">{new Date(item.createdAt).toLocaleDateString()}</span>{item.isBaseline && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] text-emerald-700">基准 v{item.baselineVersion || appearance.baselineVersion}</span>}</div><div className="flex flex-wrap gap-1"><button type="button" disabled={item.isBaseline || busy !== null} onClick={() => makeBaseline(item.id)} className="rounded-lg bg-white px-2 py-1 text-[10px] text-slate-600 disabled:opacity-40">设为基准</button><button type="button" disabled={busy !== null} onClick={() => { setCropEntry(item); setCropZoom(1); }} className="rounded-lg bg-white px-2 py-1 text-[10px] text-primary disabled:opacity-40">设为头像</button><button type="button" disabled={busy !== null} onClick={() => removeImage(item)} className="rounded-lg bg-white px-2 py-1 text-[10px] text-rose-500 disabled:opacity-40">删除</button></div>
                    <div className="flex flex-wrap gap-1 pt-1" aria-label="应用去向">{APP_TARGETS.map(target => <button key={target.slot} type="button" disabled={!!busy} onClick={() => applyPortraitToApp(item, target.slot)} className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${character?.visualBindings?.[target.slot]?.sourceAssetId === item.id ? 'border-primary bg-primary/10 text-primary' : 'border-slate-200 bg-white text-slate-400'} disabled:opacity-40`}>{target.label}</button>)}</div>
                </div>
            </article>)}</div> : <p className="rounded-2xl bg-slate-50 p-4 text-center text-xs text-slate-400">还没有生图。选择立绘类型后点「生成透明立绘」。</p>}
        </section>
        <div className="flex items-center justify-end gap-2"><button type="button" disabled={busy !== null} onClick={save} className="rounded-full bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50">{busy === 'save' ? '正在保存…' : '保存角色外貌与画风'}</button></div>
        <p className="text-[10px] leading-relaxed text-slate-400">当前版本的生成接口以提示词接入图片模型，暂不把脸部基准图作为参考图提交；后续图片模型支持参考图时会继续使用这里的基准。第一条提示词预览：{buildRolePortraitPrompt({ name: characterName, description: characterDescription || '' }, appearance).prompt.slice(0, 160)}…</p>
        <Modal isOpen={!!cropEntry} title="设为角色头像" onClose={() => { if (busy !== 'crop') setCropEntry(null); }}>
            {cropEntry && <div className="space-y-4">
                <div className="mx-auto h-48 w-48 overflow-hidden rounded-full border border-slate-200 bg-[linear-gradient(45deg,#eef2f7_25%,transparent_25%,transparent_75%,#eef2f7_75%),linear-gradient(45deg,#eef2f7_25%,transparent_25%,transparent_75%,#eef2f7_75%)] bg-[length:16px_16px] bg-[position:0_0,8px_8px]">
                    <TokenImg value={cropEntry.url} alt="头像预览" className="h-full w-full object-cover" style={{ transform: `scale(${cropZoom})` }} />
                </div>
                <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-slate-500">缩放 {Math.round(cropZoom * 100)}%</span>
                    <input aria-label="头像缩放" type="range" min={0.5} max={3} step={0.05} value={cropZoom} onChange={event => setCropZoom(Number(event.target.value))} className="w-full accent-[var(--color-primary,#8b5cf6)]" />
                </label>
                <p className="text-[10px] leading-relaxed text-slate-400">拖动滑块放大或缩小，保存后生成 512×512 的透明 PNG 头像；原始立绘不会改变。</p>
                <button type="button" disabled={busy !== null} onClick={() => void saveAvatarCrop()} className="w-full rounded-2xl bg-primary px-4 py-3 text-xs font-bold text-white disabled:opacity-50">{busy === 'crop' ? '正在生成头像…' : '保存为角色头像'}</button>
            </div>}
        </Modal>
    </div>;
};

export default CharacterAppearancePanel;
