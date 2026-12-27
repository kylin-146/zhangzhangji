import type { APIConfig, CharacterProfile, UserProfile } from '../../types';
import { ContextBuilder } from '../context';
import { resolveDialogueApi } from '../characterApi';
import { llmApiType, normalizeLlmBaseUrl } from '../llmEndpoint';
import { extractContent, safeFetchJson } from '../safeApi';
import { findDisease, MEDICAL_DISEASES } from './catalog';
import type { HospitalVisit } from './store';

/** 只有医生在对话里亲口说出的病名才算“已告知”；诊断草稿和隐藏病例不自动进入患者认知。 */
export function patientDisclosedDiagnoses(visit: HospitalVisit): string[] {
    const doctorText = (visit.messages || []).filter(message => message.role === 'doctor').map(message => message.text).join('\n');
    return MEDICAL_DISEASES.filter(disease => {
        const name = disease.name;
        const diagnostic = new RegExp(`(诊断[：:为是]?\\s*|(?:考虑|怀疑|可能|推测|确诊|判断)[^。！？\\n]{0,8}|得了|应该是|诊断为)${name}`);
        return diagnostic.test(doctorText);
    }).map(disease => disease.name);
}

export function patientAnswerLeaksHiddenDiagnosis(reply: string, visit: HospitalVisit): boolean {
    const hiddenName = findDisease(visit.diseaseId)?.name;
    return Boolean(hiddenName && !patientDisclosedDiagnoses(visit).includes(hiddenName) && reply.includes(hiddenName));
}

/** The patient's prompt receives sensations and disclosed reports, never the case answer. */
export function buildPatientQuestionPrompt(visit: HospitalVisit, question: string): string {
    const disease = findDisease(visit.diseaseId);
    const symptoms = disease?.symptoms || ['最近不舒服'];
    const reports = (visit.orders || []).filter(order => order.status === 'completed' && order.type === 'exam').map(order => `${order.label}：${order.result}`).join('；');
    const learned = patientDisclosedDiagnoses(visit);
    const history = (visit.messages || []).slice(-8).map(message => `${message.role === 'doctor' ? '医生' : message.role === 'patient' ? '我' : '系统'}：${message.text}`).join('\n');
    return `你正作为病人接受玩家医生问诊。只用第一人称回答这一个问题，不扮演医生，不推测或宣布未告知的病名。你能感到的症状：${symptoms.join('、')}。已经得到的检查报告：${reports || '暂无'}。医生明确告知你的诊断：${learned.join('、') || '尚未告知'}。信任程度 ${visit.trust ?? 60}/100。近期问诊记录：\n${history}\n医生最新问题：${question.slice(0, 500)}`;
}

export async function answerPatientQuestion(character: CharacterProfile, user: UserProfile, apiConfig: APIConfig, visit: HospitalVisit, question: string): Promise<string> {
    const disease = findDisease(visit.diseaseId);
    const symptoms = disease?.symptoms || ['最近不舒服'];
    const reports = (visit.orders || []).filter(order => order.status === 'completed' && order.type === 'exam').map(order => `${order.label}：${order.result}`).join('；');
    const learned = patientDisclosedDiagnoses(visit);
    const safeCharacter = { ...character, medical: { ...character.medical, conditions: (character.medical?.conditions || []).filter(item => item.id !== visit.conditionId && item.diseaseId !== visit.diseaseId) } };
    const prompt = buildPatientQuestionPrompt(visit, question);
    const api = resolveDialogueApi(apiConfig, character);
    if (api.baseUrl?.trim() && api.model?.trim()) {
        try {
            const messages = await ContextBuilder.buildCharacterRequest({ char: safeCharacter, user, scene: 'apps.hospital' }, [{ role: 'user', content: prompt }]);
            const base = normalizeLlmBaseUrl(api.baseUrl, llmApiType(api));
            const data = await safeFetchJson(`${base}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.apiKey?.trim() || 'sk-none'}` }, body: JSON.stringify({ model: api.model, messages, temperature: api.temperature ?? 0.8, max_tokens: 180, stream: false }) }, 0, 0, { appId: 'hospital', appName: '医院', charId: character.id, charName: character.name, purpose: '面诊回答' });
            const reply = extractContent(data).trim().slice(0, 500);
            if (reply && !patientAnswerLeaksHiddenDiagnosis(reply, visit)) return reply;
        } catch { /* keep consultation available offline */ }
    }
    const q = question.toLowerCase();
    if (/多久|何时|什么时候|开始/.test(q)) return '大概是这两三天开始的，起初没太在意。';
    if (/过敏/.test(q)) return '我记不清有明确的药物过敏，您可以再帮我问仔细一点。';
    if (/检查|报告/.test(q)) return reports ? `我拿到的报告写着：${reports}` : '还没拿到检查报告。';
    if (/哪里|症状|不舒服|感觉|怎么了|疼/.test(q)) return `我主要觉得${symptoms.slice(0, 2).join('，')}，偶尔还会有${symptoms[2] || '乏力'}。`;
    if (/病|诊断/.test(q)) return learned.length ? `您之前告诉我是${learned.join('、')}，我还有点担心。` : '我也不知道是什么病，所以来找您看看。';
    return `我也不太确定。最近${symptoms[0]}，您想了解哪方面，我再仔细想想。`;
}
