import React, { useEffect, useState } from 'react';
import Modal from '../os/Modal';
import type { CharacterProfile, GroupProfile, UserProfile } from '../../types';
import {
    groupOwnerId, isGroupAdmin, isGroupMemberMuted, removeGroupMember,
    setGroupAdmin, setGroupMemberMute, setGroupMemberTitle, transferGroupOwner,
} from '../../utils/groupModeration';

interface Props {
    group: GroupProfile;
    characters: CharacterProfile[];
    user: UserProfile;
    onUpdate: (updates: Partial<GroupProfile>) => Promise<void>;
    onClose: () => void;
}

/** Manual group moderation. Role admins can use the same state later; this screen records the current state. */
export default function GroupModerationModal({ group, characters, user, onUpdate, onClose }: Props) {
    const people = [{ id: 'user', name: user.name || '我' }, ...group.members.map(id => ({ id, name: characters.find(char => char.id === id)?.name || '成员' }))];
    const [selectedId, setSelectedId] = useState(group.members[0] || 'user');
    const [title, setTitle] = useState(group.memberTitles?.[selectedId] || '');
    const [duration, setDuration] = useState(3600000);
    const [confirmKick, setConfirmKick] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const selected = people.find(person => person.id === selectedId) || people[0];
    const owner = groupOwnerId(group);
    const muted = isGroupMemberMuted(group, selected.id);
    const ownerSelected = selected.id === owner;

    useEffect(() => {
        if (!people.some(person => person.id === selectedId)) setSelectedId(people[0]?.id || 'user');
    }, [group.members, selectedId]);
    useEffect(() => { setTitle(group.memberTitles?.[selectedId] || ''); setConfirmKick(false); }, [selectedId, group.memberTitles]);

    const save = async (updates: Partial<GroupProfile>) => {
        setBusy(true); setError('');
        try { await onUpdate(updates); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '群管理保存失败'); }
        finally { setBusy(false); }
    };

    return <Modal isOpen title="群管理" onClose={onClose} footer={<button type="button" onClick={onClose} className="w-full rounded-2xl bg-slate-100 py-3 font-bold text-slate-700">关闭</button>}>
        <div className="space-y-4">
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <section className="space-y-2">
                <p className="text-xs text-slate-400">选择要管理的成员</p>
                {people.map(person => <button key={person.id} type="button" onClick={() => setSelectedId(person.id)} className={`flex min-h-11 w-full items-center justify-between rounded-xl border px-3 text-left text-sm ${selected.id === person.id ? 'border-primary bg-primary/10' : 'border-slate-200 bg-white'}`}>
                    <span className="font-medium">{person.name}</span>
                    <span className="flex flex-wrap justify-end gap-1 text-[10px] font-bold">{owner === person.id && <em className="rounded bg-amber-100 px-1.5 py-0.5 not-italic text-amber-700">群主</em>}{owner !== person.id && isGroupAdmin(group, person.id) && <em className="rounded bg-sky-100 px-1.5 py-0.5 not-italic text-sky-700">管理员</em>}{isGroupMemberMuted(group, person.id) && <em className="rounded bg-red-100 px-1.5 py-0.5 not-italic text-red-600">已禁言</em>}{group.memberTitles?.[person.id] && <em className="rounded bg-slate-100 px-1.5 py-0.5 not-italic text-slate-500">{group.memberTitles[person.id]}</em>}</span>
                </button>)}
            </section>
            <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <strong className="text-sm">{selected.name}</strong>
                <label className="block text-xs text-slate-500">成员头衔<input value={title} maxLength={20} onChange={event => setTitle(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" placeholder="例如：气氛组" /></label>
                <button type="button" disabled={busy} onClick={() => void save(setGroupMemberTitle(group, selected.id, title))} className="min-h-10 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-600 disabled:opacity-50">保存头衔</button>
                <div className="flex flex-wrap gap-2">
                    {!ownerSelected && <button type="button" disabled={busy} onClick={() => void save(transferGroupOwner(group, selected.id))} className="min-h-10 rounded-xl bg-amber-50 px-3 text-xs font-bold text-amber-700 disabled:opacity-50">转给 TA 当群主</button>}
                    {!ownerSelected && <button type="button" disabled={busy} onClick={() => void save(setGroupAdmin(group, selected.id, !isGroupAdmin(group, selected.id)))} className="min-h-10 rounded-xl bg-sky-50 px-3 text-xs font-bold text-sky-700 disabled:opacity-50">{isGroupAdmin(group, selected.id) ? '取消管理员' : '设为管理员'}</button>}
                </div>
                {!ownerSelected && <div className="flex flex-wrap items-center gap-2">
                    <select value={duration} onChange={event => setDuration(Number(event.target.value))} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs"><option value={3600000}>禁言 1 小时</option><option value={86400000}>禁言 24 小时</option><option value={604800000}>禁言 7 天</option></select>
                    {muted ? <button type="button" disabled={busy} onClick={() => void save(setGroupMemberMute(group, selected.id, 0))} className="min-h-10 rounded-xl bg-emerald-50 px-3 text-xs font-bold text-emerald-700 disabled:opacity-50">解除禁言</button> : <button type="button" disabled={busy} onClick={() => void save(setGroupMemberMute(group, selected.id, Date.now() + duration))} className="min-h-10 rounded-xl bg-red-50 px-3 text-xs font-bold text-red-600 disabled:opacity-50">禁言</button>}
                </div>}
                {selected.id !== 'user' && !ownerSelected && (confirmKick ? <div className="flex items-center gap-2 rounded-xl bg-red-50 p-2"><span className="flex-1 text-xs text-red-600">确认将 {selected.name} 移出群聊？</span><button type="button" disabled={busy} onClick={() => void save(removeGroupMember(group, selected.id, selected.name)).then(() => setConfirmKick(false))} className="rounded-lg bg-red-500 px-3 py-2 text-xs font-bold text-white">确认移出</button><button type="button" onClick={() => setConfirmKick(false)} className="rounded-lg px-2 py-2 text-xs text-slate-500">取消</button></div> : <button type="button" disabled={busy || group.members.length <= 1} onClick={() => setConfirmKick(true)} className="min-h-10 rounded-xl bg-red-50 px-3 text-xs font-bold text-red-600 disabled:opacity-50">移出群聊</button>)}
            </section>
            <p className="text-xs leading-relaxed text-slate-400">群主、管理员、头衔和禁言状态保存在当前群聊，旧群默认由用户担任群主；禁言到期会自动解除。</p>
        </div>
    </Modal>;
}
