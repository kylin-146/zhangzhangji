import React, { useState } from 'react';
import { Sparkle } from '@phosphor-icons/react';
import Modal from '../os/Modal';
import type { CharacterProfile, GroupProfile, UserProfile } from '../../types';
import { getLocalDateKey } from '../../utils/localDate';
import { drawGroupDailyFortune, getGroupDailyFortune } from '../../utils/groupActivities';

interface Props {
    group: GroupProfile;
    characters: CharacterProfile[];
    user: UserProfile;
    onUpdate: (updates: Partial<GroupProfile>) => Promise<void>;
    onClose: () => void;
}

/** One deterministic draw and lucky character per group member and local day. */
export default function GroupFortuneModal({ group, characters, user, onUpdate, onClose }: Props) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const date = getLocalDateKey();
    const people = [{ id: 'user', name: user.name || '我' }, ...group.members.map(id => ({ id, name: characters.find(char => char.id === id)?.name || '成员' }))];

    const save = async (fortunes: GroupProfile['dailyFortunes']) => {
        setBusy(true); setError('');
        try { await onUpdate({ dailyFortunes: fortunes }); }
        catch (cause) { setError(cause instanceof Error ? cause.message : '抽签保存失败'); }
        finally { setBusy(false); }
    };

    const draw = async (actorId: string) => {
        if (busy) return;
        await save(drawGroupDailyFortune(group.dailyFortunes, { groupId: group.id, date, actorId, at: Date.now() }));
    };

    const drawAll = async () => {
        if (busy) return;
        let next = group.dailyFortunes;
        const at = Date.now();
        people.forEach((person, index) => {
            next = drawGroupDailyFortune(next, { groupId: group.id, date, actorId: person.id, at: at + index });
        });
        await save(next);
    };

    return <Modal isOpen title="群抽签 · 幸运字符" onClose={onClose} footer={<button type="button" onClick={onClose} className="w-full rounded-2xl bg-slate-100 py-3 font-bold text-slate-700">关闭</button>}>
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-3"><p className="text-sm text-slate-500">{date} · 每人每天可抽一次。</p><button type="button" disabled={busy} onClick={() => void drawAll()} className="flex items-center gap-1 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700 disabled:opacity-50"><Sparkle />全部抽取</button></div>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="space-y-2">{people.map(person => {
                const fortune = getGroupDailyFortune(group.dailyFortunes, date, person.id);
                return <div key={person.id} className="rounded-2xl border border-slate-200 p-3">
                    <div className="flex items-center justify-between gap-3"><strong className="text-sm">{person.name}</strong>{fortune ? <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">{fortune.lot} · 幸运字符「{fortune.luckyChar}」</span> : <button type="button" disabled={busy} onClick={() => void draw(person.id)} className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-white disabled:opacity-50">抽取</button>}</div>
                    {fortune && <p className="mt-2 text-xs text-slate-500">{fortune.lotText}</p>}
                </div>;
            })}</div>
            <p className="text-xs leading-relaxed text-slate-400">抽签结果只保存在当前群聊中，并会作为当天群聊的公开娱乐记录。</p>
        </div>
    </Modal>;
}
