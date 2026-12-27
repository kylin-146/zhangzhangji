import { describe, expect, it } from 'vitest';
import { findDisease } from './catalog';
import {
    addMedicalCondition, applyHospitalDiagnosis, completeHospitalTreatment,
    createMedicalCondition, dischargeHospitalCondition, nextVisit,
    normalizeMedicalState, parseHospitalState, visitForCondition,
} from './store';

describe('医院误诊后的完整就诊流程', () => {
    it('错误诊断会记录一次误诊，并仍允许使用所选诊断结算', () => {
        const visit = { ...nextVisit('patient', 'illness', 'flu', 'doctor'), exams: ['body' as const] };
        const diagnosed = applyHospitalDiagnosis(visit, 'cold', 100);
        expect(diagnosed).toMatchObject({ diagnosisId: 'cold', misdiagnoses: 1, status: 'consulting' });
        expect(applyHospitalDiagnosis(diagnosed, 'cold', 101)).toEqual(diagnosed);
        const treated = completeHospitalTreatment(diagnosed, findDisease('cold')!, 4800, 'alipay', 102);
        expect(treated).toMatchObject({ status: 'treated', diagnosisId: 'cold', treatmentOutcome: 'ineffective', chargedCents: 4800 });
        const condition = createMedicalCondition(findDisease('flu')!, 'random');
        const medical = addMedicalCondition(undefined, condition);
        expect(normalizeMedicalState(medical).conditions).toContainEqual(condition);
        expect(visitForCondition({ v: 1, visits: [treated], aiLogs: [], settings: { autoAi: true, autoArrivals: true } }, 'illness')).toBeUndefined();
        const followUp = nextVisit('patient', 'illness', 'flu', 'doctor');
        expect(followUp.id).not.toBe(visit.id);
        expect(followUp.chargedCents).toBe(0);
        expect(followUp.diagnosisId).toBeUndefined();
    });

    it('诊断正确时治疗结果有效，复诊不会继承先前的收费', () => {
        const visit = { ...nextVisit('patient', 'illness', 'flu', 'doctor'), exams: ['blood' as const] };
        const diagnosed = applyHospitalDiagnosis(visit, 'flu', 100);
        const treated = completeHospitalTreatment(diagnosed, findDisease('flu')!, 12800, 'wechat', 200);
        expect(treated).toMatchObject({ status: 'treated', diagnosisId: 'flu', misdiagnoses: 0, treatmentOutcome: 'effective' });
        expect(treated.chargedCents).toBe(12800);
    });

    it('误诊住院出院时疾病仍在，住院标志会清除', () => {
        const condition = { ...createMedicalCondition(findDisease('flu')!, 'random'), hospitalized: true, admittedAt: 123, treatedAt: 123 };
        const medical = addMedicalCondition(undefined, condition);
        const discharged = dischargeHospitalCondition(medical, condition.id, false, 456);
        expect(discharged.conditions).toMatchObject([{ id: condition.id, diseaseId: 'flu' }]);
        expect(discharged.conditions[0].hospitalized).toBeUndefined();
        expect(discharged.conditions[0].admittedAt).toBeUndefined();
        expect(dischargeHospitalCondition(medical, condition.id, true, 456).conditions).toEqual([]);
    });

    it('新字段可持久化，旧病历仍可读取', () => {
        const visit = completeHospitalTreatment(applyHospitalDiagnosis(nextVisit('patient', 'illness', 'flu', 'doctor'), 'cold'), findDisease('cold')!, 4800, 'bank');
        const parsed = parseHospitalState(JSON.stringify({ v: 1, visits: [visit, { ...visit, id: 'legacy', treatmentOutcome: undefined }], aiLogs: [] }));
        expect(parsed.visits[0].treatmentOutcome).toBe('ineffective');
        expect(parsed.visits[1].treatmentOutcome).toBeUndefined();
    });
});
