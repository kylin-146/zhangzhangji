import React, { useState } from 'react';
import { Check } from '@phosphor-icons/react/Check';
import Modal from '../os/Modal';
import type { CharacterProfile, GroupProfile, UserProfile } from '../../types';
import { getLocalDateKey } from '../../utils/localDate';
import { isGroupCheckedIn, setGroupCheckIn } from '../../utils/groupActivities';

interface Props {
    group: GroupProfile;
    characters: CharacterProfile[];
    user: UserProfile;
    onUpdate: (updates: Partial<GroupProfile>) => Promise<void>;
    onClose: () => void;
}

/** Manual per-member check-in for one local day. Entries are stored on the group, not the character. */
export default function GroupCheckinModal({ group, characters, user, onUpdate, onClose }: Props) {
    const [busyId, setBusyId] = useState('');
    const date = getLocalDateKey();
    const people = [
        { id: 'user', name: user.name || '我' },
        ...group.members.map(id => ({ id, name: characters.find(char => char.id === id)?.name || '成员' })),
    ];
    const done = people.filter(person => isGroupCheckedIn(group.checkIns, date, person.id)).length;

    const toggle = async (person: { id: string; name: string }) => {
        if (busyId) return;
        setBusyId(person.id);
        try {
            const checked = !isGroupCheckedIn(group.checkIns, date, person.id);
            await onUpdate({ checkIns: setGroupCheckIn(group.checkIns, { date, actorId: person.id, at: Date.now(), checked }) });
        } finally {
            setBusyId('');
        }
    };

    return <Modal isOpen title="群打卡" onClose={onClose} footer={<button type="button" onClick={onClose} className="w-full rounded-2xl bg-slate-100 py-3 font-bold text-slate-700">关闭</button>}>
        <div className="space-y-4">
            <p className="text-sm text-slate-500">{date} · 今日已有 {done}/{people.length} 人打卡。</p>
            <div className="space-y-2">
                {people.map(person => {
                    const checked = isGroupCheckedIn(group.checkIns, date, person.id);
                    return <button key={person.id} type="button" disabled={!!busyId} onClick={() => void toggle(person)}
                        className={`flex min-h-12 w-full items-center justify-between rounded-xl border px-4 text-left ${checked ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-700'}`}>
                        <span className="font-medium">{person.name}</span>
                        <span className="flex items-center gap-2 text-xs font-bold">{checked ? <><Check weight="bold" />已打卡</> : busyId === person.id ? '保存中…' : '打卡'}</span>
                    </button>;
                })}
            </div>
            <p className="text-xs leading-relaxed text-slate-400">再次点击可撤销今日打卡。打卡记录只属于当前群聊，并会在当天群聊生成时作为公开资料。</p>
        </div>
    </Modal>;
}
