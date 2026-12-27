import { describe, expect, it } from 'vitest';
import { nextVisit } from './store';
import { reviseDiagnosis } from './engine';
import { buildPatientQuestionPrompt, patientAnswerLeaksHiddenDiagnosis, patientDisclosedDiagnoses } from './patient';

describe('患者问答隐私', () => {
    it('隐藏病例和医生内部诊断不会自动进入患者认知', () => {
        const visit = { ...nextVisit('p', 'c', 'flu', 'doctor'), messages: [{ id: 'm1', role: 'patient' as const, text: '我有点发烧', at: 1 }, { id: 'm2', role: 'doctor' as const, text: '哪里不舒服？', at: 2 }] };
        const withInternalDiagnosis = reviseDiagnosis(visit, 'flu', true, 3);
        expect(patientDisclosedDiagnoses(withInternalDiagnosis)).toEqual([]);
        expect(patientDisclosedDiagnoses({ ...visit, messages: [{ id: 'm3', role: 'doctor' as const, text: '最近打过流感疫苗吗？', at: 3 }] })).toEqual([]);
        expect(buildPatientQuestionPrompt(withInternalDiagnosis, '还有别的症状吗？')).toBe('你正作为病人接受玩家医生问诊。只用第一人称回答这一个问题，不扮演医生，不推测或宣布未告知的病名。你能感到的症状：高热、肌肉酸痛、明显乏力。已经得到的检查报告：暂无。医生明确告知你的诊断：尚未告知。信任程度 60/100。近期问诊记录：\n我：我有点发烧\n医生：哪里不舒服？\n医生最新问题：还有别的症状吗？');
    });
    it('只有医生亲口说到病名才披露，未完成的检查不能提前给患者看', () => {
        const visit = { ...nextVisit('p', 'c', 'flu', 'doctor'), messages: [{ id: 'm1', role: 'doctor' as const, text: '我考虑可能是流感，先等报告。', at: 1 }], orders: [{ id: 'o1', type: 'exam' as const, label: '血常规', costCents: 2000, createdAt: 1, readyAt: 2, status: 'pending' as const }] };
        expect(patientDisclosedDiagnoses(visit)).toEqual(['流感']);
        const prompt = buildPatientQuestionPrompt(visit, '现在怎么样？');
        expect(prompt).toContain('医生明确告知你的诊断：流感');
        expect(prompt).not.toContain('血常规：');
        expect(patientAnswerLeaksHiddenDiagnosis('我怀疑是流感', visit)).toBe(false);
        const undisclosed = { ...visit, messages: [{ id: 'm0', role: 'patient' as const, text: '我有点发烧', at: 1 }] };
        expect(patientAnswerLeaksHiddenDiagnosis('我怀疑是流感', undisclosed)).toBe(true);
    });
});
