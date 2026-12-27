import { describe, expect, it } from 'vitest';
import { admitToBed, advanceHospitalDay, appendConsultMessage, completeReadyExams, completeReadyReports, orderExam, processDelayedOutcomes, recurCondition, reviseDiagnosis, transferBed, worsenCondition } from './engine';
import { defaultHospitalState, nextVisit, parseHospitalState } from './store';

const day = 86_400_000;
describe('医院面诊及时间推演', () => {
    it('对话与检查单保存，报告仅到时间后可读，原病名只在病例真相中', () => {
        const first = nextVisit('p', 'c', 'flu', 'doctor');
        const spoken = appendConsultMessage(first, 'doctor', '哪里不舒服', 1);
        const ordered = orderExam(spoken, 'blood', 10);
        expect(ordered.messages).toMatchObject([{ role: 'doctor', text: '哪里不舒服' }]);
        expect(completeReadyExams(ordered, 30_000).orders?.[0].result).toBeUndefined();
        const ready = completeReadyExams(ordered, 60_000);
        expect(ready.orders?.[0]).toMatchObject({ status: 'completed', result: expect.any(String) });
        expect(orderExam(ordered, 'blood', 20).orders).toHaveLength(1);
        const body = orderExam(spoken, 'body', 20);
        expect(body.orders?.[0]).toMatchObject({ status: 'completed', label: '查体', result: expect.any(String) });
        expect(completeReadyReports({ ...defaultHospitalState(), visits: [ordered] }, 60_000).visits[0].orders?.[0].status).toBe('completed');
        const stored = parseHospitalState(JSON.stringify({ ...defaultHospitalState(), visits: [ready] }));
        expect(stored.visits[0].messages?.[0].text).toBe('哪里不舒服');
        expect(stored.visits[0].orders?.[0].result).toBe(ready.orders?.[0].result);
    });
    it('久拖和反复误诊会加重并转为慢性病，慢性病会复发而不是死亡', () => {
        const condition = { id: 'c1', diseaseId: 'flu', name: '流感', severity: 'mild' as const, startedAt: 1, source: 'random' as const };
        const worse = worsenCondition(condition, day);
        expect(worse).toMatchObject({ severity: 'moderate' });
        expect(worse.chronic).toBeUndefined();
        const chronic = worsenCondition(worse, day, true);
        expect(chronic).toMatchObject({ severity: 'severe', chronic: true, recurrenceCount: 1, nextEpisodeAt: 3 * day });
        const recurred = recurCondition(chronic, 4 * day);
        expect(recurred).toMatchObject({ severity: 'severe', chronic: true, recurrenceCount: 2, nextEpisodeAt: 7 * day });
        expect(recurred.id).toBe('c1');
    });
    it('诊断修订保留历史，误判不会覆盖病例真相', () => {
        const visit = nextVisit('p', 'c', 'flu', 'doctor');
        const wrong = reviseDiagnosis(visit, 'cold', true, 100);
        const corrected = reviseDiagnosis(wrong, 'flu', true, 200);
        expect(corrected.diseaseId).toBe('flu');
        expect(corrected.diagnoses?.map(item => item.diseaseId)).toEqual(['cold', 'flu']);
    });
    it('病床容量、每日费用和灰色操作曝光按稳定 id 去重', () => {
        const visit = { ...nextVisit('p', 'c', 'pneumonia', 'doctor'), status: 'admitted' as const, updatedAt: day, greyAction: 'alter-report' as const, greyRevealAt: 3 * day };
        const state = admitToBed({ ...defaultHospitalState(), visits: [visit], beds: { general: 1, private: 0, icu: 0, longTerm: 0 } }, visit.id, 'general', day);
        expect(() => admitToBed({ ...state, visits: [...state.visits, { ...visit, id: 'other' }] }, 'other', 'general', day)).toThrow('床位已满');
        const once = advanceHospitalDay(state, 2 * day);
        expect(once.fees).toHaveLength(1);
        expect(advanceHospitalDay(once.state, 2 * day).fees).toHaveLength(0);
        const exposed = processDelayedOutcomes(once.state, 3 * day);
        expect(processDelayedOutcomes(exposed, 4 * day).reputation).toBe(exposed.reputation);
        const transferred = transferBed({ ...state, beds: { ...state.beds!, icu: 1 } }, visit.id, 'icu', 2 * day);
        expect(transferred.visits[0].bed).toBe('icu');
        expect(transferred.visits[0].wardEvents?.at(-1)?.text).toContain('转入ICU');
        const withOther = { ...transferred, visits: [...transferred.visits, { ...visit, id: 'other' }] };
        expect(() => transferBed(withOther, 'other', 'icu', 2 * day)).toThrow('床位已满');
    });
});
