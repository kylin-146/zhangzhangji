import type { MedicalCondition, MedicalState } from '../../types';
import { DB } from '../db';
import type { MedicalDisease, MedicalExamId } from './catalog';

export const HOSPITAL_STORAGE_KEY = 'hospital_v1';

export interface HospitalMessage { id: string; role: 'doctor' | 'patient' | 'system'; text: string; at: number }
export interface HospitalOrder { id: string; type: 'exam' | 'prescription' | 'admission' | 'referral' | 'certificate' | 'consent'; label: string; costCents: number; createdAt: number; readyAt: number; status: 'pending' | 'completed' | 'cancelled'; result?: string; paid?: boolean }
export interface HospitalDiagnosisRevision { id: string; diseaseId: string; at: number; final: boolean }
export interface HospitalWardEvent { id: string; at: number; kind: 'round' | 'incident' | 'fee' | 'outcome' | 'grey'; text: string; amountCents?: number }
export interface HospitalVisit {
    messages?: HospitalMessage[];
    orders?: HospitalOrder[];
    diagnoses?: HospitalDiagnosisRevision[];
    wardEvents?: HospitalWardEvent[];
    trust?: number;
    nextFollowUpAt?: number;
    lastWardDay?: number;
    bed?: 'general' | 'private' | 'icu' | 'longTerm';
    greyAction?: 'overcheck' | 'alter-report' | 'red-envelope';
    greyRevealAt?: number;
    treatmentChoice?: 'standard' | 'force' | 'observe';
    paymentIntent?: { diagnosisId: string; channel: string; amountCents: number; bed?: 'general' | 'private' | 'icu' | 'longTerm'; choice: 'standard' | 'force' | 'observe' };
    id: string;
    ownerId: string;
    conditionId: string;
    diseaseId: string;
    diseaseName: string;
    doctorMode: 'doctor' | 'god' | 'self';
    status: 'consulting' | 'treated' | 'admitted' | 'discharged';
    exams: MedicalExamId[];
    diagnosisId?: string;
    /** 有效：按实际疾病治疗；无效：误诊方案完成，原病仍在。 */
    treatmentOutcome?: 'effective' | 'ineffective';
    misdiagnoses: number;
    chargedCents: number;
    paymentChannel?: string;
    treatmentLabel?: string;
    createdAt: number;
    updatedAt: number;
}

export interface MedicalAiLog {
    id: string;
    ownerId: string;
    conditionId: string;
    diseaseId: string;
    diseaseName: string;
    evidence: string;
    sourceRefs: string[];
    createdAt: number;
    status: 'applied' | 'undone';
    mode: 'ai' | 'fallback';
}

export interface HospitalState {
    v: 1;
    visits: HospitalVisit[];
    aiLogs: MedicalAiLog[];
    reputation?: number;
    beds?: { general: number; private: number; icu: number; longTerm: number };
    lastAiScanAt?: number;
    lastAutoArrivalAt?: number;
    settings: {
        autoAi: boolean;
        autoArrivals: boolean;
    };
}

export function defaultMedicalState(): MedicalState {
    return { conditions: [] };
}

export function normalizeMedicalState(value: unknown): MedicalState {
    const source = value && typeof value === 'object' ? value as any : {};
    const conditions: MedicalCondition[] = Array.isArray(source.conditions)
        ? source.conditions
            .filter((item: any) => item && typeof item.id === 'string' && typeof item.diseaseId === 'string' && typeof item.name === 'string')
            .map((item: any): MedicalCondition => ({
                id: String(item.id), diseaseId: String(item.diseaseId), name: String(item.name),
                severity: item.severity === 'severe' || item.severity === 'moderate' ? item.severity : 'mild',
                startedAt: Number.isFinite(item.startedAt) ? item.startedAt : Date.now(),
                source: ['ai', 'doctor', 'god', 'random', 'self'].includes(item.source) ? item.source : 'god',
                ...(typeof item.sourceEventId === 'string' ? { sourceEventId: item.sourceEventId } : {}),
                ...(typeof item.note === 'string' ? { note: item.note } : {}),
                ...(item.hospitalized === true ? { hospitalized: true } : {}),
                ...(Number.isFinite(item.admittedAt) ? { admittedAt: item.admittedAt } : {}),
                ...(Number.isFinite(item.treatedAt) ? { treatedAt: item.treatedAt } : {}),
                ...(Number.isFinite(item.expectedEndAt) ? { expectedEndAt: item.expectedEndAt } : {}),
                ...(item.chronic === true ? { chronic: true } : {}),
                ...(Number.isFinite(item.nextEpisodeAt) ? { nextEpisodeAt: item.nextEpisodeAt } : {}),
                ...(Number.isFinite(item.recurrenceCount) ? { recurrenceCount: Math.max(0, item.recurrenceCount) } : {}),
            }))
            .slice(-30)
        : [];
    return {
        conditions,
        ...(Number.isFinite(source.lastCheckAt) ? { lastCheckAt: source.lastCheckAt } : {}),
        ...(Number.isFinite(source.updatedAt) ? { updatedAt: source.updatedAt } : {}),
    };
}

export function createMedicalCondition(disease: MedicalDisease, source: MedicalCondition['source'], options?: { at?: number; note?: string; sourceEventId?: string }): MedicalCondition {
    const at = options?.at ?? Date.now();
    return {
        id: crypto.randomUUID(), diseaseId: disease.id, name: disease.name, severity: disease.severity,
        startedAt: at, source, ...(options?.note ? { note: options.note } : {}),
        ...(options?.sourceEventId ? { sourceEventId: options.sourceEventId } : {}),
        ...(disease.treatment.durationDays > 0 ? { expectedEndAt: at + disease.treatment.durationDays * 24 * 60 * 60 * 1000 } : {}),
    };
}

export function hasMedicalCondition(state: MedicalState | undefined, diseaseId: string): boolean {
    return (state?.conditions || []).some(condition => condition.diseaseId === diseaseId);
}

export function addMedicalCondition(state: MedicalState | undefined, condition: MedicalCondition, at = Date.now()): MedicalState {
    const current = normalizeMedicalState(state);
    return { ...current, conditions: [...current.conditions.filter(item => item.id !== condition.id), condition].slice(-30), updatedAt: at, lastCheckAt: at };
}

export function removeMedicalCondition(state: MedicalState | undefined, conditionId: string, at = Date.now()): MedicalState {
    const current = normalizeMedicalState(state);
    return { ...current, conditions: current.conditions.filter(item => item.id !== conditionId), updatedAt: at, lastCheckAt: at };
}

export function dischargeMedicalCondition(state: MedicalState | undefined, conditionId: string, at = Date.now()): MedicalState {
    return removeMedicalCondition(state, conditionId, at);
}

/** 误诊住院只是结束此次住院，不能清除患者实际疾病。 */
export function dischargeHospitalCondition(state: MedicalState | undefined, conditionId: string, treatmentEffective: boolean, at = Date.now()): MedicalState {
    if (treatmentEffective) return removeMedicalCondition(state, conditionId, at);
    const current = normalizeMedicalState(state);
    return {
        ...current, updatedAt: at, lastCheckAt: at,
        conditions: current.conditions.map(condition => {
            if (condition.id !== conditionId) return condition;
            const { hospitalized: _hospitalized, admittedAt: _admittedAt, ...remaining } = condition;
            return remaining;
        }),
    };
}

/** 一次收费后即结案；原病仍在时再次接诊必须创建独立门诊与付款单。 */
export function visitForCondition(state: HospitalState, conditionId: string): HospitalVisit | undefined {
    return [...state.visits].reverse().find(visit => visit.conditionId === conditionId && (visit.status === 'consulting' || visit.status === 'admitted'));
}

export function applyHospitalDiagnosis(visit: HospitalVisit, diagnosisId: string, at = Date.now()): HospitalVisit {
    if (visit.status !== 'consulting' || visit.diagnosisId) return visit;
    return { ...visit, diagnosisId, misdiagnoses: visit.misdiagnoses + Number(diagnosisId !== visit.diseaseId), updatedAt: at };
}

export function completeHospitalTreatment(visit: HospitalVisit, chosen: MedicalDisease, amountCents: number, paymentChannel: string, at = Date.now()): HospitalVisit {
    if (visit.status !== 'consulting' || visit.diagnosisId !== chosen.id) throw new Error('门诊诊断与治疗方案不一致');
    return {
        ...visit, status: chosen.treatment.admission ? 'admitted' : 'treated',
        treatmentOutcome: chosen.id === visit.diseaseId ? 'effective' : 'ineffective',
        chargedCents: amountCents, paymentChannel, treatmentLabel: chosen.treatment.label, updatedAt: at,
    };
}

export function defaultHospitalState(): HospitalState {
    return { v: 1, visits: [], aiLogs: [], reputation: 100, beds: { general: 8, private: 2, icu: 2, longTerm: 2 }, settings: { autoAi: true, autoArrivals: true } };
}

export function parseHospitalState(raw: string | null): HospitalState {
    const empty = defaultHospitalState();
    if (!raw) return empty;
    try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return empty;
        const visits: HospitalVisit[] = Array.isArray(data.visits)
            ? data.visits.filter((item: any) => item && typeof item.id === 'string' && typeof item.ownerId === 'string' && typeof item.conditionId === 'string' && typeof item.diseaseId === 'string')
                .map((item: any): HospitalVisit => ({
                    id: String(item.id), ownerId: String(item.ownerId), conditionId: String(item.conditionId),
                    diseaseId: String(item.diseaseId), diseaseName: String(item.diseaseName || item.diseaseId),
                    doctorMode: item.doctorMode === 'god' || item.doctorMode === 'self' ? item.doctorMode : 'doctor',
                    status: ['consulting', 'treated', 'admitted', 'discharged'].includes(item.status) ? item.status : 'consulting',
                    exams: Array.isArray(item.exams) ? item.exams.filter((exam: unknown) => exam === 'body' || exam === 'blood' || exam === 'imaging') : [],
                    messages: Array.isArray(item.messages) ? item.messages.filter((message: any) => typeof message?.id === 'string' && typeof message?.text === 'string' && ['doctor', 'patient', 'system'].includes(message.role)).slice(-150) : [],
                    orders: Array.isArray(item.orders) ? item.orders.filter((order: any) => typeof order?.id === 'string' && typeof order?.label === 'string' && ['exam', 'prescription', 'admission', 'referral', 'certificate', 'consent'].includes(order.type)).slice(-100) : [],
                    diagnoses: Array.isArray(item.diagnoses) ? item.diagnoses.filter((revision: any) => typeof revision?.id === 'string' && typeof revision?.diseaseId === 'string').slice(-30) : [],
                    wardEvents: Array.isArray(item.wardEvents) ? item.wardEvents.filter((entry: any) => typeof entry?.id === 'string' && typeof entry?.text === 'string').slice(-100) : [],
                    ...(Number.isFinite(item.trust) ? { trust: Math.max(0, Math.min(100, item.trust)) } : {}),
                    ...(Number.isFinite(item.nextFollowUpAt) ? { nextFollowUpAt: item.nextFollowUpAt } : {}),
                    ...(Number.isFinite(item.lastWardDay) ? { lastWardDay: item.lastWardDay } : {}),
                    ...(['general', 'private', 'icu', 'longTerm'].includes(item.bed) ? { bed: item.bed } : {}),
                    ...(['overcheck', 'alter-report', 'red-envelope'].includes(item.greyAction) ? { greyAction: item.greyAction } : {}),
                    ...(Number.isFinite(item.greyRevealAt) ? { greyRevealAt: item.greyRevealAt } : {}),
                    ...(['standard', 'force', 'observe'].includes(item.treatmentChoice) ? { treatmentChoice: item.treatmentChoice } : {}),
                    ...(item.paymentIntent && typeof item.paymentIntent.diagnosisId === 'string' && typeof item.paymentIntent.channel === 'string' && Number.isFinite(item.paymentIntent.amountCents) ? { paymentIntent: item.paymentIntent } : {}),
                    ...(typeof item.diagnosisId === 'string' ? { diagnosisId: item.diagnosisId } : {}),
                    ...(['effective', 'ineffective'].includes(item.treatmentOutcome) ? { treatmentOutcome: item.treatmentOutcome as HospitalVisit['treatmentOutcome'] } : {}),
                    misdiagnoses: Number.isFinite(item.misdiagnoses) ? item.misdiagnoses : 0,
                    chargedCents: Number.isFinite(item.chargedCents) ? item.chargedCents : 0,
                    ...(typeof item.paymentChannel === 'string' ? { paymentChannel: item.paymentChannel } : {}),
                    ...(typeof item.treatmentLabel === 'string' ? { treatmentLabel: item.treatmentLabel } : {}),
                    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
                    updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now(),
                })).slice(-300)
            : [];
        const aiLogs: MedicalAiLog[] = Array.isArray(data.aiLogs)
            ? data.aiLogs.filter((item: any) => item && typeof item.id === 'string' && typeof item.ownerId === 'string' && typeof item.diseaseId === 'string')
                .map((item: any): MedicalAiLog => ({
                    id: String(item.id), ownerId: String(item.ownerId), conditionId: String(item.conditionId || ''),
                    diseaseId: String(item.diseaseId), diseaseName: String(item.diseaseName || item.diseaseId),
                    evidence: String(item.evidence || ''), sourceRefs: Array.isArray(item.sourceRefs) ? item.sourceRefs.map(String).slice(0, 20) : [],
                    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
                    status: item.status === 'undone' ? 'undone' : 'applied',
                    mode: item.mode === 'fallback' ? 'fallback' : 'ai',
                })).slice(-500)
            : [];
        return {
            v: 1, visits, aiLogs,
            reputation: Number.isFinite(data.reputation) ? Math.max(0, Math.min(100, data.reputation)) : 100,
            beds: { general: Number.isFinite(data.beds?.general) ? data.beds.general : 8, private: Number.isFinite(data.beds?.private) ? data.beds.private : 2, icu: Number.isFinite(data.beds?.icu) ? data.beds.icu : 2, longTerm: Number.isFinite(data.beds?.longTerm) ? data.beds.longTerm : 2 },
            ...(Number.isFinite(data.lastAiScanAt) ? { lastAiScanAt: data.lastAiScanAt } : {}),
            ...(Number.isFinite(data.lastAutoArrivalAt) ? { lastAutoArrivalAt: data.lastAutoArrivalAt } : {}),
            settings: {
                autoAi: data.settings?.autoAi !== false,
                autoArrivals: data.settings?.autoArrivals !== false,
            },
        };
    } catch {
        return empty;
    }
}

export async function readHospitalState(): Promise<HospitalState> {
    return parseHospitalState(await DB.getAsset(HOSPITAL_STORAGE_KEY));
}

export async function saveHospitalState(state: HospitalState): Promise<void> {
    await DB.saveAsset(HOSPITAL_STORAGE_KEY, JSON.stringify(state));
}

export async function mutateHospitalState(updater: (state: HospitalState) => HospitalState): Promise<HospitalState> {
    const next = updater(await readHospitalState());
    await saveHospitalState(next);
    return next;
}

export function nextVisit(ownerId: string, conditionId: string, diseaseId: string, doctorMode: HospitalVisit['doctorMode']): HospitalVisit {
    const now = Date.now();
    return {
        id: crypto.randomUUID(), ownerId, conditionId, diseaseId, diseaseName: diseaseId,
        doctorMode, status: 'consulting', exams: [], misdiagnoses: 0, chargedCents: 0, createdAt: now, updatedAt: now,
    };
}
