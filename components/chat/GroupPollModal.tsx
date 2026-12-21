import React, { useState } from 'react';
import { Check, Plus, X } from '@phosphor-icons/react';
import Modal from '../os/Modal';
import type { CharacterProfile, GroupProfile, UserProfile } from '../../types';
import { createLocalId } from '../../utils/localId';
import { closeGroupPoll, createGroupPoll, toggleGroupPollVote } from '../../utils/groupActivities';

interface Props {
    group: GroupProfile;
    characters: CharacterProfile[];
    user: UserProfile;
    onUpdate: (updates: Partial<GroupProfile>) => Promise<void>;
    onClose: () => void;
}

/** Local-only group poll: a single choice per member, optionally closed by the user. */
export default function GroupPollModal({ group, characters, user, onUpdate, onClose }: Props) {
    const [question, setQuestion] = useState('');
    const [choices, setChoices] = useState(['', '']);
    const [voterId, setVoterId] = useState('user');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const people = [{ id: 'user', name: user.name || '我' }, ...group.members.map(id => ({ id, name: characters.find(char => char.id === id)?.name || '成员' }))];
    const nameOf = new Map(people.map(person => [person.id, person.name]));
    const poll = [...(group.polls ?? [])].sort((a, b) => b.createdAt - a.createdAt)[0];
    const open = poll && !poll.closedAt;

    const save = async (polls: GroupProfile['polls']): Promise<boolean> => {
        setBusy(true); setError('');
        try { await onUpdate({ polls }); return true; }
        catch (cause) { setError(cause instanceof Error ? cause.message : '投票保存失败'); return false; }
        finally { setBusy(false); }
    };

    const create = async () => {
        try {
            const polls = createGroupPoll(group.polls, { id: `group-poll-${createLocalId()}`, question, options: choices, createdAt: Date.now() });
            if (await save(polls)) { setQuestion(''); setChoices(['', '']); }
        } catch (cause) { setError(cause instanceof Error ? cause.message : '投票创建失败'); }
    };

    const vote = async (optionId: string) => {
        if (!poll || poll.closedAt || busy) return;
        await save(toggleGroupPollVote(group.polls, poll.id, optionId, voterId));
    };

    const end = async () => {
        if (!poll || poll.closedAt || busy) return;
        await save(closeGroupPoll(group.polls, poll.id, Date.now()));
    };

    return <Modal isOpen title="群投票" onClose={onClose} footer={<button type="button" onClick={onClose} className="w-full rounded-2xl bg-slate-100 py-3 font-bold text-slate-700">关闭</button>}>
        <div className="space-y-5">
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {poll && <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3"><strong className="text-sm leading-snug">{poll.question}</strong><span className={`shrink-0 text-xs font-bold ${poll.closedAt ? 'text-slate-400' : 'text-emerald-600'}`}>{poll.closedAt ? '已结束' : '进行中'}</span></div>
                {!poll.closedAt && <label className="block text-xs text-slate-500">投票人
                    <select value={voterId} disabled={busy} onChange={event => setVoterId(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700">{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
                </label>}
                <div className="space-y-2">{poll.options.map(option => {
                    const selected = option.voterIds.includes(voterId);
                    return <button key={option.id} type="button" disabled={!!poll.closedAt || busy} onClick={() => void vote(option.id)} className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm ${selected ? 'border-primary bg-primary/10 text-primary' : 'border-slate-200 bg-white text-slate-700'} disabled:opacity-80`}>
                        <span>{option.text}</span><span className="flex shrink-0 items-center gap-1 text-xs font-bold">{option.voterIds.length} 票{selected && <Check weight="bold" />}</span>
                    </button>;
                })}</div>
                <div className="space-y-1 text-xs text-slate-400">{poll.options.filter(option => option.voterIds.length > 0).map(option => <p key={option.id}>{option.text}：{option.voterIds.map(id => nameOf.get(id) || '群友').join('、')}</p>)}</div>
                {!poll.closedAt && <button type="button" disabled={busy} onClick={() => void end()} className="min-h-10 w-full rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-600 disabled:opacity-50">结束投票</button>}
            </section>}
            {!open && <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <strong className="text-sm">发起新投票</strong>
                <label className="block text-xs text-slate-500">投票问题<input value={question} maxLength={200} onChange={event => setQuestion(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm" placeholder="例如：周末去哪里？" /></label>
                {choices.map((choice, index) => <div key={index} className="flex gap-2"><input aria-label={`选项 ${index + 1}`} value={choice} maxLength={120} onChange={event => setChoices(value => value.map((item, i) => i === index ? event.target.value : item))} className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" placeholder={`选项 ${index + 1}`} />{choices.length > 2 && <button type="button" aria-label={`删除选项 ${index + 1}`} onClick={() => setChoices(value => value.filter((_, i) => i !== index))} className="rounded-lg px-2 text-slate-400"><X /></button>}</div>)}
                {choices.length < 4 && <button type="button" onClick={() => setChoices(value => [...value, ''])} className="flex items-center gap-1 text-xs font-bold text-primary"><Plus /> 添加选项</button>}
                <button type="button" disabled={busy} onClick={() => void create()} className="min-h-11 w-full rounded-xl bg-primary px-3 text-sm font-bold text-white disabled:opacity-50">发起投票</button>
            </section>}
            <p className="text-xs leading-relaxed text-slate-400">每个群成员或用户只能选一个选项，再次点击已选选项可撤销。当前投票内容会作为群聊的公开资料进入后续生成；投票本身不会自动发送消息。</p>
        </div>
    </Modal>;
}
