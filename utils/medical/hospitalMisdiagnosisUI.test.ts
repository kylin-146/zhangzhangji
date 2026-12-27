// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HospitalApp from '../../apps/HospitalApp';
import { findDisease } from './catalog';
import { createMedicalCondition, defaultHospitalState, readHospitalState, saveHospitalState } from './store';

const testState = vi.hoisted(() => ({
    characters: [] as any[],
    userProfile: { id: 'player', name: '我', medical: { conditions: [] } } as any,
    payments: vi.fn(async (_command: any) => ({})),
    hospital: '' as string,
    addToast: vi.fn(),
    closeApp: vi.fn(),
    lifeRecords: [] as any[],
}));
vi.mock('./store', async importOriginal => {
    const original = await importOriginal<typeof import('./store')>();
    return {
        ...original,
        readHospitalState: async () => original.parseHospitalState(testState.hospital),
        saveHospitalState: async (state: any) => { testState.hospital = JSON.stringify(state); },
    };
});
vi.mock('../../context/OSContext', () => ({ useOS: () => ({
    characters: testState.characters, userProfile: testState.userProfile,
    updateCharacter: (id: string, patch: any) => { testState.characters = testState.characters.map(character => character.id === id ? { ...character, ...(typeof patch === 'function' ? patch(character) : patch) } : character); },
    updateUserProfile: (patch: any) => { testState.userProfile = { ...testState.userProfile, ...(typeof patch === 'function' ? patch(testState.userProfile) : patch) }; },
    closeApp: testState.closeApp, addToast: testState.addToast, apiConfig: {},
}) }));
vi.mock('../../hooks/useLocalBackHandler', () => ({ useLocalBackHandler: () => {} }));
vi.mock('./memory', () => ({ recordHospitalMemory: vi.fn(async () => {}) }));
vi.mock('./life', () => ({ recordHospitalLifeEvent: vi.fn(async (input: any) => { testState.lifeRecords.push(input); }) }));
vi.mock('../xiaoshoujiEconomy', () => ({
    createEconomy: () => ({ getBalances: async () => ({ alipay: 500000, wechat: 500000, bank: 500000 }), execute: testState.payments }),
    createIndexedDbEconomyStore: () => ({}),
}));

let host: HTMLDivElement;
let root: Root;
const button = (text: string) => Array.from(host.querySelectorAll('button')).find(item => item.textContent?.includes(text))!;
async function click(text: string) { const target = button(text); expect(target, `缺少按钮 ${text}`).toBeTruthy(); await act(async () => { target.click(); }); }
async function render() { await act(async () => { root.render(React.createElement(HospitalApp)); }); }
async function diagnosis(diseaseId: string) {
    await click('做查体');
    await act(async () => {
        const select = host.querySelector<HTMLSelectElement>('select[aria-label="选择诊断"]')!;
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
        setter.call(select, diseaseId);
        select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click('提交诊断');
}

beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    testState.payments.mockClear();
    testState.lifeRecords.length = 0;
    const condition = createMedicalCondition(findDisease('flu')!, 'random');
    testState.characters = [{ id: 'patient', name: '患者甲', medical: { conditions: [condition] } }];
    testState.userProfile = { id: 'player', name: '我', medical: { conditions: [] } };
    await saveHospitalState({ ...defaultHospitalState(), settings: { autoAi: false, autoArrivals: false } });
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await render();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe('医院误诊界面流程', () => {
    it('医生能聊天、安排检查，诊断前不显示病例答案', async () => {
        await click('接诊');
        expect(host.textContent).not.toContain('当前诊断：流感');
        await click('从什么时候开始不舒服？');
        const visit = (await readHospitalState()).visits[0];
        expect(visit.messages?.map(message => message.role)).toEqual(['patient', 'doctor', 'patient']);
        expect(visit.messages?.[2].text.length).toBeGreaterThan(0);
        await click('做血常规');
        expect((await readHospitalState()).visits[0].orders?.[0]).toMatchObject({ type: 'exam', status: 'pending' });
        expect(host.textContent).toContain('报告处理中');
    });
    it('误诊后能付错误方案费用，原病保留且复诊重新收费并治愈', async () => {
        await click('接诊');
        await diagnosis('cold');
        expect(host.textContent).toContain('当前诊断：感冒');
        expect(host.textContent).not.toContain('已判定误诊');
        expect(host.textContent).toContain('¥48.00');
        await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="返回"]')!.click(); });
        await click('接诊');
        expect(host.textContent).toContain('当前诊断：感冒');
        expect(host.textContent).not.toContain('已判定误诊');
        await click('缴费并完成治疗');
        expect(testState.payments).toHaveBeenCalledTimes(1);
        const firstCommand = testState.payments.mock.calls[0][0];
        expect(firstCommand.amountCents).toBe(4800);
        expect(testState.characters[0].medical.conditions).toHaveLength(1);
        let visits = (await readHospitalState()).visits;
        expect(visits[0]).toMatchObject({ status: 'treated', diagnosisId: 'cold', treatmentOutcome: 'ineffective', misdiagnoses: 1 });
        await click('复诊');
        await diagnosis('flu');
        expect(host.textContent).toContain('当前诊断：流感');
        await click('缴费并完成治疗');
        expect(testState.payments).toHaveBeenCalledTimes(2);
        const secondCommand = testState.payments.mock.calls[1][0];
        expect(secondCommand.commandId).not.toBe(firstCommand.commandId);
        expect(secondCommand.amountCents).toBe(10800);
        expect(testState.lifeRecords.some(record => record.kind === 'visit' && record.ownerId === 'patient')).toBe(true);
        expect(testState.characters[0].medical.conditions).toHaveLength(1);
        expect(testState.characters[0].medical.conditions[0].treatedAt).toBeTypeOf('number');
        visits = (await readHospitalState()).visits;
        expect(visits).toHaveLength(2);
        expect(visits[1]).toMatchObject({ status: 'treated', diagnosisId: 'flu', treatmentOutcome: 'effective' });
    });

    it('缴费失败不推进治疗，重试沿用同一笔单据编号', async () => {
        await click('接诊');
        await diagnosis('flu');
        testState.payments.mockRejectedValueOnce(new Error('余额不足'));
        await click('缴费并完成治疗');
        expect(testState.payments).toHaveBeenCalledTimes(1);
        let visit = (await readHospitalState()).visits[0];
        expect(visit.status).toBe('consulting');
        expect(visit.paymentIntent).toBeUndefined();
        expect(host.textContent).toContain('余额不足');
        await click('缴费并完成治疗');
        expect(testState.payments).toHaveBeenCalledTimes(2);
        expect(testState.payments.mock.calls[1][0].commandId).toBe(testState.payments.mock.calls[0][0].commandId);
        visit = (await readHospitalState()).visits[0];
        expect(visit.status).toBe('treated');
        expect(visit.treatmentOutcome).toBe('effective');
    });

    it('选择观察后复诊只收观察费，不把患者收进病房', async () => {
        await click('接诊');
        await diagnosis('pneumonia');
        await act(async () => {
            const select = host.querySelector<HTMLSelectElement>('select[aria-label="处理方式"]')!;
            const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
            setter.call(select, 'observe');
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(host.textContent).toContain('缴费并观察');
        await click('缴费并观察');
        const command = testState.payments.mock.calls[0][0];
        expect(command.amountCents).toBe(1000 + Math.min(2000, findDisease('pneumonia')!.treatment.costCents));
        expect(testState.characters[0].medical.conditions[0].hospitalized).toBeUndefined();
        const visit = (await readHospitalState()).visits[0];
        expect(visit).toMatchObject({ status: 'treated', diagnosisId: 'pneumonia', treatmentChoice: 'observe', treatmentOutcome: 'ineffective' });
    });

    it('误诊方案住院后出院时保留原病且可重新接诊', async () => {
        await click('接诊');
        await diagnosis('pneumonia');
        expect(host.textContent).toContain('当前诊断：肺炎');
        expect(host.textContent).not.toContain('已判定误诊');
        await click('缴费并办理住院');
        expect(testState.characters[0].medical.conditions[0].hospitalized).toBe(true);
        expect((await readHospitalState()).visits[0]).toMatchObject({ status: 'admitted', treatmentOutcome: 'ineffective' });
        await click('办理出院');
        await render();
        expect(testState.characters[0].medical.conditions[0].hospitalized).toBeUndefined();
        expect(testState.characters[0].medical.conditions).toHaveLength(1);
        expect((await readHospitalState()).visits[0].status).toBe('discharged');
        await click('门诊');
        expect(host.textContent).toContain('复诊');
    });
});
