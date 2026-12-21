import React, { useEffect, useMemo, useState } from 'react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import { relationLabel } from '../utils/definedRelationships';
import { trackEvent } from '../utils/analytics';
import { DB } from '../utils/db';
import type { CharacterProfile } from '../types';

function relationshipPatch(current: CharacterProfile, targetId: string, playerView: boolean, value: string): Pick<CharacterProfile, 'definedRelationships'> {
    const before = current.definedRelationships ?? {};
    if (targetId === 'player') return { definedRelationships: { ...before,
        [playerView ? 'fromPlayer' : 'toPlayer']: value || undefined } };
    const relations = { ...before.characters };
    if (value) relations[targetId] = value;
    else delete relations[targetId];
    return { definedRelationships: { ...before, characters: relations } };
}

export default function RelationshipsApp() {
    const { characters, updateCharacter, closeApp, userProfile } = useOS();
    const [characterId, setCharacterId] = useState('');
    const [targetId, setTargetId] = useState('player');
    const [playerView, setPlayerView] = useState(false);
    const [draft, setDraft] = useState('');
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const character = characters.find(c => c.id === characterId) ?? characters[0];
    const target = targetId === 'player' ? null : characters.find(c => c.id === targetId);
    const label = useMemo(() => character
        ? targetId === 'player'
            ? (playerView ? character.definedRelationships?.fromPlayer : character.definedRelationships?.toPlayer) ?? ''
            : character.definedRelationships?.characters?.[targetId] ?? ''
        : '', [character, targetId, playerView]);
    useEffect(() => { setDraft(label); setSaved(false); }, [label, character?.id, targetId, playerView]);

    const sourceName = playerView && !target ? userProfile.name || '我' : character?.name || '角色';
    const targetName = playerView && !target ? character?.name || '角色' : target?.name || (userProfile.name || '我');
    async function save() {
        if (!character || busy) return;
        const value = relationLabel(draft);
        setBusy(true); setSaved(false); setError('');
        try {
            const latest = await DB.getCharacter(character.id);
            if (!latest) throw new Error('角色已被删除，请重新选择');
            await DB.saveCharacter({ ...latest, ...relationshipPatch(latest, targetId, playerView, value) });
            await updateCharacter(character.id, current => relationshipPatch(current, targetId, playerView, value));
            setSaved(true);
            trackEvent('保存人物关系', { 方向: targetId === 'player' ? '玩家角色' : '角色角色' });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : '保存失败，请重试');
        } finally { setBusy(false); }
    }

    return <main className="flex h-full min-h-0 flex-col bg-slate-50 text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4"><BackButton onClick={closeApp} className="min-h-12 min-w-12" /><h1 className="text-lg font-semibold">人物关系</h1></header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <p className="text-sm text-slate-600">关系有方向。你保存的设定会用于后续对话，并优先于 AI 推断的关系。</p>
            {!character ? <p>先在神经链接创建角色。</p> : <>
                <label className="block text-sm font-medium">从谁的视角
                    <select className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={character.id} onChange={e => { setCharacterId(e.target.value); if (targetId === e.target.value) setTargetId('player'); }}>
                        {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </label>
                <label className="block text-sm font-medium">关系对象
                    <select className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3" value={targetId} onChange={e => { setTargetId(e.target.value); setPlayerView(false); }}>
                        <option value="player">{userProfile.name || '我'}</option>
                        {characters.filter(c => c.id !== character.id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </label>
                {targetId === 'player' ? <div className="flex gap-2">
                    <button type="button" aria-pressed={!playerView} className={`min-h-11 flex-1 rounded-lg text-sm ${!playerView ? 'bg-primary text-white' : 'bg-white'}`} onClick={() => setPlayerView(false)}>角色看玩家</button>
                    <button type="button" aria-pressed={playerView} className={`min-h-11 flex-1 rounded-lg text-sm ${playerView ? 'bg-primary text-white' : 'bg-white'}`} onClick={() => setPlayerView(true)}>玩家看角色</button>
                </div> : <button type="button" className="min-h-11 w-full rounded-lg bg-white text-sm" onClick={() => { setCharacterId(targetId); setTargetId(character.id); }}>切换视角：查看对方眼中的关系</button>}
                <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
                    <label className="block text-sm font-medium">{sourceName} → {targetName}
                        <input className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3" maxLength={100} value={draft} onChange={e => { setDraft(e.target.value); setSaved(false); }} placeholder="例如：朋友、恋人、同事、竞争对手" />
                    </label>
                    <p className="text-xs text-slate-600">清空后保存可删除这条手动设定。关系名称只作为资料提供给角色。</p>
                    <button type="button" disabled={busy || relationLabel(draft) === relationLabel(label)} className="min-h-12 w-full rounded-lg bg-primary font-medium text-white disabled:opacity-50" onClick={() => void save()}>{busy ? '保存中…' : '保存关系'}</button>
                    {saved && <p role="status" className="text-sm text-green-700">已保存</p>}
                    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                </section>
            </>}
        </div>
    </main>;
}
