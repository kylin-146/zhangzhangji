import type { CharacterProfile } from '../types';
import { relationLabel } from './definedRelationships';

/** 主动回复的兜底等待时间：和原「发完后自动生成回复」的 2 秒一致。 */
export const DEFAULT_PROACTIVE_REPLY_DELAY_MS = 2000;

const CLOSE_RELATION = /(恋人|爱人|情侣|对象|伴侣|配偶|夫妻|丈夫|妻子|老公|老婆|男友|女友|未婚夫|未婚妻|挚友|知己|闺蜜|死党|家人|亲人|亲情|亲密|暗恋|暧昧|喜欢|心动)/;
const DISTANT_RELATION = /(陌生|疏远|冷淡|冷漠|对手|敌人|仇|讨厌|反感|戒备|路人|不熟|恨)/;
const SLOW_PERSONALITY = /(慢热|内向|害羞|腼腆|高冷|傲娇|沉默|安静|社恐|矜持|警惕|谨慎|孤僻|冰山|内敛|慢吞吞)/;
const FAST_PERSONALITY = /(热情|活泼|开朗|外向|话痨|自来熟|爽朗|急性子|粘人|黏人|闹腾|大大咧咧)/;

/** 角色「主动回复」的等待时间由性格与双方关系自动判断，不需要用户手动设置。
 *  关系越近、性格越外向，回得越快；关系疏远或性格慢热，就等久一点。 */
export function proactiveReplyDelayMs(character: Pick<CharacterProfile, 'systemPrompt' | 'description' | 'worldview' | 'definedRelationships'>): number {
    const persona = [character.systemPrompt, character.description, character.worldview].filter(value => typeof value === 'string' && value).join('\n');
    const relationship = [
        relationLabel(character.definedRelationships?.toPlayer),
        relationLabel(character.definedRelationships?.fromPlayer),
    ].filter(Boolean).join('、');

    let delayMs = 4000;
    if (CLOSE_RELATION.test(relationship)) delayMs -= 1500;
    if (DISTANT_RELATION.test(relationship)) delayMs += 3000;
    if (SLOW_PERSONALITY.test(persona)) delayMs += 2000;
    if (FAST_PERSONALITY.test(persona)) delayMs -= 1200;
    return Math.max(1000, Math.min(20000, delayMs));
}

/** 没取到角色时退回默认。 */
export function resolveProactiveReplyDelayMs(character: Pick<CharacterProfile, 'systemPrompt' | 'description' | 'worldview' | 'definedRelationships'> | null | undefined): number {
    return character ? proactiveReplyDelayMs(character) : DEFAULT_PROACTIVE_REPLY_DELAY_MS;
}
