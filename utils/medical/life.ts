import type { LifeRecord } from '../../types';
import { DB } from '../db';
import { getLocalDateKey } from '../localDate';

export const HOSPITAL_LIFE_CHANGED = 'hospital-life-changed';

export type HospitalLifeKind = 'visit' | 'admission' | 'discharge' | 'followup' | 'recovery' | 'grey';

/** 构建一条健康日记（生活记录的“药盒/健康”分册），不写入隐藏病例答案。 */
export function buildHospitalLifeRecord(input: {
    ownerId: string;
    ownerName?: string;
    eventId: string;
    at: number;
    kind: HospitalLifeKind;
    title: string;
    detail: string;
    amountCents?: number;
}): LifeRecord {
    const time = new Date(input.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    return {
        id: `hospital-life:${input.eventId}`,
        module: 'med',
        kind: 'hospital',
        date: getLocalDateKey(new Date(input.at)),
        timestamp: input.at,
        payload: {
            name: input.title,
            time,
            note: input.detail,
            source: 'hospital',
            eventKind: input.kind,
            ...(typeof input.amountCents === 'number' ? { amountCents: input.amountCents } : {}),
        },
        recordedBy: input.ownerId === 'player' ? 'user' : input.ownerId,
        ...(input.ownerId === 'player' ? {} : { recordedByName: input.ownerName || '角色' }),
        reviewStatus: 'confirmed',
        note: input.detail,
    };
}

/** 同一事件使用固定 ID，重试只会覆盖同一条日记，不会重复记录。 */
export async function recordHospitalLifeEvent(input: Parameters<typeof buildHospitalLifeRecord>[0]): Promise<void> {
    await DB.saveLifeRecord(buildHospitalLifeRecord(input));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(HOSPITAL_LIFE_CHANGED));
}
