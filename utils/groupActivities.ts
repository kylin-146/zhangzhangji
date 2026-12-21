import type { GroupCheckIn, GroupDailyFortune, GroupPoll, GroupRelay } from '../types';
import { addLocalDays, getLocalDateKey, parseLocalDateKey } from './localDate';

/** Keep a month of check-ins; malformed records are ignored so old or damaged saves remain readable. */
export function setGroupCheckIn(entries: GroupCheckIn[] | undefined, input: {
    date: string; actorId: string; at: number; checked: boolean;
}): GroupCheckIn[] {
    if (!parseLocalDateKey(input.date) || !input.actorId || !Number.isFinite(input.at)) return entries ?? [];
    const cutoff = addLocalDays(input.date, -30);
    const kept = (entries ?? []).filter(entry => entry
        && parseLocalDateKey(entry.date) && entry.date >= cutoff
        && typeof entry.actorId === 'string' && entry.actorId
        && Number.isFinite(entry.at)
        && !(entry.date === input.date && entry.actorId === input.actorId));
    if (input.checked) kept.push({ date: input.date, actorId: input.actorId, at: input.at });
    return kept.sort((a, b) => a.at - b.at);
}

export function isGroupCheckedIn(entries: GroupCheckIn[] | undefined, date: string, actorId: string): boolean {
    return (entries ?? []).some(entry => entry.date === date && entry.actorId === actorId);
}

/** A short public note for group prompts; no API call or persisted prompt text. */
export function buildGroupCheckinNote(
    entries: GroupCheckIn[] | undefined,
    people: Array<{ id: string; name: string }>,
    date = getLocalDateKey(),
): string {
    const done = new Set((entries ?? []).filter(entry => entry.date === date).map(entry => entry.actorId));
    if (!done.size || !people.length) return '';
    const names = people.map(person => `${person.name}${done.has(person.id) ? '已打卡' : '未打卡'}`).join('；');
    return `\n【今日群打卡】\n${names}\n以上只是当天已记录的状态，不代表未来或离线行为。\n`;
}

/** Add a poll to a group's history, keeping the newest 20 records. */
export function createGroupPoll(
    polls: GroupPoll[] | undefined,
    input: { id: string; question: string; options: string[]; createdAt: number },
): GroupPoll[] {
    const question = input.question.trim().slice(0, 200);
    const options = input.options.map(option => option.trim().slice(0, 120)).filter(Boolean).slice(0, 4);
    if (!input.id || !question || options.length < 2 || !Number.isFinite(input.createdAt)) {
        throw new Error('请填写投票问题和至少两个选项');
    }
    const poll: GroupPoll = {
        id: input.id,
        question,
        options: options.map((text, index) => ({ id: `option-${index + 1}`, text, voterIds: [] })),
        createdAt: input.createdAt,
    };
    return [poll, ...(polls ?? [])].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
}

/** One choice per identity; clicking the chosen option again removes that vote. */
export function toggleGroupPollVote(
    polls: GroupPoll[] | undefined,
    pollId: string,
    optionId: string,
    actorId: string,
): GroupPoll[] {
    return (polls ?? []).map(poll => {
        if (poll.id !== pollId || poll.closedAt || !actorId || !poll.options.some(option => option.id === optionId)) return poll;
        const selected = poll.options.some(option => option.id === optionId && option.voterIds.includes(actorId));
        return {
            ...poll,
            options: poll.options.map(option => {
                const withoutActor = option.voterIds.filter(id => id !== actorId);
                return { ...option, voterIds: !selected && option.id === optionId ? [...withoutActor, actorId] : withoutActor };
            }),
        };
    });
}

export function closeGroupPoll(polls: GroupPoll[] | undefined, pollId: string, at: number): GroupPoll[] {
    return (polls ?? []).map(poll => poll.id === pollId && !poll.closedAt ? { ...poll, closedAt: at } : poll);
}

/** Include the latest open poll; names and counts are derived from stored IDs, not duplicated. */
export function buildGroupPollNote(
    polls: GroupPoll[] | undefined,
    people: Array<{ id: string; name: string }>,
): string {
    const poll = [...(polls ?? [])].filter(item => !item.closedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!poll) return '';
    const names = new Map(people.map(person => [person.id, person.name]));
    const lines = poll.options.map(option => {
        const voters = option.voterIds.map(id => names.get(id) || '群友').join('、');
        return `- ${option.text}：${option.voterIds.length} 票${voters ? `（${voters}）` : ''}`;
    }).join('\n');
    return `\n【当前群投票】\n${poll.question}\n${lines}\n投票是用户记录的状态，不要声称未记录的人已经投票。\n`;
}

/** Keep a bounded relay history; malformed old fields are left untouched by the callers. */
export function createGroupRelay(
    relays: GroupRelay[] | undefined,
    input: { id: string; title: string; createdAt: number },
): GroupRelay[] {
    const title = input.title.trim().slice(0, 120);
    if (!input.id || !title || !Number.isFinite(input.createdAt)) throw new Error('请填写接龙标题');
    return [{ id: input.id, title, entries: [], createdAt: input.createdAt }, ...(relays ?? [])]
        .sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
}

export function addGroupRelayEntry(
    relays: GroupRelay[] | undefined,
    relayId: string,
    input: { id: string; actorId: string; text: string; at: number },
): GroupRelay[] {
    const text = input.text.trim().slice(0, 200);
    if (!input.id || !input.actorId || !text || !Number.isFinite(input.at)) throw new Error('请填写接龙内容');
    return (relays ?? []).map(relay => {
        if (relay.id !== relayId || relay.closedAt) return relay;
        return { ...relay, entries: [...relay.entries, { id: input.id, actorId: input.actorId, text, at: input.at }].slice(-100) };
    });
}

export function closeGroupRelay(relays: GroupRelay[] | undefined, relayId: string, at: number): GroupRelay[] {
    return (relays ?? []).map(relay => relay.id === relayId && !relay.closedAt ? { ...relay, closedAt: at } : relay);
}

/** Only the open relay is exposed to prompts, with the most recent ten entries. */
export function buildGroupRelayNote(
    relays: GroupRelay[] | undefined,
    people: Array<{ id: string; name: string }>,
): string {
    const relay = [...(relays ?? [])].filter(item => !item.closedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!relay) return '';
    const names = new Map(people.map(person => [person.id, person.name]));
    const lines = relay.entries.slice(-10).map((entry, index) =>
        `${index + 1}. ${names.get(entry.actorId) || '群友'}：${entry.text}`).join('\n');
    return `\n【当前群接龙】\n${relay.title}\n${lines || '尚无人接龙。'}\n接龙内容是用户记录的状态，不要声称未记录的人已经参与。\n`;
}

const LUCKY_CHARS = ['安', '喜', '乐', '福', '顺', '宁', '康', '静', '和', '悦', '暖', '明', '好', '甜', '晴', '新', '成', '遇', '愿', '光'];
const LOTS = [
    { lot: '大吉', lotText: '想做的事容易得到回应。' },
    { lot: '中吉', lotText: '适合慢慢推进计划。' },
    { lot: '小吉', lotText: '小惊喜会在日常里出现。' },
    { lot: '吉', lotText: '保持自己的节奏就好。' },
    { lot: '平', lotText: '适合休息和整理心情。' },
    { lot: '末吉', lotText: '先观察一下再做决定。' },
];

function fortuneHash(value: string): number {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return hash >>> 0;
}

export function getGroupDailyFortune(
    entries: GroupDailyFortune[] | undefined,
    date: string,
    actorId: string,
): GroupDailyFortune | undefined {
    return (entries ?? []).find(entry => entry.date === date && entry.actorId === actorId);
}

/** Create once per group, member and local day; deterministic values keep results stable across reloads. */
export function drawGroupDailyFortune(
    entries: GroupDailyFortune[] | undefined,
    input: { groupId: string; date: string; actorId: string; at: number },
): GroupDailyFortune[] {
    if (!input.groupId || !parseLocalDateKey(input.date) || !input.actorId || !Number.isFinite(input.at)) return entries ?? [];
    if (getGroupDailyFortune(entries, input.date, input.actorId)) return entries ?? [];
    const seed = fortuneHash(`${input.groupId}|${input.date}|${input.actorId}`);
    const lot = LOTS[seed % LOTS.length];
    const cutoff = addLocalDays(input.date, -30);
    const kept = (entries ?? []).filter(entry => entry && parseLocalDateKey(entry.date) && entry.date >= cutoff
        && typeof entry.actorId === 'string' && entry.actorId && Number.isFinite(entry.at));
    return [...kept, {
        date: input.date, actorId: input.actorId,
        luckyChar: LUCKY_CHARS[(seed >>> 8) % LUCKY_CHARS.length], lot: lot.lot, lotText: lot.lotText, at: input.at,
    }].sort((a, b) => a.at - b.at);
}

export function buildGroupFortuneNote(
    entries: GroupDailyFortune[] | undefined,
    people: Array<{ id: string; name: string }>,
    date = getLocalDateKey(),
): string {
    const records = (entries ?? []).filter(entry => entry.date === date && people.some(person => person.id === entry.actorId));
    if (!records.length) return '';
    const names = new Map(people.map(person => [person.id, person.name]));
    const lines = records.map(entry => `${names.get(entry.actorId)}：${entry.lot}，幸运字符「${entry.luckyChar}」`).join('；');
    return `\n【今日群抽签】\n${lines}\n这些只是群内的小娱乐记录，不是对现实结果的预测。\n`;
}
