import { describe, expect, it } from 'vitest';
import { findDisease } from './catalog';
import { buildCharacterMedicalContext, buildUserMedicalContext } from './context';
import {
    addMedicalCondition, createMedicalCondition, hasMedicalCondition, normalizeMedicalState, parseHospitalState,
    removeMedicalCondition,
} from './store';
import { fallbackDetectHealthEvents, type HealthEventSnippet } from './ai';

function event(ownerId: string, text: string, id = 'e1'): HealthEventSnippet {
    return { id, ownerId, ownerName: ownerId, at: Date.now(), source: 'chat', text };
}

describe('medical catalog and state', () => {
    it('covers outpatient, admission, surgery and pregnancy diseases', () => {
        const all = ['感冒', '肺炎', '阑尾炎', '怀孕', '妊娠高血压', '桡骨骨折'].map(name => findDisease(name === '感冒' ? 'cold' : name === '肺炎' ? 'pneumonia' : name === '阑尾炎' ? 'appendicitis' : name === '怀孕' ? 'pregnancy' : name === '妊娠高血压' ? 'preeclampsia' : 'fracture'));
        expect(all.every(Boolean)).toBe(true);
        expect(findDisease('pneumonia')?.treatment.admission).toBe(true);
        expect(findDisease('appendicitis')?.treatment.surgery).toBe(true);
        expect(findDisease('pregnancy')?.tags).toContain('pregnancy');
        expect(findDisease('cold')?.treatment.admission).toBe(false);
    });

    it('normalizes bad medical data without throwing', () => {
        expect(normalizeMedicalState(null).conditions).toEqual([]);
        expect(normalizeMedicalState({ conditions: [{ id: 'a', diseaseId: 'cold', name: '感冒', severity: 'weird', startedAt: 1, source: 'x' }] })).toMatchObject({
            conditions: [{ id: 'a', diseaseId: 'cold', severity: 'mild', source: 'god' }],
        });
        expect(parseHospitalState('{bad json').visits).toEqual([]);
    });

    it('adds, detects and removes conditions by id', () => {
        const disease = findDisease('flu')!;
        const condition = createMedicalCondition(disease, 'ai', { note: '高热', sourceEventId: 'chat:1:2' });
        let state = addMedicalCondition(undefined, condition);
        expect(hasMedicalCondition(state, 'flu')).toBe(true);
        expect(state.conditions).toHaveLength(1);
        expect(condition.sourceEventId).toBe('chat:1:2');
        state = removeMedicalCondition(state, condition.id);
        expect(state.conditions).toHaveLength(0);
        expect(hasMedicalCondition(state, 'flu')).toBe(false);
    });
});

describe('health context', () => {
    it('injects condition and hospitalization into character and user context', () => {
        const condition = createMedicalCondition(findDisease('pneumonia')!, 'ai');
        condition.hospitalized = true;
        const state = addMedicalCondition(undefined, condition);
        const characterContext = buildCharacterMedicalContext(state);
        expect(characterContext).toContain('身体不适');
        expect(characterContext).not.toContain('肺炎');
        expect(characterContext).toContain('住院');
        const userContext = buildUserMedicalContext(state, '阿明');
        expect(userContext).toContain('阿明');
        expect(userContext).toContain('身体不适');
        expect(buildCharacterMedicalContext(undefined)).toBe('');
    });
});

describe('fallback health event detector', () => {
    it('extracts clear illness events and ignores ordinary messages', () => {
        const findings = fallbackDetectHealthEvents([
            event('player', '我今天发烧了，还有点咳嗽', 'player-1'),
            event('char-a', '肚子好痛，一直拉肚子', 'char-1'),
            event('char-b', '今天天气不错，去散步')
        ]);
        expect(findings.map(item => [item.ownerId, item.diseaseId])).toEqual(expect.arrayContaining([
            ['player', 'cold'], ['char-a', 'gastroenteritis'],
        ]));
        // “咳嗽”不算明确疾病；玩家高烧/咳嗽时由流感规则优先命中一个状态，避免同一条消息堆多个病。
        expect(findings.filter(item => item.ownerId === 'player')).toHaveLength(1);
        expect(findings.some(item => item.ownerId === 'char-b')).toBe(false);
    });

    it('recognizes high fever, pregnancy and injury clues', () => {
        expect(fallbackDetectHealthEvents([event('a', '高烧 39 度')])[0].diseaseId).toBe('flu');
        expect(fallbackDetectHealthEvents([event('a', '验孕阳性，可能怀孕了')])[0].diseaseId).toBe('pregnancy');
        expect(fallbackDetectHealthEvents([event('a', '摔伤后骨折去医院了')])[0].diseaseId).toBe('fracture');
    });
});
