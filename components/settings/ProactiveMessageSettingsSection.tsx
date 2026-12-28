import React, { useMemo, useState } from 'react';
import { useOS } from '../../context/OSContext';
import type { ProactiveMessageSettings } from '../../types';
import Switch from '../os/Switch';
import TokenImg from '../os/TokenImg';
import {
    PROACTIVE_MESSAGE_INITIATIVE_STEPS,
    resolveProactiveMessageSettings,
    type ResolvedProactiveMessageSettings,
} from '../../utils/proactiveMessage';

const LEVEL_OPTIONS = [{ value: 'low', label: '低' }, { value: 'normal', label: '中' }, { value: 'high', label: '高' }] as const;
const BACKOFF_OPTIONS = [{ value: 'low', label: '低调' }, { value: 'normal', label: '普通' }, { value: 'high', label: '热情' }] as const;

function Segmented<T extends string | number>({ label, options, value, onChange }: {
    label: string;
    options: readonly { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
}) {
    return <div className="settings-ios-segmented" role="group" aria-label={label}>
        {options.map(option => <button key={String(option.value)} type="button" aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}>{option.label}</button>)}
    </div>;
}

/** 「角色消息」里的主动消息：让角色自己决定什么时候主动来找你。 */
export default function ProactiveMessageSettingsSection() {
    const { characters, updateCharacter } = useOS();
    const [picking, setPicking] = useState(false);

    const configured = useMemo(
        () => characters.filter(character => !character.isNpc && character.proactiveMessage),
        [characters],
    );
    const available = useMemo(
        () => characters.filter(character => !character.isNpc && !character.proactiveMessage),
        [characters],
    );

    const update = (characterId: string, patch: Partial<ProactiveMessageSettings>) => {
        updateCharacter(characterId, previous => ({
            proactiveMessage: { ...resolveProactiveMessageSettings(previous.proactiveMessage), ...patch },
        }));
    };
    const add = (characterId: string) => {
        updateCharacter(characterId, () => ({ proactiveMessage: { ...resolveProactiveMessageSettings(undefined) } }));
        setPicking(false);
    };
    const remove = (characterId: string) => {
        updateCharacter(characterId, () => ({ proactiveMessage: undefined }));
    };

    return <section aria-label="主动消息">
        <h3 className="settings-ios-subtitle">主动消息</h3>
        <div className="space-y-3">
            {configured.length === 0 && <p className="settings-ios-empty settings-proactive-empty">还没有角色主动来找你。点下面的「添加角色」，让 TA 自己决定什么时候来找你。</p>}
            {configured.map(character => {
                const settings: ResolvedProactiveMessageSettings = resolveProactiveMessageSettings(character.proactiveMessage);
                const name = character.name;
                return <article key={character.id} className="settings-proactive-card" data-proactive-message-card={character.id}>
                    <header className="settings-proactive-head">
                        <span className="settings-ios-avatar"><TokenImg value={character.avatar} alt="" /></span>
                        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-black">{name}</span>
                        <Segmented label={`${name}主动频率`} options={LEVEL_OPTIONS} value={settings.level}
                            onChange={level => update(character.id, { level })} />
                        <button type="button" className="settings-proactive-remove" aria-label={`移除${name}的主动消息`} title="移出主动消息"
                            onClick={() => remove(character.id)}>×</button>
                    </header>

                    <div className="settings-proactive-row">
                        <div className="min-w-0 flex-1">
                            <div className="settings-proactive-label">真人模式</div>
                            <p className="settings-proactive-hint">依角色人设动态决定何时主动找你；忽略上方间隔设定</p>
                        </div>
                        <Switch size="sm" aria-label={`${name}真人模式`} checked={settings.realPersonMode}
                            onChange={next => update(character.id, { realPersonMode: next })} />
                    </div>

                    <div className="settings-proactive-row settings-proactive-row-stack">
                        <div className="settings-proactive-label">退让程度</div>
                        <Segmented label={`${name}退让程度`} options={BACKOFF_OPTIONS} value={settings.backoff}
                            onChange={backoff => update(character.id, { backoff })} />
                        <p className="settings-proactive-hint">你不回时的退让程度；行程分享、突发想法不受影响</p>
                    </div>

                    <div className="settings-proactive-row settings-proactive-row-stack">
                        <div className="settings-proactive-label">主动度</div>
                        <Segmented label={`${name}主动度`}
                            options={PROACTIVE_MESSAGE_INITIATIVE_STEPS.map(value => ({ value, label: value > 0 ? `+${value}%` : `${value}%` }))}
                            value={settings.initiative} onChange={initiative => update(character.id, { initiative })} />
                        <p className="settings-proactive-hint">在基于人设的阈值上额外增加或减少。0 = 完全依角色人设；+ 更容易主动，− 更不容易主动</p>
                    </div>

                    <div className="settings-proactive-row">
                        <div className="min-w-0 flex-1">
                            <div className="settings-proactive-label">限制主动次数</div>
                            <p className="settings-proactive-hint">什么时候想找你还是 TA 自己决定，只是这段时间里最多来这么多次；一次连发几条算一次，你发消息后 TA 的回复不算</p>
                        </div>
                        <Switch size="sm" aria-label={`${name}限制主动次数`} checked={settings.limitEnabled}
                            onChange={next => update(character.id, { limitEnabled: next })} />
                    </div>
                    {settings.limitEnabled && <label className="settings-proactive-limit">
                        <span>每天最多主动来找你</span>
                        <select aria-label={`${name}每天最多主动次数`} value={settings.limitPerDay}
                            onChange={event => update(character.id, { limitPerDay: Number(event.target.value) })}>
                            {Array.from({ length: 10 }, (_, index) => index + 1).map(count => <option key={count} value={count}>{count} 次</option>)}
                        </select>
                    </label>}
                </article>;
            })}
        </div>

        <button type="button" className="settings-proactive-add" aria-expanded={picking} onClick={() => setPicking(value => !value)}>
            ＋ 添加角色
        </button>
        {picking && <div className="settings-ios-group settings-proactive-picker" role="group" aria-label="选择要添加的角色">
            {available.length === 0 && <p className="settings-ios-empty">没有可添加的角色了。</p>}
            {available.map(character => <button type="button" key={character.id} onClick={() => add(character.id)} className="settings-ios-row-static settings-proactive-pick">
                <span className="settings-ios-avatar"><TokenImg value={character.avatar} alt="" /></span>
                <span className="min-w-0 flex-1 truncate text-left text-[15px] text-black">{character.name}</span>
                <span className="text-[18px] leading-none text-black/35" aria-hidden="true">＋</span>
            </button>)}
        </div>}
        <p className="settings-ios-footnote">勾选后，角色会按人设、你们的聊天和上面的主动程度，不等你先开口自己来找你。生成主动消息会消耗对话模型的 API 额度；群聊暂不支持。</p>
    </section>;
}
