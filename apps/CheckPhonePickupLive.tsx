import React, { useEffect, useRef, useState } from 'react';
import {
    BookOpenText, ChatCircleDots, Compass, Eye, ImagesSquare, MusicNotes, Notebook, Sparkle, SpinnerGap, X,
} from '@phosphor-icons/react';
import type { CharacterProfile, PhoneContact, PhoneEvidence } from '../types';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { extractJson } from '../utils/safeApi';
import TokenImg from '../components/os/TokenImg';
import { applyCheckPhoneAction, pickupEventToAction, type CheckPhoneApp } from '../utils/checkPhoneEffects';

type EventKind = 'chat' | 'social' | 'diary' | 'gallery' | 'music' | 'inner' | 'note' | 'other';
type PickupEvent = {
    kind: EventKind;
    app: string;
    title: string;
    content: string;
    thought?: string;
    withName?: string;
    /** true 表示这个瞬间留下了真实内容（发帖/发消息/写日记/加任务），需要落库。 */
    write?: boolean;
    effectStatus?: 'pending' | 'committed' | 'failed' | 'readonly';
    effectMessage?: string;
};
type Status = 'loading' | 'playing' | 'fallback';

type Props = {
    targetChar: CharacterProfile;
    records: PhoneEvidence[];
    socialRecords: PhoneEvidence[];
    contacts: PhoneContact[];
    lastInner?: string;
    userName?: string;
    apiConfigured: boolean;
    callLLM: (prompt: string, temperature?: number, withCharacter?: boolean, purpose?: string) => Promise<string>;
    onOpenAction?: (app: CheckPhoneApp) => void;
};

const kindMeta: Record<EventKind, { app: string; Icon: React.ComponentType<any> }> = {
    chat: { app: '微聊', Icon: ChatCircleDots },
    social: { app: '朋友圈', Icon: Compass },
    diary: { app: '日记', Icon: BookOpenText },
    gallery: { app: '相册', Icon: ImagesSquare },
    music: { app: '音乐', Icon: MusicNotes },
    inner: { app: '内心', Icon: Sparkle },
    note: { app: '备忘录', Icon: Notebook },
    other: { app: '手机', Icon: Sparkle },
};

const textOf = (value: unknown): string => {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join(' / ');
    return value && typeof value === 'object' ? textOf((value as Record<string, unknown>).text ?? (value as Record<string, unknown>).content ?? '') : '';
};

const normalizeKind = (value: unknown): EventKind => {
    const kind = textOf(value).toLowerCase();
    if (kind === 'chat' || kind === 'message' || kind === 'messageing') return 'chat';
    if (kind === 'social' || kind === 'moment' || kind === 'moments' || kind === 'post') return 'social';
    if (kind === 'diary' || kind === 'journal') return 'diary';
    if (kind === 'gallery' || kind === 'photo' || kind === 'album') return 'gallery';
    if (kind === 'music' || kind === 'song') return 'music';
    if (kind === 'inner' || kind === 'thought' || kind === 'mind') return 'inner';
    if (kind === 'note' || kind === 'memo' || kind === 'task') return 'note';
    return 'other';
};

const parseEvents = (raw: string): PickupEvent[] => {
    const parsed = extractJson(raw);
    const rows = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).events)
            ? (parsed as Record<string, unknown>).events
            : [];
    if (!Array.isArray(rows)) return [];
    const events: PickupEvent[] = [];
    for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const value = row as Record<string, unknown>;
        const content = textOf(value.content ?? value.text ?? value.detail);
        const title = textOf(value.title ?? value.action);
        if (!content && !title) continue;
        const kind = normalizeKind(value.kind);
        events.push({
            kind,
            app: textOf(value.app) || kindMeta[kind].app,
            title: title || `正在看${kindMeta[kind].app}`,
            content: content || title,
            thought: textOf(value.thought ?? value.inner),
            withName: textOf(value.withName ?? value.to),
            write: value.write === true,
        });
        if (events.length >= 5) break;
    }
    return events;
};

const fallbackEvents = (records: PhoneEvidence[], socialRecords: PhoneEvidence[], lastInner?: string): PickupEvent[] => {
    const events: PickupEvent[] = [];
    const all = [...records].filter(record => record.title || record.detail).sort((a, b) => b.timestamp - a.timestamp);
    const latestSocial = [...socialRecords].sort((a, b) => b.timestamp - a.timestamp)[0];
    const latestChat = all.find(record => record.type === 'chat');
    const latestDiaryLike = all.find(record => record.type !== 'chat' && record.type !== 'social' && record.type !== 'order' && record.type !== 'delivery' && record.type !== 'call');
    if (latestChat) {
        const lines = latestChat.detail.split(/\n+/).filter(Boolean);
        events.push({ kind: 'chat', app: '微聊', title: `和${latestChat.title}的聊天`, content: lines[lines.length - 1] || latestChat.detail, thought: lastInner || '' });
    }
    if (latestSocial) {
        events.push({ kind: 'social', app: '朋友圈', title: latestSocial.title || '发了一条动态', content: latestSocial.detail, thought: lastInner || '' });
    }
    if (latestDiaryLike) {
        events.push({ kind: 'diary', app: '日记', title: latestDiaryLike.title, content: latestDiaryLike.detail, thought: lastInner || '' });
    }
    if (lastInner) {
        events.push({ kind: 'inner', app: '内心', title: '此刻心里', content: lastInner, thought: '' });
    }
    if (!events.length) {
        events.push({ kind: 'inner', app: '内心', title: '手机屏幕亮着', content: 'TA 没有发消息，也没有发动态，只是盯着屏幕看了一会儿。', thought: '……' });
    }
    return events.slice(0, 5);
};

const buildPrompt = (targetChar: CharacterProfile, records: PhoneEvidence[], contacts: PhoneContact[], lastInner: string, userName: string) => {
    const recent = [...records].sort((a, b) => b.timestamp - a.timestamp).slice(0, 8)
        .map(record => `- ${record.type}｜${record.title}｜${(record.detail || '').replace(/\s+/g, ' ').slice(0, 160)}`)
        .join('\n') || '（手机里暂时没有新的记录）';
    const contactNames = contacts.filter(contact => contact.name).slice(0, 10).map(contact => contact.name).join('、') || '（没有通讯录）';
    return `
你是「${targetChar.name}」。此刻你正拿着自己的手机，完全不知道「${userName}」在偷看你的手机。
请根据你的性格、你和${userName}的关系、你的近期状态，写 4~6 个你此刻正在手机上发生的瞬间。你要像真的在用手机：可能是在微聊里和别人说话、发一条朋友圈/小红书、写日记、翻相册、听歌，或者心里忽然冒出某种念头。不要写“我注意到有人在看”“我看向${userName}”之类，你并没有发现。

你手机里最近的记录（供参考，可继续延续，也可写新的动作）：
${recent}
你最近没发出去的心事：${lastInner || '（没有）'}
你通讯录里可能有这些联系人：${contactNames}

请只输出 JSON 数组，不要代码块、不要解释、不要额外文字。每一项格式：
{ "kind": "chat|social|diary|gallery|music|inner|note", "app": "微聊|朋友圈|小红书|日记|相册|音乐|备忘录|内心", "title": "这一秒在做什么（不超过24字）", "content": "具体内容/发出的句子/正文（不超过80字）", "thought": "你心里同时冒出的、没说出口的话（不超过50字，可省略）", "write": false, "withName": "聊天对象（仅微聊时填写）" }
如果这个瞬间会真实留下内容，例如发出消息、发朋友圈、发小红书、写日记、添加备忘，必须把 write 设为 true；如果只是查看、听歌、翻相册或心里想想，write 设为 false。发社交媒体时把 app 写明是“朋友圈”还是“小红书”。
要具体、有画面感，符合你的人设；最多 5 项，按发生顺序。`;
};

const CheckPhonePickupLive: React.FC<Props> = ({
    targetChar, records, socialRecords, contacts, lastInner, userName, apiConfigured, callLLM, onOpenAction,
}) => {
    const [open, setOpen] = useState(true);
    const [events, setEvents] = useState<PickupEvent[]>([]);
    const [visibleCount, setVisibleCount] = useState(0);
    const [status, setStatus] = useState<Status>('loading');
    const [fallbackReason, setFallbackReason] = useState('');
    const [attempt, setAttempt] = useState(0);
    // 偷看层是一层浮窗：返回先收起它，收完再交给查手机外壳退回角色选择。
    useLocalBackHandler(() => {
        if (!open) return false;
        setOpen(false);
        return true;
    }, 55, open);
    const callLLMRef = useRef(callLLM);
    callLLMRef.current = callLLM;
    const dataRef = useRef({ records, socialRecords, contacts, lastInner, userName });
    dataRef.current = { records, socialRecords, contacts, lastInner, userName };

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            setStatus('loading'); setEvents([]); setVisibleCount(0); setFallbackReason('');
            if (!apiConfigured) {
                const fallback = fallbackEvents(dataRef.current.records, dataRef.current.socialRecords, dataRef.current.lastInner);
                if (cancelled) return;
                setEvents(fallback); setVisibleCount(fallback.length); setStatus('fallback');
                setFallbackReason('查手机 API 还没接通，只能看到 TA 手机里留下的最近动态。');
                return;
            }
            try {
                const prompt = buildPrompt(targetChar, dataRef.current.records, dataRef.current.contacts, dataRef.current.lastInner || '', dataRef.current.userName || '用户');
                const raw = await callLLMRef.current(prompt, 0.9, true, '捡手机');
                if (cancelled) return;
                const generated = parseEvents(raw);
                if (!generated.length) {
                    const fallback = fallbackEvents(dataRef.current.records, dataRef.current.socialRecords, dataRef.current.lastInner);
                    setEvents(fallback); setVisibleCount(fallback.length); setStatus('fallback');
                    setFallbackReason('AI 这次没有写出动态，只能看到 TA 手机里留下的最近记录。');
                    return;
                }
                const sessionId = `pickup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
                const actions = generated.map((event, index) => pickupEventToAction(event, targetChar.id, sessionId, index));
                const prepared: PickupEvent[] = generated.map((event, index) => ({
                    ...event,
                    effectStatus: event.write ? (actions[index] ? 'pending' : 'readonly') : 'readonly',
                    effectMessage: event.write && !actions[index] ? '这个瞬间只展示，没有写入手机。' : '',
                }));
                setEvents(prepared);
                setStatus('playing');
                for (let index = 0; index < prepared.length; index++) {
                    if (cancelled) return;
                    const action = actions[index];
                    if (!action) continue;
                    const result = await applyCheckPhoneAction(action, { actorChar: targetChar });
                    if (cancelled) return;
                    setEvents(current => current.map((event, eventIndex) => eventIndex === index
                        ? { ...event, effectStatus: result.ok ? 'committed' : 'failed', effectMessage: result.message }
                        : event));
                }
            } catch {
                if (cancelled) return;
                const fallback = fallbackEvents(dataRef.current.records, dataRef.current.socialRecords, dataRef.current.lastInner);
                setEvents(fallback); setVisibleCount(fallback.length); setStatus('fallback');
                setFallbackReason('AI 暂时没接通，只能看到 TA 手机里留下的最近动态。');
            }
        };
        void run();
        return () => { cancelled = true; };
    }, [attempt, targetChar.id, apiConfigured]);

    useEffect(() => {
        if (status !== 'playing' || events.length === 0) return;
        setVisibleCount(0);
        const timers = events.map((_, index) => window.setTimeout(() => {
            setVisibleCount(count => Math.max(count, index + 1));
        }, 500 + index * 1050));
        return () => timers.forEach(timer => window.clearTimeout(timer));
        // 只按事件数量启动一次揭晓；写入状态更新不能把已显示的卡片重置回第一张。
    }, [status, events.length]);

    const bodyRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open || !bodyRef.current) return;
        const node = bodyRef.current;
        const timer = window.setTimeout(() => { node.scrollTop = node.scrollHeight; }, 80);
        return () => window.clearTimeout(timer);
    }, [open, visibleCount]);

    return (
        <div className="pointer-events-none absolute inset-0 z-[58]" data-checkphone-pickup-live="true">
            {!open && (
                <button type="button" aria-label="偷看 TA 用手机" onClick={() => setOpen(true)}
                    className="pointer-events-auto absolute left-1/2 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border border-white/15 bg-black/35 text-white/85 shadow-[0_4px_16px_rgba(0,0,0,.3)] backdrop-blur-md active:scale-90"
                    style={{ top: 'calc(var(--chrome-top) + 18px)' }}>
                    <Eye size={18} weight="fill" />
                </button>
            )}
            {open && (
                <div className="pointer-events-auto absolute inset-0 flex flex-col justify-end">
                    <button type="button" aria-label="收起偷看" onClick={() => setOpen(false)} className="absolute inset-0 cursor-default bg-black/35" />
                    <section className="relative max-h-[78%] overflow-hidden rounded-t-[32px] border-t border-white/10 bg-[#17181e] text-white shadow-[0_-20px_60px_rgba(0,0,0,.5)]">
                        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-white/20" />
                        <div className="flex items-center gap-3 px-4 pb-3 pt-2">
                            {targetChar.avatar
                                ? <TokenImg value={targetChar.avatar} alt="" className="h-11 w-11 rounded-[14px] object-cover" />
                                : <div className="grid h-11 w-11 place-items-center rounded-[14px] bg-white/10 text-base">{targetChar.name.slice(0, 1)}</div>}
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 text-[15px] font-semibold">
                                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-300" /> TA 正在用手机
                                </div>
                                <div className="mt-0.5 text-[11px] text-white/40">捡手机 · TA 不知道你在看</div>
                            </div>
                            <button type="button" aria-label="收起" onClick={() => setOpen(false)} className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-white/60 active:scale-90">
                                <X size={17} />
                            </button>
                        </div>
                        <div ref={bodyRef} className="max-h-[calc(78vh-96px)] overflow-y-auto px-4 pb-8 no-scrollbar overscroll-contain" style={{ paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}>
                            {status === 'loading' && (
                                <div className="flex flex-col items-center py-10 text-center">
                                    <SpinnerGap size={24} className="animate-spin text-rose-200/80" />
                                    <div className="mt-2 text-[12px] text-white/50">TA 正在手机上忙着…</div>
                                </div>
                            )}
                            {status === 'fallback' && fallbackReason && (
                                <div className="mb-3 rounded-2xl border border-white/[0.07] bg-white/[0.035] px-3.5 py-2.5 text-[11px] leading-relaxed text-white/40">
                                    {fallbackReason}
                                    {attempt === 0 && (
                                        <button type="button" onClick={() => { setAttempt(value => value + 1); setOpen(true); }}
                                            className="ml-2 text-rose-200/70 underline underline-offset-2">再偷看一次</button>
                                    )}
                                </div>
                            )}
                            {status !== 'loading' && events.slice(0, visibleCount).map((event, index) => {
                                const meta = kindMeta[event.kind];
                                const Icon = meta.Icon;
                                const targetApp: CheckPhoneApp | null = event.kind === 'chat' ? 'chat'
                                    : event.kind === 'social' ? (/小红书|red|rednote|xhs/i.test(event.app) ? 'xhs' : 'moments')
                                        : event.kind === 'diary' ? 'diary' : event.kind === 'note' ? 'task' : null;
                                return (
                                    <article key={`${event.title}-${index}`} className="animate-fade-in border-b border-white/[0.055] py-3.5 last:border-0" data-pickup-event={event.kind}>
                                        <div className="flex items-center gap-2">
                                            <span className="grid h-7 w-7 place-items-center rounded-[9px] bg-white/[0.07] text-rose-200/85"><Icon size={16} weight="fill" /></span>
                                            <span className="text-[11px] font-medium tracking-wide text-rose-200/70">{event.app || meta.app}</span>
                                            <span className="ml-auto text-[10px] text-white/25">刚刚</span>
                                        </div>
                                        <div className="mt-2 text-[13px] font-medium text-white/90">{event.title}</div>
                                        <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-6 text-white/65">{event.content}</p>
                                        {event.thought && (
                                            <div className="mt-2.5 rounded-[18px] bg-[#25212b] px-3 py-2.5 text-[12px] leading-5 text-white/55">
                                                <span className="mr-1 text-[10px] text-rose-200/55">心里想</span>{event.thought}
                                            </div>
                                        )}
                                        {event.effectStatus && event.effectStatus !== 'readonly' && (
                                            <div className={`mt-2 rounded-[16px] px-3 py-2 text-[11px] leading-4 ${
                                                event.effectStatus === 'failed' ? 'bg-rose-400/10 text-rose-200/80'
                                                    : event.effectStatus === 'committed' ? 'bg-emerald-400/10 text-emerald-200/80'
                                                        : 'bg-white/[0.035] text-white/40'
                                            }`}>
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="min-w-0 flex-1">{event.effectStatus === 'pending' ? '正在同步到手机…' : event.effectStatus === 'committed' ? `已同步：${event.effectMessage || '写入完成'}` : `写入失败：${event.effectMessage || '请稍后重试'}`}</span>
                                                    {event.effectStatus === 'committed' && targetApp && onOpenAction && (
                                                        <button type="button" onClick={() => onOpenAction(targetApp)}
                                                            className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/80 active:scale-95">去查看</button>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </article>
                                );
                            })}
                            {status !== 'loading' && visibleCount >= events.length && events.length > 0 && (
                                <div className="pt-3 text-center text-[11px] text-white/25">TA 还没发现你。</div>
                            )}
                            {status === 'loading' && <div className="h-2" />}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
};

export default CheckPhonePickupLive;
