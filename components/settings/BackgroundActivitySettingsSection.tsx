import React, { useState } from 'react';
import { useOS } from '../../context/OSContext';
import Switch from '../os/Switch';
import { DB } from '../../utils/db';
import {
    DEFAULT_ROLE_ACTIVITY_SETTINGS,
    loadRoleActivitySettings,
    minutesToTimeInput,
    saveRoleActivitySettings,
    timeInputToMinutes,
    type RoleActivitySettings,
} from '../../utils/roleActivitySettings';
import { isLocalProactiveMessage } from '../../utils/proactiveMessage';
import { previewLocalProactiveMessage, type LocalProactiveMessageDeps } from '../../utils/proactiveMessageRunner';

const INTERVALS = [15, 30, 60, 120, 180];

/** 设置 → 角色消息 → 后台活动：管全局节奏、勿扰、离开弹出、封面、提示与随机抽人。 */
export default function BackgroundActivitySettingsSection() {
    const { characters, apiConfig, userProfile, groups, realtimeConfig } = useOS();
    const [settings, setSettings] = useState<RoleActivitySettings>(loadRoleActivitySettings);
    const [previewing, setPreviewing] = useState(false);
    const [previewNotice, setPreviewNotice] = useState('');
    const [historyOpen, setHistoryOpen] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [history, setHistory] = useState<{ id: number; name: string; timestamp: number; content: string }[] | null>(null);

    const update = (patch: Partial<RoleActivitySettings>) => {
        setSettings(previous => saveRoleActivitySettings({ ...previous, ...patch }));
    };
    const deps = (): LocalProactiveMessageDeps => ({
        getCharacters: () => characters,
        getApiConfig: () => apiConfig,
        getUserProfile: () => userProfile,
        getGroups: () => groups,
        getRealtimeConfig: () => realtimeConfig,
        isBusyWith: () => false,
    });
    const tryNow = async () => {
        const target = characters.find(character => !character.isNpc && character.proactiveMessage);
        if (!target) { setPreviewNotice('先在「主动消息」里添加一个角色，再立即试看。'); return; }
        setPreviewing(true);
        setPreviewNotice('');
        try {
            const ok = await previewLocalProactiveMessage(target.id, deps());
            setPreviewNotice(ok ? `已让${target.name}发来一条主动消息，去私聊看看。` : '这次没有生成出内容，请检查对话 API 和角色设置。');
        } finally { setPreviewing(false); }
    };
    const toggleHistory = async () => {
        if (historyOpen) { setHistoryOpen(false); return; }
        setHistoryOpen(true);
        if (history) return;
        setHistoryLoading(true);
        try {
            const rows: { id: number; name: string; timestamp: number; content: string }[] = [];
            for (const character of characters) {
                if (character.isNpc) continue;
                const messages = await DB.getRecentMessagesByCharId(character.id, 50, true);
                for (const message of messages) {
                    if (!isLocalProactiveMessage(message)) continue;
                    rows.push({ id: message.id, name: character.name, timestamp: message.timestamp, content: String(message.content || '') });
                }
            }
            rows.sort((a, b) => b.timestamp - a.timestamp);
            setHistory(rows.slice(0, 30));
        } finally { setHistoryLoading(false); }
    };

    return <>
        <section aria-label="后台活动">
            <h3 className="settings-ios-subtitle">后台活动</h3>
            <div className="settings-activity-card">
                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">开启后台活动</div>
                        <p className="settings-activity-hint">关闭后不再自动让角色主动来找你，已保存的配置保留。</p>
                    </div>
                    <Switch size="sm" aria-label="开启后台活动" checked={settings.enabled} onChange={enabled => update({ enabled })} />
                </div>

                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">检测间隔</div>
                        <p className="settings-activity-hint">多久看一次哪些角色到了主动来找你的时间。</p>
                    </div>
                    <label className="settings-activity-value">
                        <select aria-label="检测间隔" value={settings.checkIntervalMinutes}
                            onChange={event => update({ checkIntervalMinutes: Number(event.target.value) })}>
                            {INTERVALS.map(value => <option key={value} value={value}>{value}</option>)}
                        </select>
                        <span>分钟</span>
                    </label>
                </div>

                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">离开够久就自动弹出</div>
                        <p className="settings-activity-hint">你离开够久后，不等角色自己的固定间隔，回来时主动来找你。</p>
                    </div>
                    <Switch size="sm" aria-label="离开够久就自动弹出" checked={settings.awayPopupEnabled}
                        onChange={awayPopupEnabled => update({ awayPopupEnabled })} />
                </div>
                {settings.awayPopupEnabled && <label className="settings-activity-row settings-activity-row-input">
                    <span className="settings-activity-label">离开多久才算（分钟）</span>
                    <input type="number" aria-label="离开多久才算（分钟）" min={10} max={1440}
                        value={settings.awayThresholdMinutes}
                        onChange={event => update({ awayThresholdMinutes: Math.max(10, Math.min(1440, Math.round(Number(event.target.value) || 120))) })} />
                </label>}

                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">勿扰时间</div>
                        <p className="settings-activity-hint">这段时间不自动生成主动消息；手动发消息和正常回复不受影响。</p>
                    </div>
                    <Switch size="sm" aria-label="勿扰时间" checked={settings.quietHoursEnabled}
                        onChange={quietHoursEnabled => update({ quietHoursEnabled })} />
                </div>
                {settings.quietHoursEnabled && <div className="settings-activity-row settings-activity-row-input">
                    <label className="settings-activity-time">开始
                        <input type="time" aria-label="勿扰开始时间" value={minutesToTimeInput(settings.quietStartMinutes)}
                            onChange={event => update({ quietStartMinutes: timeInputToMinutes(event.target.value, settings.quietStartMinutes) })} />
                    </label>
                    <label className="settings-activity-time">结束
                        <input type="time" aria-label="勿扰结束时间" value={minutesToTimeInput(settings.quietEndMinutes)}
                            onChange={event => update({ quietEndMinutes: timeInputToMinutes(event.target.value, settings.quietEndMinutes) })} />
                    </label>
                </div>}

                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">自动生图（封面）</div>
                        <p className="settings-activity-hint">主动消息有合适画面时，允许角色顺带发一张自动生成的封面图。需要配置生图模型并开启该角色的允许自动生图。</p>
                    </div>
                    <Switch size="sm" aria-label="自动生图（封面）" checked={settings.autoCoverImage}
                        onChange={autoCoverImage => update({ autoCoverImage })} />
                </div>

                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">显示活动提示气泡</div>
                        <p className="settings-activity-hint">关闭后主动消息到达时不弹提示和未读，消息仍在私聊里。</p>
                    </div>
                    <Switch size="sm" aria-label="显示活动提示气泡" checked={settings.showActivityTip}
                        onChange={showActivityTip => update({ showActivityTip })} />
                </div>

                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">后台主动消息专属 API</div>
                        <p className="settings-activity-hint">跟随每个角色的独立 API 或当前对话 API。</p>
                    </div>
                    <span className="settings-activity-api" title={apiConfig.model || ''}>{apiConfig.model || '未配置'}</span>
                </div>

                <div className="settings-activity-actions">
                    <button type="button" className="settings-activity-action" disabled={previewing} onClick={() => void tryNow()}>
                        {previewing ? '生成中…' : '立即试看'}
                    </button>
                    <button type="button" className="settings-activity-action" aria-expanded={historyOpen} onClick={() => void toggleHistory()}>
                        往期主动消息
                    </button>
                </div>
                {previewNotice && <p className="settings-activity-notice" role="status">{previewNotice}</p>}
                {historyOpen && <div className="settings-activity-history">
                    {historyLoading && <p role="status">正在读取…</p>}
                    {!historyLoading && history?.length === 0 && <p>还没有主动消息记录。</p>}
                    {!historyLoading && history?.map(item => <div key={item.id} className="settings-activity-history-row">
                        <div className="settings-activity-history-head"><strong>{item.name}</strong><time>{new Date(item.timestamp).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time></div>
                        <p>{item.content.replace(/\s+/g, ' ').slice(0, 140)}</p>
                    </div>)}
                </div>}
            </div>
        </section>

        <section aria-label="随机抽人主动找你">
            <h3 className="settings-ios-subtitle">随机抽人主动找你</h3>
            <div className="settings-activity-card">
                <div className="settings-activity-row">
                    <div className="min-w-0 flex-1">
                        <div className="settings-activity-label">随机抽人主动找你</div>
                        <p className="settings-activity-hint">每天在设定时段里，从最近聊过、但不在下面名单里的角色里随机抽几位主动发消息，不用给每个都开。</p>
                    </div>
                    <Switch size="sm" aria-label="随机抽人主动找你" checked={settings.randomPickEnabled}
                        onChange={randomPickEnabled => update({ randomPickEnabled })} />
                </div>
                {settings.randomPickEnabled && <>
                    <div className="settings-activity-row settings-activity-row-stack">
                        <span className="settings-activity-label">不参与随机抽取的角色</span>
                        <div className="settings-activity-excludes" role="group" aria-label="不参与随机抽取的角色">
                            {characters.filter(character => !character.isNpc).map(character => {
                                const selected = settings.randomPickExcludedIds.includes(character.id);
                                return <button type="button" key={character.id} aria-pressed={selected} onClick={() => update({
                                    randomPickExcludedIds: selected
                                        ? settings.randomPickExcludedIds.filter(id => id !== character.id)
                                        : [...settings.randomPickExcludedIds, character.id],
                                })}>{character.name}{selected ? ' ✓' : ''}</button>;
                            })}
                        </div>
                    </div>
                    <label className="settings-activity-row settings-activity-row-input">
                        <span className="settings-activity-label">每天抽几位</span>
                        <input type="number" aria-label="每天抽几位" min={1} max={10} value={settings.randomPickPerDay}
                            onChange={event => update({ randomPickPerDay: Math.max(1, Math.min(10, Math.round(Number(event.target.value) || DEFAULT_ROLE_ACTIVITY_SETTINGS.randomPickPerDay))) })} />
                    </label>
                </>}
            </div>
            <p className="settings-ios-footnote">随机抽取不包含已经在「主动消息」单独配置的角色；名单里勾选的角色不参与。后台活动与随机抽人都在本机运行，不需要主动消息 2.0 的 Worker。</p>
        </section>
    </>;
}
