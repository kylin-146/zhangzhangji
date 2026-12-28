import React, { useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import type { WeChatExperienceSettings } from '../../types';
import Switch from '../os/Switch';
import TokenImg from '../os/TokenImg';
import ChatOutputSettings from './ChatOutputSettings';
import { loadWeChatInteractionIcons, saveWeChatInteractionIcon, type WeChatInteractionBadgeId } from '../../utils/wechatInteraction';
import { putImageBlob } from '../../utils/blobRef';
import {
    loadWeChatExperienceGlobal, resolveWeChatExperienceSettings, saveWeChatExperienceGlobal,
    weChatExperiencePreset, type WeChatAutonomyKey, type WeChatSceneKey,
    type WeChatExperienceGlobal,
} from '../../utils/wechatExperienceSettings';
import { readRoleChatAutoSettings, saveRoleChatAutoCreateChat } from '../../features/roleChat/autoSettings';

type Tab = 'output' | 'scene' | 'autonomy' | 'interaction';
type SettingRow<T extends string> = { key: T; label: string; detail: string };
const SCENE_ROWS: SettingRow<WeChatSceneKey>[] = [
    { key: 'onlineAction', label: '线上模式动作描写', detail: '允许角色在线上聊天时少量描写动作、神态与内心戏。' },
    { key: 'npcLink', label: 'NPC / 角色联动', detail: '角色和已认识的人可以根据对话主动接话；受冷却限制。' },
    { key: 'privateToGroup', label: '私聊触发群聊', detail: '角色在有关联的群聊里延续私聊话题。' },
    { key: 'phoneFollowsChat', label: '手机消息跟着聊天走', detail: '查手机时显示当前角色的真实聊天消息。' },
    { key: 'offlineInvitation', label: '自动线下邀请', detail: '角色可以向你发起见面邀请，由你决定是否接受。' },
    { key: 'sendCard', label: '角色发名片', detail: '角色可以分享自己或认识的角色名片。' },
    { key: 'subtext', label: '角色潜台词', detail: '在气泡下展示角色本轮说话时的潜台词。' },
];
const UNAVAILABLE_AUTONOMY = new Set<WeChatAutonomyKey>(['socialCircle', 'momentsDm']);
const AUTONOMY_ROWS: SettingRow<WeChatAutonomyKey>[] = [
    { key: 'ownSchedule', label: '允许角色更改自己的日程', detail: '角色可修改自己日历中的计划。' },
    { key: 'userSchedule', label: '允许角色帮你改日程', detail: '角色可提出日程变更；你的日程仍由你确认。' },
    { key: 'videoCall', label: '允许角色主动打视频', detail: '角色发起邀请，你接听后进入视频通话。' },
    { key: 'emojiReaction', label: '允许角色贴 emoji 反应', detail: '角色可以对聊天里的消息贴表情反应。' },
    { key: 'forumPost', label: '允许角色发论坛帖', detail: '角色可在论坛发帖，关闭后会拒绝自动发帖。' },
    { key: 'innerVoice', label: '允许角色心声', detail: '显示角色主动表达的内心想法。' },
    { key: 'takeout', label: '允许角色帮我点外卖', detail: '角色可提出点餐意向，付款仍需你确认。' },
    { key: 'keyboardSensing', label: '键盘感知：反复删除', detail: '反复删改输入时，角色可以留意到犹豫；有冷却。' },
    { key: 'socialCircle', label: '角色社交圈', detail: '允许角色维系已有关系并扩展自己的社交圈。' },
    { key: 'musicShare', label: '主动分享歌 / 邀请一起听', detail: '角色可以发歌或邀请你一起听。' },
    { key: 'momentsDm', label: '刷到朋友圈私聊你', detail: '角色看到你的朋友圈后可以私聊回应。' },
    { key: 'blockPlayer', label: '允许角色拉黑我', detail: '角色可以暂时拉黑你，聊天会显示关系状态。' },
    { key: 'lockConversation', label: '允许角色锁我和别人的聊天', detail: '角色可对有权限的会话发起锁定。' },
];
const BADGE_ROWS: SettingRow<WeChatInteractionBadgeId>[] = [
    { key: 'fire', label: '火花', detail: '连续聊天满 1 天显示。' },
    { key: 'bigFire', label: '大火花', detail: '连续聊天满 7 天显示。' },
    { key: 'hot', label: '聊得火热', detail: '当天双方聊天达到消息阈值时显示。' },
    { key: 'boat', label: '友谊的小船', detail: '连续聊天满 30 天显示。' },
    { key: 'ship', label: '友谊的巨轮', detail: '连续聊天满 60 天显示。' },
    { key: 'bond', label: '羁绊空间', detail: '连续聊天满 100 天显示。' },
];

function SettingToggle({ label, detail, checked, onChange, disabled }: {
    label: string; detail: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean;
}) {
    return <div className="flex min-h-16 items-center justify-between gap-4 border-b border-slate-100 px-3 py-3 last:border-b-0">
        <label htmlFor={`wechat-experience-${label}`} className="min-w-0 flex-1 cursor-pointer text-sm font-medium leading-snug text-slate-800">
            {label}<span className="mt-1 block text-xs font-normal leading-relaxed text-slate-500">{detail}</span>
        </label>
        <Switch size="sm" id={`wechat-experience-${label}`} aria-label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </div>;
}

export default function WeChatExperienceSettingsPanel({ characterId }: { characterId: string }) {
    const { characters, updateCharacter } = useOS();
    const character = characters.find(item => item.id === characterId);
    const [tab, setTab] = useState<Tab>('output');
    const [global, setGlobal] = useState<WeChatExperienceGlobal | null>(null);
    const [autoCreate, setAutoCreate] = useState(true);
    const [icons, setIcons] = useState<Partial<Record<WeChatInteractionBadgeId, string>>>({});
    const [notice, setNotice] = useState('');
    useEffect(() => {
        let active = true;
        void loadWeChatExperienceGlobal().then(value => { if (active) setGlobal(value); }).catch(() => setNotice('全局设置读取失败，请稍后重试'));
        void readRoleChatAutoSettings().then(value => { if (active) setAutoCreate(value.autoCreateChat); }).catch(() => setNotice('角色私聊设置读取失败，请稍后重试'));
        void loadWeChatInteractionIcons(characterId).then(value => { if (active) setIcons(value); }).catch(() => {});
        return () => { active = false; };
    }, [characterId]);
    if (!character) return <p className="text-sm text-slate-600">当前角色不存在。</p>;
    const settings = resolveWeChatExperienceSettings(character.wechatExperienceSettings);
    const patchSection = <K extends keyof WeChatExperienceSettings>(section: K, patch: Partial<NonNullable<WeChatExperienceSettings[K]>>) => {
        updateCharacter(characterId, previous => {
            const old = resolveWeChatExperienceSettings(previous.wechatExperienceSettings);
            return { wechatExperienceSettings: { ...old, [section]: { ...old[section], ...patch } } };
        });
        setNotice('已保存到当前角色');
    };
    const updateGlobal = async (patch: Partial<Omit<WeChatExperienceGlobal, 'relationship'>> & { relationship?: Partial<WeChatExperienceGlobal['relationship']> }) => {
        if (!global) return;
        const next = { ...global, ...patch, relationship: { ...global.relationship, ...patch.relationship } };
        try { await saveWeChatExperienceGlobal(next); setGlobal(next); setNotice('全局默认已保存'); }
        catch { setNotice('保存失败，请重试'); }
    };
    const applyPreset = (preset: 'standard' | 'active' | 'quiet') => {
        updateCharacter(characterId, { wechatExperienceSettings: weChatExperiencePreset(preset) });
        setNotice(preset === 'standard' ? '已恢复当前角色默认设置' : preset === 'active' ? '已应用活跃预设' : '已应用安静预设');
    };
    const replaceIcon = async (id: WeChatInteractionBadgeId, file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
            setNotice('图标需要是 2MB 以内的图片');
            return;
        }
        try {
            const token = await putImageBlob(file);
            await saveWeChatInteractionIcon(characterId, id, token);
            setIcons(current => ({ ...current, [id]: token }));
            setNotice('互动标识图标已更新');
        } catch { setNotice('图标保存失败，请重试'); }
    };
    const resetIcon = async (id: WeChatInteractionBadgeId) => {
        try {
            await saveWeChatInteractionIcon(characterId, id, null);
            setIcons(current => { const next = { ...current }; delete next[id]; return next; });
            setNotice('已恢复默认图标');
        } catch { setNotice('图标保存失败，请重试'); }
    };
    const tabs: Array<{ key: Tab; title: string }> = [
        { key: 'output', title: '输出设定' }, { key: 'scene', title: '场景与玩法' },
        { key: 'autonomy', title: '角色自主行为' }, { key: 'interaction', title: '互动标识' },
    ];
    return <div className="space-y-4" data-wechat-experience-settings>
        <div className="rounded-2xl bg-slate-50 p-3">
            <p className="text-sm font-semibold text-slate-800">{character.name} 的微信设置</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">以下角色设置只影响当前角色。频率档位在「角色私聊 → 频率」中按两个角色分别设置。</p>
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => applyPreset('standard')} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700">恢复默认</button>
                <button type="button" onClick={() => applyPreset('active')} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700">活跃预设</button>
                <button type="button" onClick={() => applyPreset('quiet')} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700">安静预设</button>
            </div>
        </div>
        <div role="tablist" aria-label="微信玩法设置分类" className="grid grid-cols-2 gap-2">
            {tabs.map(item => <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => setTab(item.key)} className={`min-h-12 rounded-xl px-2 text-xs font-semibold ${tab === item.key ? 'bg-primary text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>{item.title}</button>)}
        </div>
        {notice && <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">{notice}</p>}
        <div role="tabpanel" className="rounded-2xl border border-slate-200 bg-white">
            {tab === 'output' && <div className="p-2"><ChatOutputSettings characterId={characterId} /></div>}
            {tab === 'scene' && <>
                {SCENE_ROWS.slice(0, 2).map(row => <SettingToggle key={row.key} label={row.label} detail={row.detail} checked={settings.scene[row.key]} onChange={value => patchSection('scene', { [row.key]: value })} />)}
                <SettingToggle label="自动开启角色私聊" detail="控制是否为尚未建立会话的角色对自动创建私聊；频率仍按角色对设置。" checked={autoCreate} onChange={value => { void saveRoleChatAutoCreateChat(value).then(() => { setAutoCreate(value); setNotice('自动私聊设置已保存'); }).catch(() => setNotice('保存失败，请重试')); }} />
                <div className="border-b border-slate-100 px-3 py-3"><label htmlFor="wechat-npc-mode" className="text-sm font-medium text-slate-800">NPC 消息模式</label><p className="my-1 text-xs text-slate-500">群聊中 NPC 合并请求或单独请求。</p><select id="wechat-npc-mode" value={settings.scene.npcMode} onChange={event => patchSection('scene', { npcMode: event.target.value === 'independent' ? 'independent' : 'merged' })} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="merged">合并（省请求）</option><option value="independent">独立（更真实）</option></select></div>
                {SCENE_ROWS.slice(2).map(row => <SettingToggle key={row.key} label={row.label} detail={row.detail} checked={settings.scene[row.key]} onChange={value => patchSection('scene', { [row.key]: value })} />)}
            </>}
            {tab === 'autonomy' && AUTONOMY_ROWS.map(row => <SettingToggle key={row.key} label={row.label} detail={UNAVAILABLE_AUTONOMY.has(row.key) ? `${row.detail}（当前版本暂未接入，开关暂不可用）` : row.detail} checked={settings.autonomy[row.key]} disabled={UNAVAILABLE_AUTONOMY.has(row.key)} onChange={value => patchSection('autonomy', { [row.key]: value })} />)}
            {tab === 'interaction' && <>
                <SettingToggle label="开启续火花与互动标识" detail="统计当前角色与玩家连续互动日和当日双向消息；关闭后只隐藏标识。" checked={settings.interaction.enabled} onChange={value => patchSection('interaction', { enabled: value })} />
                {BADGE_ROWS.map(row => <SettingToggle key={row.key} label={row.label} detail={row.detail} checked={settings.interaction[row.key]} disabled={!settings.interaction.enabled} onChange={value => patchSection('interaction', { [row.key]: value })} />)}
                {settings.interaction.enabled && <div className="border-t border-slate-100 px-3 py-3">
                    <p className="text-xs font-medium text-slate-700">互动标识图标</p>
                    <p className="mt-1 text-xs text-slate-500">可换成自己的图片，只保存在本机。</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                        {BADGE_ROWS.map(row => <div key={row.key} className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 p-2">
                            {icons[row.key] ? <TokenImg value={icons[row.key]} className="h-8 w-8 shrink-0 rounded object-contain" alt="" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-orange-50 text-orange-600">✦</span>}
                            <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{row.label}</span>
                            <label className="shrink-0 cursor-pointer rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-medium text-slate-700">
                                换图<input type="file" accept="image/*" className="sr-only" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void replaceIcon(row.key, file); }} />
                            </label>
                            {icons[row.key] && <button type="button" onClick={() => void resetIcon(row.key)} className="shrink-0 text-[11px] text-slate-500">恢复</button>}
                        </div>)}
                    </div>
                </div>}
                <SettingToggle label="允许角色知道互动标识" detail="开启后可以将当前互动进度提供给角色；默认不影响角色回复。" checked={settings.interaction.roleAware} onChange={value => patchSection('interaction', { roleAware: value })} />
                <div className="border-t border-slate-100 px-3 py-3 text-xs text-slate-600">互动标识的连续天数由实际聊天记录计算，现有聊天不会清空。</div>
            </>}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white">
            <p className="px-3 pt-3 text-sm font-semibold text-slate-800">好友与会话权限</p>
            <SettingToggle label="先加好友才能聊（本对话）" detail="开启后非好友需要先申请好友。旧联系人按已加好友保留。" checked={settings.relationship.friendGate} onChange={value => patchSection('relationship', { friendGate: value })} />
            <SettingToggle label="新对话默认先加好友" detail="只影响以后新建的角色对话，不修改已有关系。" checked={global?.relationship.newChatsRequireFriend ?? false} disabled={!global} onChange={value => void updateGlobal({ relationship: { newChatsRequireFriend: value } })} />
            <SettingToggle label="允许角色拉黑我" detail="允许角色自主改变自己与玩家的微信关系。" checked={settings.relationship.allowBlock} onChange={value => patchSection('relationship', { allowBlock: value })} />
            <SettingToggle label="允许角色锁定聊天" detail="角色自主上锁时，聊天会显示锁定状态。" checked={settings.relationship.allowLock} onChange={value => patchSection('relationship', { allowLock: value })} />
        </div>
    </div>;
}
