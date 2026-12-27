import React from 'react';
import { useOS } from '../../context/OSContext';
import Switch from '../os/Switch';
import { resolveWeChatChatSettings } from '../../utils/wechatChatSettings';

/** 聊天设置 → 输出设定。只影响当前角色的微信私聊输出与显示节奏。 */
export default function ChatOutputSettings({ characterId }: { characterId: string }) {
    const { characters, updateCharacter } = useOS();
    const character = characters.find(item => item.id === characterId);
    if (!character) return <p className="text-xs text-slate-400">当前角色不存在。</p>;
    const settings = resolveWeChatChatSettings(character.wechatChatSettings);
    const update = (patch: Partial<ReturnType<typeof resolveWeChatChatSettings>>) => {
        updateCharacter(characterId, previous => ({
            wechatChatSettings: { ...resolveWeChatChatSettings(previous.wechatChatSettings), ...patch },
        }));
    };

    const row = (label: string, description: string, control: React.ReactNode) => (
        <div className="border-t border-slate-100 py-3 first:border-t-0 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-700">{label}</div>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{description}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">{control}</div>
            </div>
        </div>
    );

    return <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
        {row('最少回复句子', '限制 AI 每次回复至少包含的句子数；关闭时不限制。',
            <Switch size="sm" aria-label="最少回复句子" checked={settings.minReplySentencesEnabled} onChange={next => update({ minReplySentencesEnabled: next })} />)}
        {settings.minReplySentencesEnabled && <label className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 text-xs text-slate-600">
            <span>至少几句</span>
            <input type="number" min={1} max={30} value={settings.minReplySentences} onChange={event => {
                const min = Math.min(30, Math.max(1, Math.round(Number(event.target.value) || 1)));
                update({ minReplySentences: min, ...(settings.maxReplySentencesEnabled ? { maxReplySentences: Math.max(min, settings.maxReplySentences) } : {}) });
            }} className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-right" />
        </label>}
        {row('最多回复句子', '限制 AI 每次回复最多包含的句子数；提高会让回复更长。',
            <Switch size="sm" aria-label="最多回复句子" checked={settings.maxReplySentencesEnabled} onChange={next => update({ maxReplySentencesEnabled: next, ...(next ? { maxReplySentences: Math.max(settings.minReplySentencesEnabled ? settings.minReplySentences : 1, settings.maxReplySentences) } : {}) })} />)}
        {settings.maxReplySentencesEnabled && <label className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 text-xs text-slate-600">
            <span>最多几句</span>
            <input type="number" min={1} max={30} value={settings.maxReplySentences} onChange={event => {
                const max = Math.min(30, Math.max(settings.minReplySentencesEnabled ? settings.minReplySentences : 1, Math.round(Number(event.target.value) || 1)));
                update({ maxReplySentences: max });
            }} className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-right" />
        </label>}
        {row('消息一次全部发出', '开启后，多条回复生成完一起出现，不再逐条停顿。', 
            <Switch size="sm" aria-label="消息一次全部发出" checked={settings.sendAllAtOnce} onChange={next => update({ sendAllAtOnce: next })} />)}
        {row('自定义打字速度', '开启后可调节逐条回复的显示节奏；关闭时使用默认速度。',
            <Switch size="sm" aria-label="自定义打字速度" checked={settings.typingSpeedCustom} onChange={next => update({ typingSpeedCustom: next })} />)}
        {settings.typingSpeedCustom && <label className="mb-3 block rounded-xl bg-white px-3 py-2 text-xs text-slate-600">
            <div className="flex items-center justify-between"><span>打字速度</span><span className="font-bold text-slate-700">{settings.typingSpeedScale.toFixed(1)}x</span></div>
            <input type="range" min={0.5} max={2} step={0.1} value={settings.typingSpeedScale} onChange={event => update({ typingSpeedScale: Number(event.target.value) })} className="mt-2 w-full accent-[#07c160]" />
            <div className="flex justify-between text-[10px] text-slate-400"><span>快</span><span>慢</span></div>
        </label>}
        {row('延迟自动回复', '自动回复已开启时，发送后等待多少秒再让角色回复。',
            <label className="flex items-center gap-1 text-xs text-slate-500">
                <input type="number" min={0} max={120} value={settings.autoReplyDelaySeconds} onChange={event => update({ autoReplyDelaySeconds: Math.min(120, Math.max(0, Math.round(Number(event.target.value) || 0))) })} className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right" />
                秒
            </label>)}
    </div>;
}
