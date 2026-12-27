import { applyHousingDecision, listProperties } from './xiaoshoujiProperties';
import type { HousingDecisionOutcome } from './xiaoshoujiProperties';

/** Only an explicit model action with an exact property ID may spend a character's funds. */
const TAG = /\[\[HOUSING_BUY\s*:\s*([^\]|\r\n]+)\s*\|\s*(wechat|alipay|bank)\s*\]\]/g;

export function extractHousingIntents(text: string): { text: string; intents: Array<{ propertyId: string; channel: 'wechat' | 'alipay' | 'bank'; index: number }> } {
    const intents: Array<{ propertyId: string; channel: 'wechat' | 'alipay' | 'bank'; index: number }> = [];
    const cleaned = text.replace(TAG, (_, rawId: string, channel: 'wechat' | 'alipay' | 'bank') => {
        const propertyId = rawId.trim();
        if (propertyId && propertyId.length <= 160) intents.push({ propertyId, channel, index: intents.length });
        return '';
    });
    return { text: intents.length ? cleaned.replace(/^[ \t]*\n/gm, '').trim() : text, intents };
}

// A deterministic event identity survives replay of the same cloud message or free-roam session.
function eventHash(text: string): string {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    return (hash >>> 0).toString(36);
}

export async function executeHousingIntents(input: {
    text: string; characterId: string; source: string; eventKey: string; at: number;
}): Promise<{ text: string; outcomes: HousingDecisionOutcome[] }> {
    const extracted = extractHousingIntents(input.text);
    if (!extracted.intents.length) return { text: input.text, outcomes: [] };
    const properties = await listProperties();
    const outcomes: HousingDecisionOutcome[] = [];
    for (const intent of extracted.intents) {
        // Exact ID and character-owned wallet only. A quotation or conversational mention has no effect.
        if (!properties.some(row => row.property.id === intent.propertyId)) continue;
        outcomes.push(await applyHousingDecision({
            eventId: `housing-action:${input.source}:${input.characterId}:${eventHash(input.eventKey)}:${intent.index}`,
            characterId: input.characterId, propertyId: intent.propertyId,
            payment: { kind: 'wallet', channel: intent.channel }, at: input.at, source: input.source,
        }));
    }
    return { text: extracted.text, outcomes };
}
