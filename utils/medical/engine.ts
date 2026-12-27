import type { MedicalCondition } from '../../types';
import { findDisease, MEDICAL_EXAMS, type MedicalExamId } from './catalog';
import type { HospitalOrder, HospitalState, HospitalVisit } from './store';

const DAY = 86_400_000;
const id = () => crypto.randomUUID();
export const BED_DAILY_FEE: Record<NonNullable<HospitalVisit['bed']>, number> = { general: 6000, private: 18000, icu: 38000, longTerm: 12000 };
export const EXAM_WAIT_MS: Record<MedicalExamId, number> = { body: 0, blood: 30_000, imaging: 60_000 };

export function appendConsultMessage(visit: HospitalVisit, role: 'doctor' | 'patient' | 'system', text: string, at = Date.now()): HospitalVisit {
    const trimmed = text.trim().slice(0, 800);
    if (!trimmed) return visit;
    return { ...visit, messages: [...(visit.messages || []), { id: id(), role, text: trimmed, at }].slice(-150), updatedAt: at };
}
export function orderExam(visit: HospitalVisit, examId: MedicalExamId, at = Date.now()): HospitalVisit {
    const exam = MEDICAL_EXAMS.find(item => item.id === examId);
    if (!exam || visit.status !== 'consulting' || (visit.orders || []).some(item => item.type === 'exam' && item.label === exam.name && item.status !== 'cancelled')) return visit;
    const order: HospitalOrder = { id: id(), type: 'exam', label: exam.name, costCents: exam.costCents, createdAt: at, readyAt: at + EXAM_WAIT_MS[examId], status: 'pending' };
    const next = { ...visit, orders: [...(visit.orders || []), order], exams: [...new Set([...visit.exams, examId])], updatedAt: at };
    // 查体不需要等待，开单后直接出结果；化验和影像按 readyAt 出报告。
    return EXAM_WAIT_MS[examId] === 0 ? completeReadyExams(next, at) : next;
}
export function completeReadyExams(visit: HospitalVisit, at = Date.now()): HospitalVisit {
    const disease = findDisease(visit.diseaseId);
    if (!disease) return visit;
    let changed = false;
    const orders = (visit.orders || []).map(order => {
        if (order.type !== 'exam' || order.status !== 'pending' || order.readyAt > at) return order;
        const exam = MEDICAL_EXAMS.find(item => item.name === order.label);
        if (!exam) return order;
        changed = true;
        return { ...order, status: 'completed' as const, result: disease.findings[exam.id] };
    });
    return changed ? { ...visit, orders, updatedAt: at } : visit;
}
export function completeReadyReports(state: HospitalState, at = Date.now()): HospitalState {
    let changed = false;
    const visits = state.visits.map(visit => {
        const next = completeReadyExams(visit, at);
        if (next !== visit) changed = true;
        return next;
    });
    return changed ? { ...state, visits } : state;
}
export function reviseDiagnosis(visit: HospitalVisit, diseaseId: string, final: boolean, at = Date.now()): HospitalVisit {
    if (visit.status !== 'consulting' || !findDisease(diseaseId)) return visit;
    return { ...visit, diagnosisId: diseaseId, diagnoses: [...(visit.diagnoses || []), { id: id(), diseaseId, final, at }], misdiagnoses: diseaseId === visit.diseaseId ? visit.misdiagnoses : visit.misdiagnoses + 1, updatedAt: at };
}
export function admitToBed(state: HospitalState, visitId: string, bed: NonNullable<HospitalVisit['bed']>, at = Date.now()): HospitalState {
    const visit = state.visits.find(item => item.id === visitId);
    if (!visit || visit.status !== 'admitted') return state;
    if (visit.bed === bed) return state;
    const used = state.visits.filter(item => item.status === 'admitted' && item.bed === bed && item.id !== visitId).length;
    if (used >= (state.beds?.[bed] ?? 0)) throw new Error('该病房床位已满');
    return { ...state, visits: state.visits.map(item => item.id === visitId ? { ...item, bed, lastWardDay: Math.floor(at / DAY), wardEvents: [...(item.wardEvents || []), { id: `admit:${visitId}`, at, kind: 'outcome' as const, text: `入住${bed === 'icu' ? 'ICU' : bed === 'longTerm' ? '长期护理' : bed === 'private' ? '单人病房' : '普通病房'}` }] } : item) };
}
/** 久拖不治或反复误诊会加重病情；慢性病以后还会反复，但不会死亡。 */
export function worsenCondition(condition: MedicalCondition, at: number, markChronic = false): MedicalCondition {
    const worsened: MedicalCondition = {
        ...condition,
        severity: condition.severity === 'mild' ? 'moderate' : 'severe',
    };
    return markChronic ? {
        ...worsened,
        chronic: true,
        recurrenceCount: (condition.recurrenceCount || 0) + 1,
        nextEpisodeAt: at + 2 * DAY,
    } : worsened;
}

export function recurCondition(condition: MedicalCondition, at: number): MedicalCondition {
    return {
        ...condition,
        severity: condition.severity === 'mild' ? 'moderate' : 'severe',
        recurrenceCount: (condition.recurrenceCount || 0) + 1,
        nextEpisodeAt: at + 3 * DAY,
    };
}
export function transferBed(state: HospitalState, visitId: string, bed: NonNullable<HospitalVisit['bed']>, at = Date.now()): HospitalState {
    const visit = state.visits.find(item => item.id === visitId);
    if (!visit || visit.status !== 'admitted') throw new Error('只有住院中的患者可以转病房');
    if (visit.bed === bed) return state;
    const used = state.visits.filter(item => item.status === 'admitted' && item.bed === bed && item.id !== visitId).length;
    if (used >= (state.beds?.[bed] ?? 0)) throw new Error('该病房床位已满');
    const label = bed === 'icu' ? 'ICU' : bed === 'longTerm' ? '长期护理' : bed === 'private' ? '单人病房' : '普通病房';
    const key = `transfer:${visitId}:${Math.floor(at / DAY)}:${bed}`;
    return { ...state, visits: state.visits.map(item => item.id === visitId ? {
        ...item, bed, updatedAt: at,
        wardEvents: [...(item.wardEvents || []).filter(event => event.id !== key), { id: key, at, kind: 'outcome' as const, text: `转入${label}` }],
    } : item) };
}
export function advanceHospitalDay(state: HospitalState, at = Date.now()): { state: HospitalState; fees: Array<{ visitId: string; ownerId: string; amountCents: number; day: number }> } {
    const today = Math.floor(at / DAY);
    const fees: Array<{ visitId: string; ownerId: string; amountCents: number; day: number }> = [];
    let changed = false;
    const visits = state.visits.map(visit => {
        if (visit.status !== 'admitted' || !visit.bed) return visit;
        const start = visit.lastWardDay ?? Math.floor(visit.updatedAt / DAY);
        if (start >= today) return visit;
        changed = true;
        const events = [...(visit.wardEvents || [])];
        for (let day = start + 1; day <= Math.min(today, start + 30); day++) {
            const key = `ward-fee:${visit.id}:${day}`;
            if (events.some(event => event.id === key)) continue;
            const amountCents = BED_DAILY_FEE[visit.bed];
            fees.push({ visitId: visit.id, ownerId: visit.ownerId, amountCents, day });
            events.push({ id: key, at: day * DAY, kind: 'fee', text: '住院日费用待结算', amountCents });
        }
        return { ...visit, lastWardDay: Math.min(today, start + 30), wardEvents: events.slice(-100), updatedAt: at };
    });
    return changed ? { state: { ...state, visits }, fees } : { state, fees };
}
export function processDelayedOutcomes(state: HospitalState, at = Date.now()): HospitalState {
    let reputation = state.reputation ?? 100;
    const visits = state.visits.map(visit => {
        if (!visit.greyRevealAt || visit.greyRevealAt > at || (visit.wardEvents || []).some(e => e.id === `expose:${visit.id}`)) return visit;
        reputation = Math.max(0, reputation - 8);
        return { ...visit, trust: Math.max(0, (visit.trust ?? 60) - 20), wardEvents: [...(visit.wardEvents || []), { id: `expose:${visit.id}`, at, kind: 'grey' as const, text: '患者提出质疑，医院声誉下降' }] };
    });
    return reputation !== (state.reputation ?? 100) ? { ...state, reputation, visits } : state;
}
