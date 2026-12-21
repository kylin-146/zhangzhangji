import React, { useState } from 'react';
import { Plus } from '@phosphor-icons/react';
import Modal from '../os/Modal';
import type { CharacterProfile, GroupProfile, UserProfile } from '../../types';
import { createLocalId } from '../../utils/localId';
import { addGroupRelayEntry, closeGroupRelay, createGroupRelay } from '../../utils/groupActivities';

interface Props {
    group: GroupProfile;
    characters: CharacterProfile[];
    user: UserProfile;
    onUpdate: (updates: Partial<GroupProfile>) => Promise<void>;
    onClose: () => void;
}

/** A small local relay chain with numbered entries; it never sends messages by itself. */
export default function GroupRelayModal({ group, characters, user, onUpdate, onClose }: Props) {
    const [title, setTitle] = useState('');
    const [text, setText] = useState('');
    const [actorId, setActorId] = useState('user');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const people = [{ id: 'user', name: user.name || '我' }, ...group.members.map(id => ({ id, name: characters.find(char => char.id === id)?.name || '成员' }))];
    const nameOf = new Map(people.map(person => [person.id, person.name]));
    const relay = [...(group.relays ?? [])].sort((a, b) => b.createdAt - a.createdAt)[0];
    const open = relay && !relay.closedAt;

    const save = async (relays: GroupProfile['relays']): Promise<boolean> => {
        setBusy(true); setError('');
        try { await onUpdate({ relays }); return true; }
        catch (cause) { setError(cause instanceof Error ? cause.message : '接龙保存失败'); return false; }
        finally { setBusy(false); }
    };

    const create = async () => {
        try {
            const relays = createGroupRelay(group.relays, { id: `group-relay-${createLocalId()}`, title, createdAt: Date.now() });
            if (await save(relays)) setTitle('');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '接龙创建失败'); }
    };

    const append = async () => {
        if (!relay || relay.closedAt || busy) return;
        try {
            const relays = addGroupRelayEntry(group.relays, relay.id, { id: `group-relay-entry-${createLocalId()}`, actorId, text, at: Date.now() });
            if (await save(relays)) setText('');
        } catch (cause) { setError(cause instanceof Error ? cause.message : '接龙保存失败'); }
    };

    const end = async () => {
        if (!relay || relay.closedAt || busy) return;
        await save(closeGroupRelay(group.relays, relay.id, Date.now()));
    };

    return <Modal isOpen title="群接龙" onClose={onClose} footer={<button type="button" onClick={onClose} className="w-full rounded-2xl bg-slate-100 py-3 font-bold text-slate-700">关闭</button>}>
        <div className="space-y-5">
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {relay && <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3"><strong className="text-sm leading-snug">{relay.title}</strong><span className={`shrink-0 text-xs font-bold ${relay.closedAt ? 'text-slate-400' : 'text-emerald-600'}`}>{relay.closedAt ? '已结束' : '进行中'}</span></div>
                <ol className="max-h-56 space-y-2 overflow-y-auto text-sm">{relay.entries.length ? relay.entries.map((entry, index) => <li key={entry.id}><span className="mr-1 font-bold text-slate-400">{index + 1}.</span><span className="font-medium text-slate-600">{nameOf.get(entry.actorId) || '群友'}：</span>{entry.text}</li>) : <li className="text-slate-400">还没有人接龙。</li>}</ol>
                {!relay.closedAt && <>
                    <label className="block text-xs text-slate-500">接龙成员<select value={actorId} disabled={busy} onChange={event => setActorId(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700">{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
                    <div className="flex gap-2"><input aria-label="接龙内容" value={text} maxLength={200} onChange={event => setText(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" placeholder="例如：周六 14:00，带爆米花" /><button type="button" disabled={busy} onClick={() => void append()} className="flex min-h-11 items-center gap-1 rounded-lg bg-primary px-3 text-sm font-bold text-white disabled:opacity-50"><Plus />接龙</button></div>
                    <button type="button" disabled={busy} onClick={() => void end()} className="min-h-10 w-full rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-600 disabled:opacity-50">结束接龙</button>
                </>}
            </section>}
            {!open && <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <strong className="text-sm">发起新接龙</strong>
                <label className="block text-xs text-slate-500">接龙标题<input value={title} maxLength={120} onChange={event => setTitle(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm" placeholder="例如：周末看电影集合" /></label>
                <button type="button" disabled={busy} onClick={() => void create()} className="min-h-11 w-full rounded-xl bg-primary px-3 text-sm font-bold text-white disabled:opacity-50">发起接龙</button>
            </section>}
            <p className="text-xs leading-relaxed text-slate-400">每个成员都可以用自己的名字追加一条接龙；当前进行中的接龙会在后续群聊生成时作为公开资料提供。接龙不会自动发到聊天里。</p>
        </div>
    </Modal>;
}
