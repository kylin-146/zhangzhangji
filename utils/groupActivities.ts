import type { GroupCheckIn } from '../types';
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
