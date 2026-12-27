import type { CharacterProfile, GamePlayerMode, GameSession, UserProfile } from '../types';

export const TRPG_PLAYER_MODE_LABELS: Record<GamePlayerMode, string> = {
    self: '玩家入队',
    none: '无玩家',
    character: '代入角色',
};

export const TRPG_PLAYER_MODE_HINTS: Record<GamePlayerMode, string> = {
    self: '你 + 选中的角色，保持原来的跑团玩法',
    none: '不设玩家，只有角色参与；你旁观并让 AI 推进',
    character: '不设额外玩家；你只代入一个角色，替 TA 行动',
};

/** 旧存档没有 playerMode，一律按原来的「玩家入队」处理。 */
export const resolvePlayerMode = (game?: Pick<GameSession, 'playerMode'> | null): GamePlayerMode => {
    if (game?.playerMode === 'none' || game?.playerMode === 'character') return game.playerMode;
    return 'self';
};

/** 得到当前有效的参与方式；character 缺少角色时退回无玩家，避免 UI 和提示词悬空。 */
export const resolveParticipation = (
    game: Pick<GameSession, 'playerMode' | 'controlledCharId'> | null | undefined,
    characters: CharacterProfile[],
): { mode: GamePlayerMode; controlled?: CharacterProfile } => {
    const requested = resolvePlayerMode(game);
    if (requested !== 'character') return { mode: requested };
    const controlled = characters.find(character => character.id === game?.controlledCharId);
    return controlled ? { mode: 'character', controlled } : { mode: 'none' };
};

export const getParticipationCast = (game: Pick<GameSession, 'playerCharIds'>, characters: CharacterProfile[]) =>
    characters.filter(character => game.playerCharIds.includes(character.id));

export const getModeLabel = (game?: Pick<GameSession, 'playerMode' | 'controlledCharId'> | null, characters: CharacterProfile[] = []) => {
    const { mode, controlled } = resolveParticipation(game, characters);
    if (mode === 'character' && controlled) return `代入·${controlled.name}`;
    return TRPG_PLAYER_MODE_LABELS[mode];
};

/** 生成 GM 提示词里的队伍名单；无玩家/代入角色时不会出现用户档案。 */
export const buildPartyPromptBlock = (
    mode: GamePlayerMode,
    cast: CharacterProfile[],
    user: UserProfile,
    controlled?: CharacterProfile,
) => {
    const lines: string[] = [];
    if (mode === 'self') lines.push(`1. **${user.name}** (玩家/User)`);
    const offset = mode === 'self' ? 2 : 1;
    cast.forEach((character, index) => {
        let suffix = '你的队友';
        if (mode === 'none') suffix = 'AI 角色（自主行动）';
        if (mode === 'character') {
            suffix = character.id === controlled?.id ? '玩家代入（由玩家输入行动）' : 'AI 角色（由你扮演）';
        }
        lines.push(`${offset + index}. **${character.name}** (ID: ${character.id}) - ${suffix}`);
    });
    return lines.join('\n');
};

/** 各参与方式在 GM 提示词中必须遵守的额外规则。 */
export const buildModeGuidance = (mode: GamePlayerMode, controlled?: CharacterProfile) => {
    if (mode === 'none') {
        return [
            '**无玩家模式（关键）**：本局没有玩家，只有角色参与。所有角色由你（GM）扮演和推进。',
            '- 不要等待或要求玩家输入，不要写“请玩家选择”，不要用“你”指代用户。',
            '- 每回合推进 2~4 名主要角色，让他们有行动、对话和互动，世界和角色关系自己发展。',
            '- 角色档案和玩家私聊记忆不在本局中，不要提及“玩家”“用户”或要求他们出场。',
            '- suggested_actions 必须返回空数组，不要生成等待玩家点选的行动选项。',
        ].join('\n');
    }
    if (mode === 'character') {
        const name = controlled?.name || '指定角色';
        return [
            `**代入角色模式（关键）**：本局没有额外的玩家角色。玩家只代入 **${name}**，用 TA 的身份行动和说话。`,
            `- 你负责演绎其他角色与世界，但绝不能替 ${name} 做决定、写 ${name} 的台词或生成 ${name} 的 AI 行动。`,
            `- 玩家发来的 ${name} 行动是既定输入，据此描写结果和其他角色的反应。`,
            `- 不要提及额外的“玩家档案”或“用户私聊”；使用角色自己的档案、记忆和关系。`,
            `- suggested_actions 只能作为 ${name} 下一步可选行动，不要写成别人替 TA 做决定。`,
        ].join('\n');
    }
    return '';
};

/** 角色视角的记忆卡片文案：新模式下不把用户写进只有角色的故事。 */
export const buildCharacterMemoryLine = (
    mode: GamePlayerMode,
    players: CharacterProfile[],
    receivingCharacterId: string,
    title: string,
    summary: string,
) => {
    const allNames = players.map(player => player.name).join('、');
    if (mode === 'self') return `和【${allNames}】一起玩《${title}》TRPG，${summary}`;
    const otherNames = players.filter(player => player.id !== receivingCharacterId).map(player => player.name).join('、');
    return otherNames
        ? `你和【${otherNames}】一起玩《${title}》TRPG，${summary}`
        : `你独自经历了《${title}》TRPG，${summary}`;
};

export const buildCharacterProgressLine = (
    mode: GamePlayerMode,
    players: CharacterProfile[],
    receivingCharacterId: string,
    title: string,
    summary: string,
) => {
    if (mode === 'self') {
        return `[TRPG 进度卡: 你正和${players.map(player => player.name).join('、')}玩《${title}》。${summary}]`;
    }
    const otherNames = players.filter(player => player.id !== receivingCharacterId).map(player => player.name).join('、');
    return otherNames
        ? `[TRPG 进度卡: 你和${otherNames}一起玩《${title}》。${summary}]`
        : `[TRPG 进度卡: 你独自经历了《${title}》。${summary}]`;
};

export const buildSessionMemoryLine = (
    mode: GamePlayerMode,
    playerNames: string,
    title: string,
    summary: string,
    userName: string,
) => {
    if (mode === 'self') return `【${playerNames}】和【${userName}】一起玩了《${title}》，发生了${summary}`;
    return `【${playerNames}】一起玩了《${title}》，发生了${summary}`;
};
