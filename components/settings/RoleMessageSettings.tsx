import React, { useMemo, useState } from 'react';
import { useOS } from '../../context/OSContext';
import Switch from '../os/Switch';
import TokenImg from '../os/TokenImg';
import ChatInputSettings from '../chat/ChatInputSettings';
import { loadChatInputPreferences, saveChatInputPreferences } from '../../utils/chatInputPreferences';
import { proactiveReplyDelayMs } from '../../utils/proactiveReplyPace';
import { relationLabel } from '../../utils/definedRelationships';
import ProactiveMessageSettingsSection from './ProactiveMessageSettingsSection';
import BackgroundActivitySettingsSection from './BackgroundActivitySettingsSection';

/** 设置 → 角色消息：按角色开启主动回复 + 回复速度自动判断 + 输入与发送习惯。 */
export default function RoleMessageSettings() {
    const { characters, updateCharacter } = useOS();
    const [inputPreferences, setInputPreferences] = useState(loadChatInputPreferences);

    const toggleProactiveReply = (characterId: string, next: boolean) => {
        updateCharacter(characterId, previous => ({
            wechatChatSettings: { ...(previous.wechatChatSettings || {}), proactiveReply: next },
        }));
    };

    const rows = useMemo(() => characters
        .filter(character => !character.isNpc)
        .map(character => {
            const relation = relationLabel(character.definedRelationships?.toPlayer) || relationLabel(character.definedRelationships?.fromPlayer);
            const delay = proactiveReplyDelayMs(character);
            return { character, relation, delay };
        }), [characters]);

    return <div className="space-y-5">
        <section aria-label="主动回复">
            <h3 className="settings-ios-subtitle">主动回复</h3>
            <div className="settings-ios-group">
                {rows.length === 0 && <p className="settings-ios-empty">还没有可设置的角色。</p>}
                {rows.map(({ character, relation, delay }) => (
                    <div key={character.id} className="settings-ios-row-static">
                        <span className="settings-ios-avatar"><TokenImg value={character.avatar} alt="" /></span>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] text-black">{character.name}</span>
                            {relation && <span className="block truncate text-[12px] text-black/50">{relation} · 约 {Math.round(delay / 1000)} 秒回</span>}
                        </span>
                        <Switch size="sm" aria-label={`${character.name}主动回复`} checked={character.wechatChatSettings?.proactiveReply === true} onChange={next => toggleProactiveReply(character.id, next)} />
                    </div>
                ))}
            </div>
            <p className="settings-ios-footnote">勾选后，给这个角色发消息会自动让 TA 回复；回复速度由系统根据角色性格和双方关系自动判断，无需手动设置。</p>
        </section>

        <ProactiveMessageSettingsSection />

        <BackgroundActivitySettingsSection />

        <section aria-label="输入与发送">
            <h3 className="settings-ios-subtitle">输入与发送</h3>
            <div className="settings-ios-group settings-ios-input-group">
                <ChatInputSettings
                    value={inputPreferences}
                    onChange={next => { setInputPreferences(next); saveChatInputPreferences(next); }}
                    scope="private"
                />
            </div>
        </section>
    </div>;
}
