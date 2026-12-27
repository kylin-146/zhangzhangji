import type { APIConfig, CharacterProfile } from '../../types';
import { DB } from '../db';
import { generateAiText, parseAiJson } from '../aiTextGeneration';
import { MEDICAL_DISEASES, findDisease } from './catalog';

export interface HealthEventSnippet {
    id: string;
    ownerId: string;
    ownerName: string;
    at: number;
    source: 'chat' | 'phone' | 'sim' | 'life';
    text: string;
}

export interface HealthFinding {
    ownerId: string;
    ownerName: string;
    diseaseId: string;
    diseaseName: string;
    evidence: string;
    sourceRefs: string[];
    confidence: number;
    mode: 'ai' | 'fallback';
}

function compact(value: unknown, max = 220): string {
    const text = typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
    return text.replace(/\s+/g, ' ').trim().slice(0, max);
}

function lifeRecordText(record: any): string {
    const payload = record?.payload && typeof record.payload === 'object' ? record.payload : {};
    const parts = [payload.text, payload.note, payload.name, payload.activity, payload.drinkType, payload.quality]
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    if (parts.length) return `${record.module}/${record.kind}：${parts.join('，')}`;
    return `${record.module}/${record.kind}：${compact(payload, 160)}`;
}

/**
 * 读取一小批近期事件给健康监测器。只拿最近几条聊天、查手机证据、人格模拟记录和生活记录，
 * 避免把全部历史送进模型；每条事件都保留可追溯的 refId，后续用于去重。
 */
export async function collectRecentHealthEvents(
    characters: CharacterProfile[],
    since: number,
    now = Date.now(),
): Promise<HealthEventSnippet[]> {
    const events: HealthEventSnippet[] = [];
    const push = (event: HealthEventSnippet) => {
        if (!event.text.trim() || event.at < since || event.at > now + 60_000) return;
        events.push({ ...event, text: compact(event.text) });
    };
    const charNames = new Map(characters.map(character => [character.id, character.name]));
    for (const character of characters) {
        const messages = await DB.getRecentMessagesByCharId(character.id, 16, true).catch(() => []);
        for (const message of messages.slice(-10)) {
            if (message.type !== 'text' || (message.role !== 'user' && message.role !== 'assistant')) continue;
            push({
                id: `chat:${character.id}:${message.id}`,
                ownerId: message.role === 'user' ? 'player' : character.id,
                ownerName: message.role === 'user' ? '玩家' : character.name,
                at: message.timestamp,
                source: 'chat', text: message.content,
            });
        }
        for (const record of (character.phoneState?.records || []).slice(-10)) {
            push({
                id: `phone:${character.id}:${record.id}`, ownerId: character.id, ownerName: character.name,
                at: record.timestamp, source: 'phone', text: `${record.title} ${record.detail}`,
            });
        }
        for (const log of (character.phoneState?.simLogs || []).slice(-3)) {
            push({
                id: `sim:${character.id}:${log.id}`, ownerId: character.id, ownerName: character.name,
                at: log.timestamp, source: 'sim', text: `${log.title} ${log.summary} ${log.memoryText || ''}`,
            });
        }
    }
    const lifeRecords = await DB.getAllLifeRecords().catch(() => []);
    for (const record of lifeRecords.slice(-80)) {
        const ownerId = record.recordedBy === 'user' ? 'player' : record.recordedBy;
        push({
            id: `life:${record.id}`, ownerId, ownerName: ownerId === 'player' ? '玩家' : (charNames.get(ownerId) || '角色'),
            at: record.timestamp, source: 'life', text: lifeRecordText(record),
        });
    }
    // 每个 owner 最多 12 条，整体最多 72 条；优先保留最新事件。
    const sorted = events.sort((a, b) => b.at - a.at);
    const perOwner = new Map<string, number>();
    const result: HealthEventSnippet[] = [];
    for (const event of sorted) {
        const count = perOwner.get(event.ownerId) || 0;
        if (count >= 12) continue;
        perOwner.set(event.ownerId, count + 1);
        result.push(event);
        if (result.length >= 72) break;
    }
    return result.reverse();
}

const FALLBACK_RULES: Array<[RegExp, string]> = [
    [/高烧|高热|流感|甲流|乙流/, 'flu'],
    [/发烧|发热|低烧|鼻塞|流涕|流鼻涕/, 'cold'],
    [/呕吐|腹泻|拉肚子|肠胃炎|胃肠炎/, 'gastroenteritis'],
    [/过敏|风团|荨麻疹|皮疹/, 'allergy'],
    [/偏头痛|头痛|头疼/, 'migraine'],
    [/尿频|尿急|尿痛|尿路感染/, 'uti'],
    [/肺炎|咳嗽.*(发烧|高热)|(发烧|高热).*咳嗽/, 'pneumonia'],
    [/右下腹.*痛|阑尾/, 'appendicitis'],
    [/骨折|摔伤.*(动不了|变形)|骨擦感/, 'fracture'],
    [/胆囊|墨菲征|右上腹.*痛/, 'cholecystitis'],
    [/怀孕|孕吐|验孕.*阳性|停经/, 'pregnancy'],
    [/妊娠高血压|孕期.*血压|血压.*(高|高)/, 'preeclampsia'],
    [/哮喘|喘息|喘不上气/, 'asthma'],
    [/腹股沟.*包块|疝/, 'hernia'],
    [/心慌|乏力.*(苍白|头晕)|贫血/, 'anemia'],
    [/咽痛|嗓子疼|喉咙痛|声音嘶哑/, 'pharyngitis'],
    [/扭伤|崴脚|脚踝.*肿/, 'sprain'],
];

export function fallbackDetectHealthEvents(events: HealthEventSnippet[]): HealthFinding[] {
    const findings: HealthFinding[] = [];
    const seen = new Set<string>();
    for (const event of events) {
        for (const [pattern, diseaseId] of FALLBACK_RULES) {
            if (!pattern.test(event.text)) continue;
            const key = `${event.ownerId}:${diseaseId}`;
            if (seen.has(key)) continue;
            const disease = findDisease(diseaseId);
            if (!disease) continue;
            seen.add(key);
            findings.push({
                ownerId: event.ownerId, ownerName: event.ownerName, diseaseId,
                diseaseName: disease.name, evidence: event.text.slice(0, 120), sourceRefs: [event.id],
                confidence: 0.62, mode: 'fallback',
            });
            break;
        }
    }
    return findings;
}

function parseFindings(raw: string, events: HealthEventSnippet[]): HealthFinding[] {
    const parsed = parseAiJson(raw);
    const rows = Array.isArray(parsed)
        ? parsed
        : (parsed && typeof parsed === 'object' && Array.isArray((parsed as any).detections) ? (parsed as any).detections : []);
    const byId = new Map(events.map(event => [event.id, event]));
    const findings: HealthFinding[] = [];
    for (const row of rows.slice(0, 24)) {
        if (!row || typeof row !== 'object') continue;
        const ownerId = typeof (row as any).ownerId === 'string' ? (row as any).ownerId : '';
        const diseaseId = typeof (row as any).diseaseId === 'string' ? (row as any).diseaseId : '';
        const disease = findDisease(diseaseId);
        if (!disease || !ownerId) continue;
        const refs = Array.isArray((row as any).sourceRefs)
            ? (row as any).sourceRefs.filter((id: unknown): id is string => typeof id === 'string' && byId.get(id)?.ownerId === ownerId).slice(0, 4)
            : [];
        if (refs.length === 0) continue;
        const confidence = Number((row as any).confidence);
        if (!Number.isFinite(confidence) || confidence < 0.5) continue;
        const ownerName = byId.get(refs[0])?.ownerName || (ownerId === 'player' ? '玩家' : '角色');
        findings.push({
            ownerId, ownerName, diseaseId, diseaseName: disease.name,
            evidence: typeof (row as any).evidence === 'string' ? (row as any).evidence.slice(0, 200) : '',
            sourceRefs: refs, confidence, mode: 'ai',
        });
    }
    return findings;
}

/**
 * 用当前对话模型检测健康事件；模型只判断“该加什么疾病”，真正修改健康状态由医院 App 校验后执行。
 * 没有可用 API 或模型返回损坏时退回本地关键词规则，保证不会因为没配置模型就永远没有病人。
 */
export async function detectHealthEvents(events: HealthEventSnippet[], apiConfig: APIConfig): Promise<HealthFinding[]> {
    const withApi = Boolean(apiConfig?.baseUrl?.trim() && apiConfig?.model?.trim());
    if (withApi) {
        const compactEvents = events.map(event => ({ id: event.id, owner: event.ownerId, ownerName: event.ownerName, source: event.source, text: event.text.slice(0, 260), at: new Date(event.at).toISOString() }));
        const catalog = MEDICAL_DISEASES.map(disease => `${disease.id}:${disease.name}（${disease.symptoms.join('、')}）`).join('\n');
        const raw = await generateAiText(apiConfig,
            `你是手机里的医院健康监测助手。根据事件中明确出现的身体不适、受伤、怀孕线索或生活方式风险，判断事件涉及的人是否应当出现某个疾病状态。只能使用给出的 diseaseId；没有明确证据就返回空数组。不要因为普通的心情、天气或玩笑就加病，也不要诊断没有出现在事件里的人。健康事件通常包含：发烧、咳嗽、呕吐腹泻、疼痛、受伤、过敏、晕倒、验孕/怀孕、孕期不适等。\n可选疾病：\n${catalog}\n只输出 JSON 数组，每项：{"ownerId":"事件里的 owner","diseaseId":"疾病 id","evidence":"事件原话简述","sourceRefs":["事件 id"],"confidence":0.0-1.0}。没有可疑事件输出 []。`,
            `事件列表：\n${JSON.stringify(compactEvents)}`, { maxTokens: 1000 });
        const findings = parseFindings(raw, events);
        if (findings.length || raw.trim() === '[]' || /\[\s*\]/.test(raw)) return findings;
    }
    return fallbackDetectHealthEvents(events);
}
