import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import type { CharacterProfile, MedicalCondition, MedicalState } from '../types';
import { openDB } from '../utils/db';
import { createEconomy, createIndexedDbEconomyStore, type EconomyChannel, type EconomyOwner } from '../utils/xiaoshoujiEconomy';
import {
    COMMON_RANDOM_DISEASE_IDS, MEDICAL_DISEASES, MEDICAL_EXAMS, findDisease,
    type MedicalDisease, type MedicalExamId,
} from '../utils/medical/catalog';
import {
    addMedicalCondition, completeHospitalTreatment, createMedicalCondition,
    defaultHospitalState, dischargeHospitalCondition, hasMedicalCondition, normalizeMedicalState,
    nextVisit, readHospitalState, removeMedicalCondition, saveHospitalState, visitForCondition,
    type HospitalState, type HospitalVisit,
} from '../utils/medical/store';
import {
    collectRecentHealthEvents, detectHealthEvents, fallbackDetectHealthEvents, type HealthFinding,
} from '../utils/medical/ai';
import { recordHospitalMemory } from '../utils/medical/memory';
import { appendConsultMessage, orderExam, completeReadyExams, completeReadyReports, reviseDiagnosis, admitToBed, transferBed, advanceHospitalDay, processDelayedOutcomes, worsenCondition, recurCondition, BED_DAILY_FEE } from '../utils/medical/engine';
import { answerPatientQuestion } from '../utils/medical/patient';
import { recordHospitalLifeEvent, type HospitalLifeKind } from '../utils/medical/life';
import {
    Bed, CaretRight, CheckCircle, FirstAid, GearSix, Heartbeat, Plus, SpinnerGap,
    Stethoscope, TestTube, Trash, UserCircle, WarningCircle,
} from '@phosphor-icons/react';

type Tab = 'clinic' | 'ward' | 'health' | 'settings';
type Mode = 'doctor' | 'god';

const ownerRef = (ownerId: string): EconomyOwner => ownerId === 'player' ? { kind: 'player' } : { kind: 'character', characterId: ownerId };
const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;
const REGISTRATION_FEE_CENTS = 1000;
const AI_SCAN_COOLDOWN_MS = 15 * 60 * 1000;
const RANDOM_ARRIVAL_GAP_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const BED_LABELS: Record<NonNullable<HospitalVisit['bed']>, string> = { general: '普通病房', private: '单人病房', icu: 'ICU', longTerm: '长期护理' };

function examOrder(visit: HospitalVisit, examName: string) {
    return (visit.orders || []).find(order => order.type === 'exam' && order.label === examName);
}

function hasCompletedExam(visit: HospitalVisit): boolean {
    return (visit.orders || []).some(order => order.type === 'exam' && order.status === 'completed');
}

function latestVisitForCondition(visits: HospitalVisit[], conditionId: string): HospitalVisit | undefined {
    return [...visits].reverse().find(visit => visit.conditionId === conditionId);
}

function isDiagnosisKnown(condition: MedicalCondition, visits: HospitalVisit[]): boolean {
    if (!condition.treatedAt) return false;
    const latest = latestVisitForCondition(visits, condition.id);
    return latest?.treatmentOutcome === 'effective' && latest.treatmentChoice !== 'observe';
}

function isRecovering(condition: MedicalCondition, visits: HospitalVisit[], now = Date.now()): boolean {
    if (!condition.treatedAt || !condition.expectedEndAt || condition.expectedEndAt <= now) return false;
    const latest = latestVisitForCondition(visits, condition.id);
    return latest?.treatmentOutcome === 'effective' && latest.treatmentChoice !== 'observe';
}

function consultationTotal(visit: HospitalVisit | undefined, disease: MedicalDisease, choice: NonNullable<HospitalVisit['treatmentChoice']> = 'standard'): number {
    const examCosts = (visit?.exams || []).reduce((sum, id) => sum + (MEDICAL_EXAMS.find(exam => exam.id === id)?.costCents || 0), 0);
    const treatmentCost = choice === 'observe' ? Math.min(2000, disease.treatment.costCents) : disease.treatment.costCents;
    return REGISTRATION_FEE_CENTS + examCosts + treatmentCost;
}

export default function HospitalApp() {
    const { closeApp, addToast, characters, userProfile, updateCharacter, updateUserProfile, apiConfig } = useOS();
    const economy = useMemo(() => createEconomy(createIndexedDbEconomyStore(openDB)), []);
    const [tab, setTab] = useState<Tab>('clinic');
    const [mode, setMode] = useState<Mode>('doctor');
    const [hospital, setHospital] = useState<HospitalState>(() => defaultHospitalState());
    const hospitalRef = useRef(hospital);
    const saveQueue = useRef<Promise<void>>(Promise.resolve());
    const [loaded, setLoaded] = useState(false);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const [scanBusy, setScanBusy] = useState(false);
    const scanBusyRef = useRef(false);
    const randomBusyRef = useRef(false);
    const wardBusyRef = useRef(false);
    const autoCheckStarted = useRef(false);
    const settleRef = useRef<() => Promise<void>>(async () => {});
    const arrivalRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
    const scanRef = useRef<(kind: 'auto' | 'manual') => Promise<void>>(async () => {});
    const [scanMessage, setScanMessage] = useState('');
    const [consultId, setConsultId] = useState<string | null>(null);
    const [arrivalRequest, setArrivalRequest] = useState(0);
    const [consultError, setConsultError] = useState('');
    const [diagnosisChoice, setDiagnosisChoice] = useState('');
    const [question, setQuestion] = useState('');
    const [replyBusy, setReplyBusy] = useState(false);
    const [bedChoice, setBedChoice] = useState<NonNullable<HospitalVisit['bed']>>('general');
    const [treatmentChoice, setTreatmentChoice] = useState<NonNullable<HospitalVisit['treatmentChoice']>>('standard');
    const [paymentChannel, setPaymentChannel] = useState<EconomyChannel>('alipay');
    const [balances, setBalances] = useState<Record<EconomyChannel, number>>({ wechat: 0, alipay: 0, bank: 0 });
    const [godOwner, setGodOwner] = useState('player');
    const [godDisease, setGodDisease] = useState(COMMON_RANDOM_DISEASE_IDS[0] || MEDICAL_DISEASES[0].id);

    const ownerIds = useMemo(() => ['player', ...characters.map(character => character.id)], [characters]);
    const names = useMemo(() => new Map([['player', '我（玩家）'], ...characters.map(character => [character.id, character.name] as const)]), [characters]);

    const commitHospital = useCallback(async (updater: (previous: HospitalState) => HospitalState) => {
        const next = updater(hospitalRef.current);
        hospitalRef.current = next;
        setHospital(next);
        saveQueue.current = saveQueue.current.catch(() => {}).then(() => saveHospitalState(next));
        await saveQueue.current;
    }, []);

    function medicalOf(ownerId: string): MedicalState {
        if (ownerId === 'player') return normalizeMedicalState(userProfile.medical);
        return normalizeMedicalState(characters.find(character => character.id === ownerId)?.medical);
    }

    function setOwnerMedical(ownerId: string, next: MedicalState) {
        if (ownerId === 'player') updateUserProfile({ medical: next });
        else updateCharacter(ownerId, { medical: next });
    }

    function updateOwnerMedical(ownerId: string, updater: (state: MedicalState) => MedicalState) {
        if (ownerId === 'player') updateUserProfile(previous => ({ medical: updater(normalizeMedicalState(previous.medical)) }));
        else updateCharacter(ownerId, previous => ({ medical: updater(normalizeMedicalState(previous.medical)) }));
    }

    async function hasMedicalPayment(commandId: string): Promise<boolean> {
        let afterSequence = 0;
        for (let page = 0; page < 40; page++) {
            const events = await economy.listEvents({ afterSequence, limit: 500 });
            if (events.length === 0) return false;
            if (events.some(event => event.commandId === commandId)) return true;
            const last = events[events.length - 1];
            if (!last || last.sequence <= afterSequence) return false;
            afterSequence = last.sequence;
            if (events.length < 500) return false;
        }
        return false;
    }

    function recordLife(ownerId: string, eventId: string, kind: HospitalLifeKind, title: string, detail: string, at: number, amountCents?: number) {
        void recordHospitalLifeEvent({
            ownerId, ownerName: names.get(ownerId) || '角色', eventId, at, kind, title, detail,
            ...(typeof amountCents === 'number' ? { amountCents } : {}),
        }).catch(() => { /* 健康日记写入失败不能回滚已经完成的诊疗 */ });
    }

    useEffect(() => {
        let alive = true;
        readHospitalState().then(state => {
            if (!alive) return;
            hospitalRef.current = state;
            setHospital(state);
            setLoaded(true);
        }).catch(() => {
            if (!alive) return;
            setLoaded(true);
            addToast('医院档案读取失败', 'error');
        });
        return () => { alive = false; };
    }, [addToast]);

    const selectedVisit = hospital.visits.find(visit => visit.id === consultId);
    const selectedCondition = selectedVisit ? medicalOf(selectedVisit.ownerId).conditions.find(condition => condition.id === selectedVisit.conditionId) : undefined;
    const selectedDisease = selectedCondition ? findDisease(selectedCondition.diseaseId) : undefined;
    const selectedDiagnosis = selectedVisit?.diagnosisId ? findDisease(selectedVisit.diagnosisId) : undefined;
    const selectedDiagnosed = Boolean(selectedDiagnosis);

    useEffect(() => {
        if (!selectedVisit) return;
        let alive = true;
        economy.getBalances(ownerRef(selectedVisit.ownerId)).then(next => {
            if (alive) setBalances(next);
        }).catch(() => { /* 余额读不到时结算会给出明确报错 */ });
        return () => { alive = false; };
    }, [economy, selectedVisit?.ownerId]);

    // 诊断后如果默认账户余额不足，自动换到第一个足够支付的账户，患者仍可在下方手动改选。
    useEffect(() => {
        if (!selectedVisit || !selectedDiagnosis || !selectedDiagnosed || selectedVisit.paymentIntent) return;
        const total = consultationTotal(selectedVisit, selectedDiagnosis, treatmentChoice);
        if ((balances[paymentChannel] || 0) >= total) return;
        const funded = (['alipay', 'wechat', 'bank'] as EconomyChannel[]).find(channel => (balances[channel] || 0) >= total);
        if (funded) setPaymentChannel(funded);
    }, [balances, paymentChannel, selectedVisit, selectedDiagnosis, selectedDiagnosed, treatmentChoice]);

    function openCondition(ownerId: string, conditionId: string) {
        const condition = medicalOf(ownerId).conditions.find(item => item.id === conditionId);
        if (!condition) { addToast('这个病例已经不存在', 'info'); return; }
        setConsultError('');
        const existing = visitForCondition(hospitalRef.current, conditionId);
        if (existing) {
            void updateVisit(existing.id, visit => completeReadyExams(visit));
            setConsultId(existing.id);
            setDiagnosisChoice(existing.paymentIntent?.diagnosisId || existing.diagnosisId || '');
            setPaymentChannel((existing.paymentIntent?.channel as EconomyChannel) || 'alipay');
            setTreatmentChoice(existing.paymentIntent?.choice || existing.treatmentChoice || 'standard');
            setBedChoice(existing.paymentIntent?.bed || existing.bed || 'general');
            return;
        }
        const now = Date.now();
        const base = nextVisit(ownerId, conditionId, condition.diseaseId, mode === 'god' ? 'god' : 'doctor');
        const visit: HospitalVisit = { ...base, diseaseName: condition.name, createdAt: now, updatedAt: now, messages: [{ id: crypto.randomUUID(), role: 'patient', text: `医生您好，我最近${findDisease(condition.diseaseId)?.symptoms[0] || '不太舒服'}。`, at: now }], orders: [], diagnoses: [], wardEvents: [], trust: 60 };
        void commitHospital(previous => ({ ...previous, visits: [...previous.visits, visit].slice(-300) }));
        setConsultId(visit.id);
        setDiagnosisChoice('');
        setPaymentChannel('alipay');
        setTreatmentChoice('standard');
        setBedChoice('general');
    }

    function updateVisit(visitId: string, updater: (visit: HospitalVisit) => HospitalVisit) {
        return commitHospital(previous => ({ ...previous, visits: previous.visits.map(visit => visit.id === visitId ? updater(visit) : visit) }));
    }

    function revealExam(examId: MedicalExamId) {
        const exam = MEDICAL_EXAMS.find(item => item.id === examId);
        if (!selectedVisit || !exam || selectedVisit.paymentIntent || examOrder(selectedVisit, exam.name)) return;
        void updateVisit(selectedVisit.id, visit => orderExam(visit, examId));
    }

    async function askPatient(text = question) {
        const visit = selectedVisit;
        const content = text.trim();
        if (!visit || !content || replyBusy) return;
        setReplyBusy(true); setQuestion('');
        await updateVisit(visit.id, current => appendConsultMessage(current, 'doctor', content));
        try {
            const character = characters.find(item => item.id === visit.ownerId);
            const reply = character ? await answerPatientQuestion(character, userProfile, apiConfig, hospitalRef.current.visits.find(item => item.id === visit.id) || visit, content) : '我不太确定，您可以继续问问我的症状。';
            await updateVisit(visit.id, current => appendConsultMessage(current, 'patient', reply));
        } finally { setReplyBusy(false); }
    }

    function refreshReports() {
        void commitHospital(state => completeReadyReports(state));
    }

    function submitDiagnosis() {
        if (!selectedVisit || !selectedCondition || !selectedDisease) return;
        setConsultError('');
        if (!hasCompletedExam(selectedVisit)) { setConsultError('至少等一项检查报告出来后，再下诊断'); return; }
        if (!diagnosisChoice) { setConsultError('请选择一个诊断'); return; }
        if (selectedVisit.paymentIntent) { setConsultError('已生成缴费单，请完成本次治疗后重新接诊'); return; }
        if (!findDisease(diagnosisChoice)) { setConsultError('请选择有效的诊断'); return; }
        const final = (selectedVisit.orders || []).every(order => order.status === 'completed');
        void updateVisit(selectedVisit.id, visit => reviseDiagnosis(visit, diagnosisChoice, final));
        addToast(final ? '诊断已记入病历，可修正并安排治疗' : '已记录初步诊断，等待检查报告', 'info');
    }

    async function payMedical(ownerId: string, visit: HospitalVisit, disease: MedicalDisease, amountCents: number, serviceName: string, channel: EconomyChannel): Promise<boolean> {
        try {
            await economy.execute({
                type: 'pay-service', actor: ownerRef(ownerId), payment: { kind: 'wallet', channel },
                serviceId: `hospital:${visit.id}`, serviceName, category: 'medical', amountCents,
                note: `${disease.department} · 挂号/检查/治疗`, commandId: `hospital-payment:${visit.id}`, at: Date.now(),
            });
            return true;
        } catch (cause) {
            setConsultError(cause instanceof Error ? cause.message : '医疗缴费失败，请检查余额');
            return false;
        }
    }

    async function finishTreatment() {
        if (!selectedVisit || !selectedCondition || !selectedDiagnosis || !selectedDiagnosed || selectedVisit.status !== 'consulting') return;
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setConsultError('');
        try {
            const intent = selectedVisit.paymentIntent || { diagnosisId: selectedDiagnosis.id, channel: paymentChannel, amountCents: consultationTotal(selectedVisit, selectedDiagnosis, treatmentChoice), bed: bedChoice, choice: treatmentChoice };
            const intendedDiagnosis = findDisease(intent.diagnosisId);
            if (!intendedDiagnosis) throw new Error('治疗方案不可用');
            const amountCents = intent.amountCents;
            const willAdmit = intendedDiagnosis.treatment.admission && intent.choice !== 'observe';
            if (willAdmit) {
                try { admitToBed({ ...hospitalRef.current, visits: hospitalRef.current.visits.map(item => item.id === selectedVisit.id ? { ...item, status: 'admitted' as const } : item) }, selectedVisit.id, intent.bed || 'general'); }
                catch (cause) { setConsultError(cause instanceof Error ? cause.message : '病房床位已满'); return; }
            }
            if (!selectedVisit.paymentIntent) await updateVisit(selectedVisit.id, visit => ({ ...visit, paymentIntent: intent }));
            const paid = await payMedical(selectedVisit.ownerId, selectedVisit, intendedDiagnosis, amountCents, `医院诊疗 · ${intendedDiagnosis.name}`, intent.channel as EconomyChannel);
            if (!paid) {
                if (!selectedVisit.paymentIntent) await updateVisit(selectedVisit.id, visit => ({ ...visit, paymentIntent: undefined }));
                else {
                    // 之前锁定过方案：确认账务里没有这笔付款才解除锁定，避免抹掉已经扣款的恢复现场。
                    try { if (!(await hasMedicalPayment(`hospital-payment:${selectedVisit.id}`))) await updateVisit(selectedVisit.id, visit => ({ ...visit, paymentIntent: undefined })); }
                    catch { /* 账本读取失败时保留锁定，稍后重试 */ }
                }
                return;
            }
            const now = Date.now();
            const treatedVisit = { ...completeHospitalTreatment({ ...selectedVisit, diagnosisId: intent.diagnosisId }, intendedDiagnosis, amountCents, intent.channel, now), status: willAdmit ? 'admitted' as const : 'treated' as const };
            const admitted = willAdmit;
            if (admitted) updateOwnerMedical(selectedVisit.ownerId, state => ({
                ...state, updatedAt: now, lastCheckAt: now,
                conditions: state.conditions.map(condition => condition.id === selectedCondition.id
                    ? { ...condition, hospitalized: true, treatedAt: now, admittedAt: now, ...(intendedDiagnosis.id === selectedVisit.diseaseId ? { chronic: false, nextEpisodeAt: undefined } : {}) } : condition),
            }));
            else if (intendedDiagnosis.id === selectedVisit.diseaseId && intent.choice !== 'observe') updateOwnerMedical(selectedVisit.ownerId, state => ({ ...state, conditions: state.conditions.map(condition => condition.id === selectedCondition.id ? { ...condition, treatedAt: now, expectedEndAt: now + Math.max(1, intendedDiagnosis.treatment.durationDays + (intent.choice === 'force' ? 1 : 0)) * 86_400_000, chronic: false, nextEpisodeAt: undefined } : condition) }));
            await commitHospital(previous => {
                const visits = previous.visits.map(visit => visit.id === selectedVisit.id ? { ...treatedVisit, treatmentChoice: intent.choice, paymentIntent: intent, trust: Math.max(0, (visit.trust ?? 60) - (intent.choice === 'force' ? 15 : 0)), nextFollowUpAt: now + 86_400_000 } : visit);
                const next = { ...previous, visits };
                return admitted ? admitToBed(next, selectedVisit.id, intent.bed || 'general', now) : next;
            });
            const summary = `医院：医生判断我可能是${intendedDiagnosis.name}，${admitted ? '办理住院' : intent.choice === 'observe' ? '先观察后复诊' : '完成门诊治疗'}。${intendedDiagnosis.treatment.medications.length ? `开了${intendedDiagnosis.treatment.medications.join('、')}。` : ''}这次支付 ${money(amountCents)}，后续需要观察效果。`;
            try { await recordHospitalMemory(selectedVisit.ownerId, summary, selectedVisit.id, now); } catch { /* 医院记录已成功，角色记忆可以稍后补写 */ }
            recordLife(selectedVisit.ownerId, `visit:${selectedVisit.id}`, admitted ? 'admission' : 'visit', `医院就诊 · ${intendedDiagnosis.name}`, `${admitted ? `办理住院（${BED_LABELS[intent.bed || 'general']}）` : intent.choice === 'observe' ? '医生建议先观察，到期复诊' : '完成门诊治疗'}，支付 ${money(amountCents)}。`, now, amountCents);
            addToast(admitted ? '已办理住院，病程将在查房中继续观察' : `诊疗已结算 ${money(amountCents)}，请留意后续疗效`, 'success');
            setConsultId(null); setConsultError(''); setTab(admitted ? 'ward' : 'clinic');
        } finally { busyRef.current = false; setBusy(false); }
    }

    async function godFinishTreatment(kind: 'cure' | 'admit') {
        if (!selectedVisit || !selectedCondition || !selectedDisease) return;
        const now = Date.now();
        const visit = selectedVisit;
        setConsultError('');
        if (kind === 'admit'){
            try {
                await commitHospital(state => admitToBed({
                    ...state,
                    visits: state.visits.map(item => item.id === visit.id ? { ...item, status: 'admitted' as const, diagnosisId: selectedCondition.diseaseId, treatmentLabel: '上帝模式收住院', updatedAt: now } : item),
                }, visit.id, 'general', now));
            } catch (cause) {
                setConsultError(cause instanceof Error ? cause.message : '普通病房床位已满');
                return;
            }
            updateOwnerMedical(visit.ownerId, state => ({
                ...state, updatedAt: now, lastCheckAt: now,
                conditions: state.conditions.map(condition => condition.id === selectedCondition.id
                    ? { ...condition, hospitalized: true, treatedAt: now, admittedAt: now } : condition),
            }));
            recordLife(visit.ownerId, `god-admit:${visit.id}`, 'admission', '医院住院 · 收住院', '按医生安排收住院观察。', now);
            addToast('上帝模式已收住院', 'success');
            setConsultId(null); setTab('ward');
            return;
        }
        updateOwnerMedical(visit.ownerId, state => removeMedicalCondition(state, selectedCondition.id, now));
        await updateVisit(visit.id, item => ({ ...item, status: 'treated', diagnosisId: selectedCondition.diseaseId, treatmentLabel: '上帝模式直接治愈', updatedAt: now }));
        try { await recordHospitalMemory(visit.ownerId, `医院：我的${selectedDisease.name}已经被治好，现在没有这个病了。`, `god-cure:${visit.id}`, now); } catch { /* ignore */ }
        recordLife(visit.ownerId, `god-cure:${visit.id}`, 'recovery', '健康变化 · 已治愈', '身体状态已经恢复。', now);
        addToast('上帝模式已治愈', 'success');
        setConsultId(null); setTab('clinic');
    }

    async function settleWardDays() {
        if (wardBusyRef.current) return;
        wardBusyRef.current = true;
        try {
            const at = Date.now();
            const before = hospitalRef.current;
            const withReports = completeReadyReports(before, at);
            const delayed = processDelayedOutcomes(withReports, at);
            const advanced = advanceHospitalDay(delayed, at);
            if (advanced.state !== before) await commitHospital(() => advanced.state);

            const exposures = advanced.state.visits.filter(visit => (visit.wardEvents || []).some(event => event.id === `expose:${visit.id}`)
                && !(before.visits.find(current => current.id === visit.id)?.wardEvents || []).some(event => event.id === `expose:${visit.id}`));
            for (const visit of exposures) {
                if (visit.ownerId !== 'player') await recordHospitalMemory(visit.ownerId, '我对这次就诊的检查或收费产生了质疑，信任感下降。', `expose:${visit.id}`).catch(() => {});
                recordLife(visit.ownerId, `expose:${visit.id}`, 'grey', '就诊后的质疑', '患者对这次就诊的检查或收费提出质疑，医院声誉下降。', at);
            }

            for (const visit of advanced.state.visits.filter(item => item.status === 'admitted')) {
                for (const entry of (visit.wardEvents || []).filter(item => item.kind === 'fee' && item.amountCents && !item.text.includes('已结算'))) {
                    try {
                        await economy.execute({
                            type: 'pay-service', actor: ownerRef(visit.ownerId),
                            payment: { kind: 'wallet', channel: (visit.paymentChannel || 'alipay') as EconomyChannel },
                            serviceId: entry.id, serviceName: '住院日费用', category: 'medical',
                            amountCents: entry.amountCents!, commandId: entry.id, at: entry.at,
                        });
                        await updateVisit(visit.id, item => {
                            const alreadyMarked = item.wardEvents?.some(event => event.id === entry.id && event.text.includes('已结算'));
                            return {
                                ...item,
                                chargedCents: item.chargedCents + (alreadyMarked ? 0 : entry.amountCents!),
                                wardEvents: item.wardEvents?.map(event => event.id === entry.id ? { ...event, text: '住院日费用已结算' } : event),
                            };
                        });
                    } catch { /* 欠费保留待结算，下一次查房可重试同一命令 */ }
                }
            }

            for (const visit of advanced.state.visits.filter(item => item.treatmentOutcome === 'effective' && item.status === 'treated')) {
                const condition = medicalOf(visit.ownerId).conditions.find(item => item.id === visit.conditionId);
                if (condition?.treatedAt && condition.expectedEndAt && condition.expectedEndAt <= at) {
                    updateOwnerMedical(visit.ownerId, state => removeMedicalCondition(state, visit.conditionId, at));
                    await updateVisit(visit.id, current => ({ ...current, nextFollowUpAt: undefined, wardEvents: [...(current.wardEvents || []), { id: `recovery:${visit.id}`, at, kind: 'outcome', text: '疗程结束，复查显示症状缓解' }] }));
                    if (visit.ownerId !== 'player') await recordHospitalMemory(visit.ownerId, '疗程结束，身体恢复了一些。', `recovery:${visit.id}`, at).catch(() => {});
                    recordLife(visit.ownerId, `recovery:${visit.id}`, 'recovery', '疗程结束 · 身体恢复', '完成这一程治疗后，症状已经缓解。继续留意身体变化。', at);
                }
            }

            for (const visit of advanced.state.visits.filter(item => item.treatmentOutcome === 'effective' && item.treatmentChoice === 'observe' && item.nextFollowUpAt && item.nextFollowUpAt <= at && item.status !== 'admitted')) {
                const day = Math.floor(at / DAY_MS);
                const eventId = `observe:${visit.id}:${day}`;
                if (visit.wardEvents?.some(event => event.id === eventId)) continue;
                if (!medicalOf(visit.ownerId).conditions.some(condition => condition.id === visit.conditionId)) continue;
                updateOwnerMedical(visit.ownerId, medical => ({
                    ...medical,
                    conditions: medical.conditions.map(condition => condition.id === visit.conditionId ? worsenCondition(condition, at) : condition),
                }));
                await updateVisit(visit.id, current => ({
                    ...current, nextFollowUpAt: at + DAY_MS, trust: Math.max(0, (current.trust ?? 60) - 5),
                    wardEvents: [...(current.wardEvents || []), { id: eventId, at, kind: 'incident', text: '观察期结束，症状未缓解，患者预约复诊' }],
                }));
                if (visit.ownerId !== 'player') await recordHospitalMemory(visit.ownerId, '观察期结束了，症状没有缓解，我预约了复诊。', eventId, at).catch(() => {});
                recordLife(visit.ownerId, eventId, 'followup', '医院随访 · 症状未缓解', '观察期结束后症状仍然存在，已预约复诊，可能需要进一步处理。', at);
            }

            for (const visit of advanced.state.visits.filter(item => item.treatmentOutcome === 'ineffective' && item.nextFollowUpAt && item.nextFollowUpAt <= at && item.status !== 'admitted')) {
                const day = Math.floor(at / DAY_MS);
                const eventId = `followup:${visit.id}:${day}`;
                if (visit.wardEvents?.some(event => event.id === eventId)) continue;
                if (!medicalOf(visit.ownerId).conditions.some(condition => condition.id === visit.conditionId)) continue;
                const priorFollowUps = (visit.wardEvents || []).filter(event => event.id.startsWith('followup:')).length;
                const chronic = priorFollowUps >= 1;
                updateOwnerMedical(visit.ownerId, medical => ({
                    ...medical,
                    conditions: medical.conditions.map(condition => condition.id === visit.conditionId ? worsenCondition(condition, at, chronic) : condition),
                }));
                await updateVisit(visit.id, current => ({
                    ...current, nextFollowUpAt: at + DAY_MS, trust: Math.max(0, (current.trust ?? 60) - 10),
                    wardEvents: [...(current.wardEvents || []), {
                        id: eventId, at, kind: 'incident',
                        text: chronic ? '症状持续并转为慢性病，后续可能反复发作；请重新评估诊断和治疗' : '治疗后症状加重，患者预约复诊；请重新评估诊断',
                    }],
                }));
                if (visit.ownerId !== 'player') await recordHospitalMemory(visit.ownerId, chronic ? '症状一直没有好转，医生说要按慢性病长期观察，以后还可能复发。' : '治疗后症状没有好转，我预约了复诊。', eventId, at).catch(() => {});
                recordLife(visit.ownerId, eventId, 'followup', chronic ? '医院随访 · 病情转为慢性' : '医院随访 · 症状加重', chronic ? '症状持续未缓解，需要长期观察和复诊，以后可能再次发作。' : '之前治疗后症状没有缓解，已预约复诊并进一步评估。', at);
            }

            // 慢性病会反复出现症状，但不会死亡；严重时由医生安排 ICU 或长期护理。
            for (const ownerId of ownerIds) {
                const conditions = medicalOf(ownerId).conditions;
                const due = conditions.filter(condition => condition.chronic && condition.nextEpisodeAt && condition.nextEpisodeAt <= at);
                if (due.length === 0) continue;
                const eventIds = due.map(condition => `relapse:${condition.id}:${Math.floor(at / DAY_MS)}`);
                updateOwnerMedical(ownerId, medical => ({
                    ...medical,
                    conditions: medical.conditions.map(condition => {
                        if (!condition.chronic || !condition.nextEpisodeAt || condition.nextEpisodeAt > at) return condition;
                        return recurCondition(condition, at);
                    }),
                }));
                for (const id of eventIds) {
                    if (ownerId !== 'player') await recordHospitalMemory(ownerId, '慢性病又复发了，症状比之前更明显，我需要留意身体并考虑复诊。', id, at).catch(() => {});
                    recordLife(ownerId, id, 'followup', '慢性病复发', '慢性病再次出现症状，建议留意身体变化并及时复诊。', at);
                }
            }
        } finally { wardBusyRef.current = false; }
    }

    async function roundWard(visit: HospitalVisit) {
        await settleWardDays();
        const at = Date.now();
        const key = `round:${visit.id}:${Math.floor(at / 86_400_000)}`;
        await updateVisit(visit.id, current => current.wardEvents?.some(event => event.id === key) ? current : { ...current, wardEvents: [...(current.wardEvents || []), { id: key, at, kind: 'round', text: current.treatmentOutcome === 'ineffective' ? '症状仍在，安排复诊和进一步检查' : '病情稳定，继续观察' }], updatedAt: at });
        addToast('已记录今日查房', 'success');
    }

    async function transferWardBed(visit: HospitalVisit, bed: NonNullable<HospitalVisit['bed']>) {
        if (busyRef.current || visit.bed === bed) return;
        busyRef.current = true; setBusy(true);
        try {
            await settleWardDays(); // 先按旧病房结算已经发生的住院日，再换床
            await commitHospital(state => transferBed(state, visit.id, bed));
            recordLife(visit.ownerId, `transfer:${visit.id}:${bed}`, 'admission', `医院住院 · 转入${BED_LABELS[bed]}`, '医生根据病情变化调整了住院病房。', Date.now());
            addToast(`已转入${BED_LABELS[bed]}`, 'success');
        } catch (cause) {
            addToast(cause instanceof Error ? cause.message : '转病房失败', 'error');
        } finally { busyRef.current = false; setBusy(false); }
    }

    async function discharge(ownerId: string, conditionId: string) {
        await settleWardDays();
        const condition = medicalOf(ownerId).conditions.find(item => item.id === conditionId);
        const disease = condition ? findDisease(condition.diseaseId) : undefined;
        if (!condition) return;
        const now = Date.now();
        const visit = [...hospitalRef.current.visits].reverse().find(item => item.conditionId === conditionId && item.status === 'admitted');
        const effective = visit?.treatmentOutcome !== 'ineffective';
        updateOwnerMedical(ownerId, state => dischargeHospitalCondition(state, conditionId, effective, now));
        await commitHospital(previous => ({
            ...previous, visits: previous.visits.map(item => item.id === visit?.id && item.status === 'admitted'
                ? { ...item, status: 'discharged', nextFollowUpAt: now + 86_400_000, updatedAt: now } : item),
        }));
        if (disease) {
            try { await recordHospitalMemory(ownerId, effective ? `医院：我因${disease.name}住院治疗后已经办理出院。` : '医院：住院治疗后症状仍未完全缓解，已办理出院，原有疾病仍需复诊。', `${visit?.id || conditionId}:discharge`, now); } catch { /* ignore */ }
        }
        recordLife(ownerId, `discharge:${visit?.id || conditionId}`, 'discharge', '医院住院 · 办理出院', effective ? '按照医生安排完成此次住院并办理出院，继续观察恢复情况。' : '仍有症状，已办理出院并预约复诊；原病仍需继续处理。', now);
        addToast(effective ? '已办理出院' : '已办理出院，原病仍需复诊', effective ? 'success' : 'info');
    }

    function addGodDisease() {
        if (!names.has(godOwner)) { addToast('找不到这个账户', 'error'); return; }
        const disease = findDisease(godDisease);
        if (!disease) return;
        const current = medicalOf(godOwner);
        if (hasMedicalCondition(current, disease.id)) { addToast('这个疾病已经存在', 'info'); return; }
        const condition = createMedicalCondition(disease, 'god', { note: '上帝模式添加' });
        setOwnerMedical(godOwner, addMedicalCondition(current, condition));
        setScanMessage(`${names.get(godOwner)} 已添加「${disease.name}」`);
        addToast(`已给${names.get(godOwner)}添加${disease.name}`, 'success');
    }

    async function removeConditionAsGod(ownerId: string, conditionId: string) {
        const now = Date.now();
        updateOwnerMedical(ownerId, state => removeMedicalCondition(state, conditionId, now));
        await commitHospital(previous => ({
            ...previous, visits: previous.visits.map(visit => visit.conditionId === conditionId && visit.status !== 'discharged'
                ? { ...visit, status: 'discharged', updatedAt: now } : visit),
        }));
        addToast('已移除疾病状态', 'success');
    }

    async function markHospitalized(ownerId: string, conditionId: string) {
        const now = Date.now();
        const condition = medicalOf(ownerId).conditions.find(item => item.id === conditionId);
        if (!condition) return;
        const existing = [...hospitalRef.current.visits].reverse().find(visit => visit.conditionId === conditionId && visit.status === 'admitted');
        try {
            let nextState = hospitalRef.current;
            if (!existing) {
                const visit: HospitalVisit = { ...nextVisit(ownerId, conditionId, condition.diseaseId, 'god'), status: 'admitted', bed: 'general', diagnosisId: condition.diseaseId, treatmentLabel: '上帝模式收住院', updatedAt: now };
                nextState = admitToBed({ ...nextState, visits: [...nextState.visits, visit] }, visit.id, 'general', now);
            }
            updateOwnerMedical(ownerId, state => ({
                ...state, updatedAt: now, lastCheckAt: now,
                conditions: state.conditions.map(item => item.id === conditionId
                    ? { ...item, hospitalized: true, treatedAt: item.treatedAt || now, admittedAt: item.admittedAt || now } : item),
            }));
            await commitHospital(() => nextState);
            recordLife(ownerId, `god-admit:${conditionId}`, 'admission', '医院住院 · 收住院', '按医生安排收住院观察。', now);
            addToast('已收住院', 'success');
        } catch (cause) {
            addToast(cause instanceof Error ? cause.message : '收住院失败', 'error');
        }
    }

    async function runAutoArrival(force = false): Promise<void> {
        if (randomBusyRef.current || scanBusyRef.current) return;
        const state = hospitalRef.current;
        if (!force && (!state.settings.autoArrivals || (state.lastAutoArrivalAt && Date.now() - state.lastAutoArrivalAt < RANDOM_ARRIVAL_GAP_MS))) return;
        if (characters.length === 0) return;
        randomBusyRef.current = true;
        try {
            const eligible = characters.filter(character => normalizeMedicalState(character.medical).conditions.length === 0);
            const pool = eligible.length ? eligible : characters.filter(character => normalizeMedicalState(character.medical).conditions.length < 2);
            if (pool.length === 0) return;
            const character = pool[Math.floor(Math.random() * pool.length)];
            const allowAdmission = Math.random() < 0.22;
            const poolDiseases = MEDICAL_DISEASES.filter(disease => !disease.tags.includes('pregnancy') && (allowAdmission || !disease.treatment.admission));
            const disease = poolDiseases[Math.floor(Math.random() * poolDiseases.length)];
            if (!disease) return;
            const condition = createMedicalCondition(disease, 'random', { note: '近期身体不适，自行来院候诊' });
            setOwnerMedical(character.id, addMedicalCondition(medicalOf(character.id), condition));
            await commitHospital(previous => ({ ...previous, lastAutoArrivalAt: Date.now() }));
            setScanMessage(`${character.name} 因身体不适来院候诊`);
            addToast(`${character.name} 来院候诊了`, 'info');
        } finally { randomBusyRef.current = false; }
    }

    async function runAiScan(kind: 'auto' | 'manual' = 'manual'): Promise<void> {
        if (scanBusyRef.current || randomBusyRef.current) return;
        scanBusyRef.current = true; setScanBusy(true);
        setScanMessage('正在读取近期事件…');
        try {
            const lastScan = hospitalRef.current.lastAiScanAt;
            const since = lastScan ? lastScan - 5 * 60 * 1000 : Date.now() - 24 * 60 * 60 * 1000;
            const events = await collectRecentHealthEvents(characters, since);
            if (events.length === 0) {
                await commitHospital(previous => ({ ...previous, lastAiScanAt: Date.now() }));
                setScanMessage('没有新的近期事件');
                return;
            }
            setScanMessage(`正在用 AI 检查 ${events.length} 条近期事件…`);
            let findings: HealthFinding[];
            let usedFallback = false;
            try {
                findings = await detectHealthEvents(events, apiConfig);
            } catch {
                usedFallback = true;
                findings = fallbackDetectHealthEvents(events);
            }
            if (findings.some(finding => finding.mode === 'fallback')) usedFallback = true;
            const validOwners = new Set(ownerIds);
            const currentLogs = hospitalRef.current.aiLogs;
            const logKeys = new Set(currentLogs.map(log => `${log.ownerId}:${log.diseaseId}:${log.sourceRefs.slice().sort().join(',')}`));
            const grouped = new Map<string, HealthFinding[]>();
            for (const finding of findings) {
                if (!validOwners.has(finding.ownerId) || !findDisease(finding.diseaseId)) continue;
                const list = grouped.get(finding.ownerId) || [];
                list.push(finding); grouped.set(finding.ownerId, list);
            }
            const logs: typeof currentLogs = [];
            let addedCount = 0;
            for (const [ownerId, ownerFindings] of grouped) {
                let current = medicalOf(ownerId);
                let changed = false;
                for (const finding of ownerFindings) {
                    const disease = findDisease(finding.diseaseId);
                    if (!disease || hasMedicalCondition(current, disease.id)) continue;
                    const key = `${ownerId}:${finding.diseaseId}:${finding.sourceRefs.slice().sort().join(',')}`;
                    if (logKeys.has(key)) continue;
                    if (current.conditions.length >= 6) break;
                    const condition = createMedicalCondition(disease, 'ai', { note: finding.evidence.slice(0, 120), sourceEventId: finding.sourceRefs.join('|') });
                    current = addMedicalCondition(current, condition);
                    changed = true;
                    logs.push({
                        id: crypto.randomUUID(), ownerId, conditionId: condition.id, diseaseId: disease.id, diseaseName: disease.name,
                        evidence: finding.evidence, sourceRefs: finding.sourceRefs, createdAt: Date.now(), status: 'applied', mode: finding.mode,
                    });
                    addedCount += 1;
                    logKeys.add(key);
                }
                if (changed) setOwnerMedical(ownerId, current);
            }
            const now = Date.now();
            await commitHospital(previous => ({
                ...previous, lastAiScanAt: now,
                aiLogs: [...previous.aiLogs, ...logs].slice(-500),
            }));
            setScanMessage(addedCount
                ? `${usedFallback ? '本地规则' : 'AI'}监测到 ${addedCount} 个新的健康状态`
                : '没有发现需要新增的疾病状态');
            if (kind === 'manual' && addedCount > 0) addToast(`健康监测添加了 ${addedCount} 个疾病状态`, 'success');
        } catch (cause) {
            setScanMessage(cause instanceof Error ? cause.message : '健康监测失败');
        } finally {
            scanBusyRef.current = false; setScanBusy(false);
        }
    }

    async function undoAiLog(logId: string) {
        const log = hospitalRef.current.aiLogs.find(item => item.id === logId);
        if (!log) return;
        const condition = medicalOf(log.ownerId).conditions.find(item => item.id === log.conditionId);
        if (condition) {
            updateOwnerMedical(log.ownerId, state => removeMedicalCondition(state, condition.id, Date.now()));
        }
        await commitHospital(previous => ({
            ...previous, aiLogs: previous.aiLogs.map(item => item.id === logId ? { ...item, status: 'undone' } : item),
        }));
        addToast('已撤销这次 AI 添加的疾病状态', 'success');
    }

    async function setHospitalSetting(key: 'autoAi' | 'autoArrivals', value: boolean) {
        await commitHospital(previous => ({ ...previous, settings: { ...previous.settings, [key]: value } }));
    }

    settleRef.current = settleWardDays;
    arrivalRef.current = runAutoArrival;
    scanRef.current = runAiScan;

    useEffect(() => {
        if (!loaded || autoCheckStarted.current) return;
        autoCheckStarted.current = true;
        void settleRef.current();
        const recurring = window.setInterval(() => {
            void settleRef.current();
            if (hospitalRef.current.settings.autoArrivals) void arrivalRef.current();
        }, 60_000);
        const timer = window.setTimeout(() => {
            void (async () => {
                const state = hospitalRef.current;
                if (state.settings.autoAi && (!state.lastAiScanAt || Date.now() - state.lastAiScanAt > AI_SCAN_COOLDOWN_MS)) {
                    await scanRef.current('auto');
                }
                // 等角色健康档案的更新进入下一轮渲染后，再按最新状态决定是否来一位新患者。
                if (hospitalRef.current.settings.autoArrivals) setArrivalRequest(previous => previous + 1);
            })();
        }, 1200);
        return () => { window.clearTimeout(timer); window.clearInterval(recurring); };
    }, [loaded]);

    useEffect(() => {
        if (!loaded || arrivalRequest === 0) return;
        void arrivalRef.current(false);
    }, [arrivalRequest, loaded]);

    useLocalBackHandler(() => {
        if (consultId) { setConsultId(null); setConsultError(''); return true; }
        if (tab !== 'clinic') { setTab('clinic'); return true; }
        closeApp();
        return true;
    }, 45, true);

    const allConditions = useMemo(() => {
        const result: Array<{ ownerId: string; ownerName: string; condition: MedicalCondition }> = [];
        for (const ownerId of ownerIds) {
            for (const condition of medicalOf(ownerId).conditions) {
                result.push({ ownerId, ownerName: names.get(ownerId) || '我', condition });
            }
        }
        return result.sort((a, b) => a.condition.startedAt - b.condition.startedAt);
    }, [ownerIds, names, characters, userProfile]);
    const clinicQueue = allConditions.filter(item => !item.condition.hospitalized && !isRecovering(item.condition, hospital.visits));
    const wardList = allConditions.filter(item => item.condition.hospitalized);
    const activeCount = allConditions.length;
    const healthyCharacters = characters.filter(character => normalizeMedicalState(character.medical).conditions.length === 0).length;

    const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
        { id: 'clinic', label: '门诊', icon: <Stethoscope size={24} /> },
        { id: 'ward', label: '病房', icon: <Bed size={24} /> },
        { id: 'health', label: '健康', icon: <Heartbeat size={24} /> },
        { id: 'settings', label: '设置', icon: <GearSix size={24} /> },
    ];

    function setModeAndToast(next: Mode) {
        setMode(next);
        addToast(next === 'god' ? '已切换到上帝视角' : '已切换回医生模式', 'info');
    }

    function renderHeader() {
        if (consultId) {
            return <header className="flex min-h-12 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2">
                <button type="button" aria-label="返回" onClick={() => { setConsultId(null); setConsultError(''); }} className="grid h-11 w-10 place-items-center rounded-xl text-slate-500"><CaretRight className="rotate-180" size={20} /></button>
                <h1 className="text-base font-semibold">门诊</h1>
            </header>;
        }
        return <header className="shrink-0 bg-[linear-gradient(135deg,#0EA5E9_0%,#14B8A6_100%)] px-4 pb-5 pt-3 text-white">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-2xl bg-white/20"><FirstAid size={23} /></span><div><h1 className="text-xl font-semibold leading-tight">医院</h1><p className="mt-0.5 text-[11px] text-white/70">门诊 · 病房 · 健康档案</p></div></div>
                <div className="flex items-center gap-1 rounded-full bg-white/15 p-1 text-[11px]">
                    <button type="button" aria-pressed={mode === 'doctor'} onClick={() => setModeAndToast('doctor')} className={`rounded-full px-3 py-1.5 ${mode === 'doctor' ? 'bg-white font-semibold text-sky-600' : 'text-white/80'}`}>医生</button>
                    <button type="button" aria-pressed={mode === 'god'} onClick={() => setModeAndToast('god')} className={`rounded-full px-3 py-1.5 ${mode === 'god' ? 'bg-white font-semibold text-sky-600' : 'text-white/80'}`}>上帝</button>
                </div>
            </div>
            <div className="mt-4 flex items-center gap-2 text-[11px] text-white/80"><span>{allConditions.length ? `当前有 ${activeCount} 个疾病状态` : '当前没有疾病状态'}</span><span className="text-white/35">·</span><span>{healthyCharacters}/{characters.length} 位角色健康</span><span className="text-white/35">·</span><span>医院声誉 {hospital.reputation ?? 100}</span></div>
        </header>;
    }

    function renderClinic() {
        return <div className="space-y-4 px-4 pb-6 pt-4">
            {clinicQueue.length === 0 ? <div className="rounded-2xl bg-white px-4 py-10 text-center shadow-sm">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-sky-50 text-sky-500"><Stethoscope size={30} /></span>
                <h2 className="mt-3 font-semibold text-slate-800">今天暂时没有候诊患者</h2>
                <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-slate-400">AI 监测到角色身体不适、或角色不定期来院时会出现在这里；也可以在上帝视角手动添加病例。</p>
                <button type="button" onClick={() => void runAutoArrival(true)} className="mt-4 rounded-full bg-sky-500 px-4 py-2 text-xs font-semibold text-white">让一位角色来院</button>
            </div> : <div className="space-y-3">
                {clinicQueue.map(({ ownerId, ownerName, condition }) => {
                    const disease = findDisease(condition.diseaseId);
                    const latestVisit = latestVisitForCondition(hospital.visits, condition.id);
                    const needsFollowUp = latestVisit?.treatmentOutcome === 'ineffective' || latestVisit?.treatmentChoice === 'observe';
                    return <button type="button" key={`${ownerId}:${condition.id}`} onClick={() => openCondition(ownerId, condition.id)} className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-sm active:bg-slate-50">
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-50 text-sm font-bold text-sky-600">{ownerName.slice(0, 1)}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-800">{ownerName}</span><span className="mt-1 block truncate text-xs text-slate-500">{mode === 'god' && disease ? `${disease.emoji} ${disease.name}` : (disease?.symptoms.slice(0, 2).join('、') || '身体不适')}</span><span className="mt-1 block text-[10px] text-slate-400">{mode === 'god' && disease ? `${disease.department} · ` : ''}{condition.severity === 'severe' ? '重症' : condition.severity === 'moderate' ? '中等' : '轻症'} · {condition.source === 'ai' || condition.source === 'random' ? '系统/来院' : '已登记'}</span></span>
                        <span className="flex shrink-0 items-center text-xs font-medium text-sky-600">{needsFollowUp ? '复诊' : '接诊'}<CaretRight size={16} /></span>
                    </button>;
                })}
            </div>}
            <div className="rounded-2xl bg-white p-4 text-xs leading-5 text-slate-400 shadow-sm"><Heartbeat size={16} className="mb-1 text-sky-500" />医生接诊后可以提问、开检查单、等待报告、修订诊断并安排治疗。患者不知道自己的隐藏病例答案。</div>
        </div>;
    }

    function renderWard() {
        const occupancy = (Object.keys(BED_LABELS) as Array<NonNullable<HospitalVisit['bed']>>).map(bed => {
            const used = hospital.visits.filter(visit => visit.status === 'admitted' && (visit.bed || 'general') === bed).length;
            const total = hospital.beds?.[bed] ?? 0;
            return { bed, label: BED_LABELS[bed], used, total };
        });
        return <div className="space-y-4 px-4 pb-6 pt-4">
            <section className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-3 text-xs shadow-sm">{occupancy.map(item => <div key={item.bed} className="rounded-xl bg-slate-50 px-3 py-2"><span className="text-slate-400">{item.label}</span><span className="float-right font-semibold text-slate-700">{item.used}/{item.total}</span></div>)}</section>
            {wardList.length === 0 ? <div className="rounded-2xl bg-white px-4 py-10 text-center shadow-sm"><span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-indigo-50 text-indigo-500"><Bed size={30} /></span><h2 className="mt-3 font-semibold">病房空闲</h2><p className="mt-1 text-xs leading-5 text-slate-400">需要住院的疾病在门诊诊疗并缴费后会进入这里。</p></div> : <div className="space-y-3">
                {wardList.map(({ ownerId, ownerName, condition }) => {
                    const disease = findDisease(condition.diseaseId);
                    const visit = [...hospital.visits].reverse().find(item => item.conditionId === condition.id && item.status === 'admitted');
                    const diagnosis = visit?.diagnosisId ? findDisease(visit.diagnosisId) : undefined;
                    return <div key={`${ownerId}:${condition.id}`} className="rounded-2xl bg-white p-4 shadow-sm">
                        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-50 text-sm font-bold text-indigo-600">{ownerName.slice(0, 1)}</span><div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold">{ownerName}</h2><p className="mt-1 text-xs text-slate-500">{`按${diagnosis?.name || '待评估'}方案住院 · ${visit?.treatmentLabel || ''} · ${visit?.bed || '普通'}病房`}</p></div><span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-medium text-indigo-600">住院中</span></div>
                        <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-400"><span>入院 {condition.admittedAt ? new Date(condition.admittedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}</span><span className="flex flex-wrap justify-end gap-2">{visit && <select aria-label={`调整${ownerName}的病房`} value={visit.bed || 'general'} disabled={busy} onChange={event => void transferWardBed(visit, event.target.value as NonNullable<HospitalVisit['bed']>)} className="rounded-lg border border-indigo-100 bg-white px-2 py-1 text-[11px] text-indigo-600">{Object.entries(BED_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}{visit && <button type="button" onClick={() => void roundWard(visit)} className="rounded-lg bg-white px-3 py-1.5 font-medium text-indigo-600">今日查房</button>}<button type="button" onClick={() => void discharge(ownerId, condition.id)} className="rounded-lg bg-indigo-500 px-3 py-1.5 font-medium text-white">办理出院</button></span></div>
                        {visit && (visit.wardEvents || []).length > 0 && <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">{(visit.wardEvents || []).slice(-3).reverse().map(event => <p key={event.id} className="text-[11px] text-slate-500">{new Date(event.at).toLocaleDateString('zh-CN')} · {event.text}</p>)}</div>}
                        {visit && <div className="mt-2 text-[11px] text-slate-500">住院费 {money(BED_DAILY_FEE[visit.bed || 'general'])}/天 · 已记录 {(visit.wardEvents || []).filter(event => event.kind === 'round').length} 次查房{(visit.wardEvents || []).filter(event => event.kind === 'fee' && !event.text.includes('已结算')).length > 0 ? ' · 有待结算费用' : ''}</div>}
                        {visit && condition.severity === 'severe' && visit.bed !== 'icu' && visit.bed !== 'longTerm' && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] leading-5 text-rose-700">病情较重，可调整到 ICU 或长期护理。医院只记录重症与慢性状态，不会出现死亡结局。</p>}
                    </div>;
                })}
            </div>}
            <div className="rounded-2xl bg-white p-4 text-xs leading-5 text-slate-400 shadow-sm"><Bed size={16} className="mb-1 text-indigo-500" />手术和需要住院的疾病会在治疗收费后转入病房；出院由医生判断，也可以在上帝的“健康”页直接管理。</div>
        </div>;
    }

    function renderHealth() {
        return <div className="space-y-4 px-4 pb-6 pt-4">
            {mode === 'god' && <section className="space-y-3 rounded-2xl border border-sky-100 bg-sky-50/70 p-4">
                <h2 className="text-sm font-semibold text-sky-700">上帝操作</h2>
                <div className="grid grid-cols-2 gap-2">
                    <select aria-label="上帝操作对象" value={godOwner} onChange={event => setGodOwner(event.target.value)} className="min-h-10 rounded-xl border border-sky-100 bg-white px-2 text-xs text-slate-700">{ownerIds.map(id => <option key={id} value={id}>{names.get(id)}</option>)}</select>
                    <select aria-label="上帝操作疾病" value={godDisease} onChange={event => setGodDisease(event.target.value)} className="min-h-10 rounded-xl border border-sky-100 bg-white px-2 text-xs text-slate-700">{MEDICAL_DISEASES.map(disease => <option key={disease.id} value={disease.id}>{disease.name}</option>)}</select>
                </div>
                <button type="button" onClick={addGodDisease} className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 text-sm font-semibold text-white"><Plus size={17} />给这个账户添加疾病</button>
            </section>}
            {ownerIds.map(ownerId => {
                const ownerName = names.get(ownerId) || '我';
                const conditions = medicalOf(ownerId).conditions;
                return <section key={ownerId} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                    <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-sky-50 text-sky-600"><UserCircle size={20} /></span><div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold">{ownerName}</h2><p className="mt-0.5 text-[11px] text-slate-400">{ownerId === 'player' ? '玩家本人' : '角色'} · {conditions.length ? `${conditions.length} 个健康状态` : '当前健康'}</p></div></div>
                    {conditions.length === 0 ? <p className="px-4 py-4 text-xs text-slate-400">没有疾病、受伤或怀孕状态。</p> : <div className="divide-y divide-slate-100">
                        {conditions.map(condition => {
                            const disease = findDisease(condition.diseaseId);
                            const latestVisit = latestVisitForCondition(hospital.visits, condition.id);
                            const lastMisdiagnosis = latestVisit?.treatmentOutcome === 'ineffective' ? latestVisit : undefined;
                            const wrongDiagnosis = lastMisdiagnosis?.diagnosisId ? findDisease(lastMisdiagnosis.diagnosisId) : undefined;
                            return <div key={condition.id} className="p-4">
                                <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl text-lg" style={{ backgroundColor: `${mode === 'god' || isDiagnosisKnown(condition, hospital.visits) ? disease?.color || '#e2e8f0' : '#cbd5e1'}18` }}>{mode === 'god' || isDiagnosisKnown(condition, hospital.visits) ? disease?.emoji || '🩺' : '🩺'}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{mode === 'god' || isDiagnosisKnown(condition, hospital.visits) ? condition.name : '待诊身体不适'}{condition.hospitalized ? ' · 住院中' : ''}</p><p className="mt-0.5 text-[11px] text-slate-400">{condition.severity === 'severe' ? '重症' : condition.severity === 'moderate' ? '中等' : '轻症'} · {condition.source === 'ai' ? 'AI 监测' : condition.source === 'god' ? '上帝添加' : condition.source === 'random' ? '自行来院' : condition.source === 'doctor' ? '医生诊断' : '自己记录'}{condition.chronic ? ` · 慢性病（已复发 ${condition.recurrenceCount || 0} 次）` : ''}{mode === 'god' && condition.note ? ` · ${condition.note}` : ''}</p></div></div>
                                {lastMisdiagnosis && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">曾误诊为{wrongDiagnosis?.name || lastMisdiagnosis.diagnosisId} · 已按错误方案处理，原病仍需复诊</p>}
                                {condition.chronic && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-700">慢性病 · 已复发 {condition.recurrenceCount || 0} 次{condition.nextEpisodeAt ? ` · 下次风险观察 ${new Date(condition.nextEpisodeAt).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })}` : ''}</p>}
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {mode === 'god' ? <><button type="button" onClick={() => void removeConditionAsGod(ownerId, condition.id)} className="flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] text-slate-600"><Trash size={13} />移除</button>{condition.hospitalized ? <button type="button" onClick={() => void discharge(ownerId, condition.id)} className="rounded-lg bg-indigo-50 px-3 py-1.5 text-[11px] text-indigo-600">办理出院</button> : <button type="button" onClick={() => void markHospitalized(ownerId, condition.id)} className="rounded-lg bg-indigo-50 px-3 py-1.5 text-[11px] text-indigo-600">收住院</button>}</> : <>
                                        {!condition.hospitalized ? isRecovering(condition, hospital.visits) ? <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-700">恢复中</span> : <button type="button" onClick={() => openCondition(ownerId, condition.id)} className="rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-medium text-white">{ownerId === 'player' ? '给自己看诊' : '去门诊看诊'}</button> : <button type="button" onClick={() => setTab('ward')} className="rounded-lg bg-indigo-50 px-3 py-1.5 text-[11px] text-indigo-600">去病房</button>}
                                    </>}
                                </div>
                            </div>;
                        })}
                    </div>}
                </section>;
            })}
            <div className="rounded-2xl bg-white p-4 text-xs leading-5 text-slate-400 shadow-sm"><Heartbeat size={16} className="mb-1 text-sky-500" />这些状态会同步到聊天上下文：角色生病时说话会带症状；住院角色会知道自己在住院。AI 添加的疾病可在设置页的监测记录里撤销。</div>
        </div>;
    }

    function renderSettings() {
        return <div className="space-y-4 px-4 pb-6 pt-4">
            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold">监测与来院</h2>
                <div className="flex items-center justify-between gap-3"><div><p className="text-sm text-slate-700">AI 自动检测事件</p><p className="mt-0.5 text-[11px] text-slate-400">打开医院时扫描近期聊天、查手机、人格模拟和生活记录</p></div><button type="button" aria-pressed={hospital.settings.autoAi} onClick={() => void setHospitalSetting('autoAi', !hospital.settings.autoAi)} className={`relative h-7 w-12 shrink-0 rounded-full p-0.5 transition ${hospital.settings.autoAi ? 'bg-sky-500' : 'bg-slate-200'}`}><span className={`block h-6 w-6 rounded-full bg-white shadow transition ${hospital.settings.autoAi ? 'translate-x-5' : ''}`} /></button></div>
                <div className="flex items-center justify-between gap-3"><div><p className="text-sm text-slate-700">角色不定期来院</p><p className="mt-0.5 text-[11px] text-slate-400">有角色健康时，按本机时间生成候诊患者</p></div><button type="button" aria-pressed={hospital.settings.autoArrivals} onClick={() => void setHospitalSetting('autoArrivals', !hospital.settings.autoArrivals)} className={`relative h-7 w-12 shrink-0 rounded-full p-0.5 transition ${hospital.settings.autoArrivals ? 'bg-sky-500' : 'bg-slate-200'}`}><span className={`block h-6 w-6 rounded-full bg-white shadow transition ${hospital.settings.autoArrivals ? 'translate-x-5' : ''}`} /></button></div>
                <div className="flex flex-wrap gap-2"><button type="button" disabled={scanBusy} onClick={() => void runAiScan('manual')} className="flex min-h-10 items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white disabled:opacity-50">{scanBusy ? <SpinnerGap size={15} className="animate-spin" /> : <Heartbeat size={15} />}{scanBusy ? '监测中…' : '立即检测事件'}</button><button type="button" onClick={() => void runAutoArrival(true)} className="min-h-10 rounded-xl bg-slate-100 px-3 text-xs font-medium text-slate-600">生成一位来院患者</button></div>
                {scanMessage && <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-500">{scanMessage}</p>}
                <p className="text-[11px] leading-5 text-slate-400">打开医院时读取近期事件，医院开启后每分钟检查到期报告与住院日费用；关闭应用后在下次打开时补算。{hospital.lastAiScanAt ? `上次监测：${new Date(hospital.lastAiScanAt).toLocaleString('zh-CN')}` : '尚未完成过监测'}</p>
            </section>
            <section className="rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold">AI 健康监测记录</h2>
                {hospital.aiLogs.length === 0 ? <p className="mt-2 text-xs text-slate-400">还没有 AI 添加的疾病记录。</p> : <div className="mt-2 space-y-2">{hospital.aiLogs.slice(-12).reverse().map(log => <div key={log.id} className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs font-medium text-slate-700">{names.get(log.ownerId) || '角色'} · {mode === 'god' ? log.diseaseName : '健康线索'}</p><p className="mt-1 text-[11px] leading-5 text-slate-400">{mode === 'god' ? (log.evidence || '没有额外说明') : '已将相关主诉加入候诊列表'}</p><p className="mt-1 text-[10px] text-slate-300">{log.mode === 'fallback' ? '本地规则' : 'AI'} · {log.sourceRefs.length} 条事件依据 · {log.status === 'undone' ? '已撤销' : '已生效'}</p></div>{log.status === 'applied' && <button type="button" onClick={() => void undoAiLog(log.id)} className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] text-rose-500">撤销</button>}</div>
                </div>)}</div>}
            </section>
            <section className="rounded-2xl bg-white p-4 text-xs leading-5 text-slate-400 shadow-sm"><TestTube size={16} className="mb-1 text-sky-500" />检查项目：{MEDICAL_EXAMS.map(exam => `${exam.name} ${money(exam.costCents)}`).join(' · ')}。每次门诊治疗收取挂号费、已做检查和治疗费用；角色在自己的虚拟钱包中付款。</section>
        </div>;
    }

    function renderConsult() {
        if (!selectedVisit) return <div className="px-4 py-10 text-center"><p className="text-sm text-slate-500">找不到这次门诊记录。</p><button type="button" onClick={() => setConsultId(null)} className="mt-4 rounded-full bg-sky-500 px-4 py-2 text-xs font-semibold text-white">返回门诊</button></div>;
        if (!selectedCondition || !selectedDisease) return <div className="px-4 py-10 text-center"><p className="text-sm text-slate-500">这个病例已经结束或不存在了。</p><button type="button" onClick={() => setConsultId(null)} className="mt-4 rounded-full bg-sky-500 px-4 py-2 text-xs font-semibold text-white">返回门诊</button></div>;
        const ownerName = names.get(selectedVisit.ownerId) || '患者';
        const billedChoice = selectedVisit.paymentIntent?.choice || treatmentChoice;
        const total = selectedVisit.paymentIntent?.amountCents ?? consultationTotal(selectedVisit, selectedDiagnosis || selectedDisease, billedChoice);
        const examCosts = selectedVisit.exams.reduce((sum, id) => sum + (MEDICAL_EXAMS.find(exam => exam.id === id)?.costCents || 0), 0);
        const treatmentCost = Math.max(0, total - REGISTRATION_FEE_CENTS - examCosts);
        const chiefComplaint = (selectedVisit.messages || []).find(message => message.role === 'patient')?.text || '还没有问诊记录，试着向患者提问。';
        const lockedPayment = Boolean(selectedVisit.paymentIntent);
        const examOrders = (selectedVisit.orders || []).filter(order => order.type === 'exam');
        const diagnosisReady = examOrders.length > 0 && examOrders.every(order => order.status === 'completed');
        const steps = [
            { label: '问诊', done: (selectedVisit.messages || []).some(message => message.role === 'doctor') },
            { label: '检查', done: examOrders.some(order => order.status === 'completed') },
            { label: '诊断', done: Boolean(selectedDiagnosis) },
            { label: '治疗', done: Boolean(selectedVisit.paymentIntent) },
        ];
        return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
            <section className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-sky-50 to-teal-50 text-xl font-bold text-sky-600">{ownerName.slice(0, 1)}</span><div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold">{ownerName}</h2><p className="mt-1 text-xs text-slate-400">{mode === 'god' ? `${selectedDisease.emoji} ${selectedDisease.name} · ${selectedDisease.department}` : '待评估 · 门诊'}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${selectedCondition.severity === 'severe' ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-600'}`}>{selectedCondition.severity === 'severe' ? '重症' : selectedCondition.severity === 'moderate' ? '中等' : '轻症'}</span></div>
                <div className="mt-4 rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-400">主诉</p><p className="mt-1 text-sm leading-6 text-slate-700">{chiefComplaint}</p></div>
                <div className="mt-3 flex items-center gap-1.5" aria-label="接诊进度">{steps.map((step, index) => <span key={step.label} className={`flex items-center gap-1.5 ${index < steps.length - 1 ? 'flex-1' : ''}`}><span className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium ${step.done ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-400'}`}>{step.done && <CheckCircle size={12} />}{step.label}</span>{index < steps.length - 1 && <span className={`h-px flex-1 ${step.done ? 'bg-sky-200' : 'bg-slate-100'}`} />}</span>)}</div>
            </section>
            <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold">面诊对话</h2>
                <div aria-label="面诊记录" className="mt-3 max-h-80 space-y-2 overflow-y-auto">{(selectedVisit.messages || []).map(message => <p key={message.id} className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-5 ${message.role === 'doctor' ? 'ml-auto bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-700'}`}>{message.text}</p>)}{replyBusy && <p className="text-xs text-slate-400">患者正在回答…</p>}</div>
                <div className="mt-3 flex flex-wrap gap-2">{['从什么时候开始不舒服？', '还有哪些症状？', '最近做过什么检查？', '以前有药物过敏吗？'].map(prompt => <button key={prompt} type="button" disabled={replyBusy} onClick={() => void askPatient(prompt)} className="rounded-full border border-sky-100 px-2 py-1 text-[11px] text-sky-600">{prompt}</button>)}</div>
                <form className="mt-3 flex gap-2" onSubmit={event => { event.preventDefault(); void askPatient(); }}><input aria-label="向患者提问" value={question} onChange={event => setQuestion(event.target.value)} placeholder="询问症状、病史、用药…" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-sm" /><button type="submit" disabled={replyBusy || !question.trim()} className="rounded-xl bg-sky-500 px-3 py-2 text-xs text-white disabled:opacity-40">发送</button></form>
            </section>
            <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="flex items-center gap-2 text-sm font-semibold"><TestTube size={18} className="text-sky-500" />检查单 <button type="button" onClick={refreshReports} className="ml-auto text-xs font-normal text-sky-600">刷新报告</button></h2>
                <div className="mt-3 space-y-2">{MEDICAL_EXAMS.map(exam => {
                    const order = examOrder(selectedVisit, exam.name);
                    const done = order?.status === 'completed';
                    const pending = order?.status === 'pending';
                    return <div key={exam.id} className="rounded-xl border border-slate-100 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <button type="button" disabled={Boolean(order) || lockedPayment} onClick={() => revealExam(exam.id)} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${order ? 'bg-slate-100 text-slate-400' : 'bg-sky-50 text-sky-600'} disabled:opacity-60`}>{done ? '已完成' : pending ? '等待报告' : order ? '已开单' : `做${exam.name}`}</button>
                            <span className="text-[11px] text-slate-400">{exam.costCents ? money(exam.costCents) : '免费'}</span>
                        </div>
                        {done && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">{order?.result}</p>}
                        {pending && order && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-700">报告处理中，预计 {new Date(order.readyAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 后完成，可点“刷新报告”。</p>}
                    </div>;
                })}</div>
            </section>
            <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
                <h2 className="flex items-center gap-2 text-sm font-semibold"><Stethoscope size={18} className="text-sky-500" />诊断与治疗</h2>
                {selectedDiagnosis && <div className="mt-3 rounded-xl bg-sky-50 px-3 py-3"><p className="flex items-center gap-1.5 text-sm font-semibold text-sky-700"><CheckCircle size={18} />{diagnosisReady ? '当前诊断' : '初步诊断'}：{selectedDiagnosis.name}</p><p className="mt-1 text-xs leading-5 text-sky-700/75">{lockedPayment ? '本次缴费方案已锁定，治疗结束后可重新接诊评估。' : '可继续问诊或修改诊断；治疗效果在随访和查房时体现。'}</p></div>}
                <div className="mt-3 space-y-2">
                    <select aria-label="选择诊断" disabled={lockedPayment} value={diagnosisChoice} onChange={event => setDiagnosisChoice(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"><option value="">请选择诊断</option>{MEDICAL_DISEASES.map(disease => <option key={disease.id} value={disease.id}>{disease.name} · {disease.department}</option>)}</select>
                    <button type="button" disabled={!hasCompletedExam(selectedVisit) || !diagnosisChoice || lockedPayment} onClick={submitDiagnosis} className="min-h-10 w-full rounded-xl bg-slate-800 text-xs font-semibold text-white disabled:opacity-40">{selectedDiagnosis ? '修正诊断' : '提交诊断'}</button>
                    {(selectedVisit.diagnoses || []).length > 0 && <p className="text-[11px] text-slate-400">诊断修订记录：{(selectedVisit.diagnoses || []).map(item => findDisease(item.diseaseId)?.name).join(' → ')}</p>}
                </div>
                {consultError && <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-700"><WarningCircle size={16} className="mt-0.5 shrink-0" />{consultError}</p>}
                {selectedDiagnosis && <>
                    <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500"><div className="flex justify-between"><span>挂号费</span><span>{money(REGISTRATION_FEE_CENTS)}</span></div><div className="flex justify-between"><span>检查费</span><span>{money(examCosts)}</span></div><div className="flex justify-between"><span>治疗费</span><span>{money(treatmentCost)}</span></div><div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-semibold text-slate-800"><span>合计</span><span>{money(total)}</span></div></div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs"><label>处理方式<select aria-label="处理方式" disabled={lockedPayment} value={treatmentChoice} onChange={event => setTreatmentChoice(event.target.value as NonNullable<HospitalVisit['treatmentChoice']>)} className="mt-1 w-full rounded-lg border p-2"><option value="standard">标准治疗</option><option value="force">强行治疗</option><option value="observe">观察后复诊</option></select></label>{selectedDiagnosis.treatment.admission && treatmentChoice !== 'observe' && <label>安排病房<select aria-label="安排病房" disabled={lockedPayment} value={bedChoice} onChange={event => setBedChoice(event.target.value as NonNullable<HospitalVisit['bed']>)} className="mt-1 w-full rounded-lg border p-2"><option value="general">普通病房</option><option value="private">单人病房</option><option value="icu">ICU</option><option value="longTerm">长期护理</option></select></label>}</div>
                    <label className="mt-3 block text-xs text-slate-500">患者扣款账户<select aria-label="患者扣款账户" disabled={lockedPayment} value={paymentChannel} onChange={event => setPaymentChannel(event.target.value as EconomyChannel)} className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-700"><option value="alipay">支付宝 {money(balances.alipay)}</option><option value="wechat">微信 {money(balances.wechat)}</option><option value="bank">银行卡 {money(balances.bank)}</option></select></label>
                    <div className="mt-2 flex flex-wrap gap-2">{(['overcheck', 'alter-report', 'red-envelope'] as const).map((choice, i) => <button key={choice} type="button" onClick={() => void updateVisit(selectedVisit.id, visit => ({ ...visit, greyAction: choice, greyRevealAt: Date.now() + 86_400_000, updatedAt: Date.now() }))} className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-700">{['过度检查', '篡改报告', '收红包'][i]}{selectedVisit.greyAction === choice ? ' ✓' : ''}</button>)}</div>
                    <button type="button" disabled={busy} onClick={() => void finishTreatment()} className="mt-3 min-h-11 w-full rounded-xl bg-sky-500 text-sm font-semibold text-white disabled:opacity-50">{busy ? '正在缴费与记录…' : lockedPayment ? `重试本次结算 · ${money(total)}` : treatmentChoice === 'observe' ? `缴费并观察 · ${money(total)}` : selectedDiagnosis.treatment.admission ? `缴费并办理住院 · ${money(total)}` : `缴费并完成治疗 · ${money(total)}`}</button>
                    {mode === 'god' && <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => void godFinishTreatment('cure')} className="min-h-10 rounded-xl bg-slate-100 text-xs text-slate-600">上帝：直接治愈</button><button type="button" onClick={() => void godFinishTreatment('admit')} className="min-h-10 rounded-xl bg-indigo-50 text-xs text-indigo-600">上帝：直接收住院</button></div>}
                </>}
            </section>
            {mode === 'god' && !selectedDiagnosed && <section className="mt-4 flex gap-2"><button type="button" onClick={() => void godFinishTreatment('cure')} className="min-h-10 flex-1 rounded-xl bg-slate-100 text-xs text-slate-600">上帝：直接治愈</button><button type="button" onClick={() => void godFinishTreatment('admit')} className="min-h-10 flex-1 rounded-xl bg-indigo-50 text-xs text-indigo-600">上帝：直接收住院</button></section>}
        </div>;
    }

    if (!loaded) return <main className="flex h-full items-center justify-center bg-[#F4F8FB] text-sm text-slate-400" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}><SpinnerGap className="mr-2 animate-spin" size={18} />正在读取医院档案…</main>;

    return <main className="flex h-full min-h-0 flex-col bg-[#F4F8FB] text-slate-900" style={{ paddingTop: 'var(--chrome-top)', paddingBottom: 'var(--safe-bottom)' }}>
        {renderHeader()}
        <div className="min-h-0 flex-1 overflow-y-auto">
            {consultId ? renderConsult() : tab === 'clinic' ? renderClinic() : tab === 'ward' ? renderWard() : tab === 'health' ? renderHealth() : renderSettings()}
        </div>
        {!consultId && <nav className="grid shrink-0 grid-cols-4 border-t border-slate-200 bg-white/95 px-2 pb-1 pt-1" aria-label="医院主导航">{navItems.map(item => <button key={item.id} type="button" aria-current={tab === item.id ? 'page' : undefined} onClick={() => setTab(item.id)} className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] ${tab === item.id ? 'font-semibold text-sky-600' : 'text-slate-400'}`}>{item.icon}{item.label}</button>)}</nav>}
    </main>;
}
