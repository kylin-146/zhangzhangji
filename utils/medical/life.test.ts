import { describe, expect, it } from 'vitest';
import { buildHospitalLifeRecord } from './life';

describe('医院健康日记联动', () => {
    it('就诊结果写入生活记录，固定事件 ID，角色记在角色名下', () => {
        const record = buildHospitalLifeRecord({
            ownerId: 'patient', ownerName: '患者甲', eventId: 'visit:v1', at: new Date(2026, 11, 26, 8, 30).getTime(),
            kind: 'visit', title: '医院就诊 · 流感', detail: '完成门诊治疗。', amountCents: 10800,
        });
        expect(record).toMatchObject({
            id: 'hospital-life:visit:v1', module: 'med', kind: 'hospital', date: '2026-12-26',
            recordedBy: 'patient', recordedByName: '患者甲', reviewStatus: 'confirmed',
            payload: { name: '医院就诊 · 流感', source: 'hospital', eventKind: 'visit', amountCents: 10800 },
        });
        expect(record.note).toBe('完成门诊治疗。');
    });
    it('玩家本人的记录归为用户手记', () => {
        const record = buildHospitalLifeRecord({ ownerId: 'player', eventId: 'god-cure:v1', at: Date.now(), kind: 'recovery', title: '健康变化', detail: '恢复' });
        expect(record.recordedBy).toBe('user');
        expect(record.recordedByName).toBeUndefined();
    });
});
