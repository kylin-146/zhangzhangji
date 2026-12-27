import type { MedicalCondition, MedicalState } from '../../types';

function conditionState(condition: MedicalCondition): string {
    if (condition.hospitalized) return '住院中';
    if (condition.treatedAt) return '治疗中';
    return '尚未治疗';
}

export function describeMedicalCondition(condition: MedicalCondition): string {
    const level = condition.severity === 'severe' ? '重症' : condition.severity === 'moderate' ? '中等' : '轻症';
    return `${condition.treatedAt ? condition.name : '身体不适'}（${level}，${conditionState(condition)}${condition.note ? `，${condition.note}` : ''}）`;
}

export function buildCharacterMedicalContext(state: MedicalState | undefined): string {
    const conditions = state?.conditions || [];
    if (!conditions.length) return '';
    let context = `### 当前身体状况 (Medical)\n你目前有以下身体状况，它们会真实影响你的体力、语气和行动，不是别人故事里的病：\n`;
    for (const condition of conditions) {
        context += `- ${describeMedicalCondition(condition)}\n`;
    }
    if (conditions.some(condition => condition.hospitalized)) {
        context += `- 你正在住院，不能假装已经痊愈或擅自离开病房；需要按医生安排配合治疗。\n`;
    } else if (conditions.some(condition => condition.treatedAt)) {
        context += `- 你正在恢复期，可以说说治疗后好了一些，但不要编造已经完全康复。\n`;
    }
    context += `（以上是身体状况，不是情绪 Buff；按它自然调整回应，不要突然变成医生口吻。）\n\n`;
    return context;
}

export function buildUserMedicalContext(state: MedicalState | undefined, userName: string): string {
    const conditions = state?.conditions || [];
    if (!conditions.length) return '';
    let context = `### ${userName} 当前身体状况 (User Medical)\n`;
    context += `- ${userName} 目前：${conditions.map(describeMedicalCondition).join('；')}\n`;
    if (conditions.some(condition => condition.hospitalized)) {
        context += `- ${userName} 正在住院，请把这一点当作现实状态，不要说成已经出院或完全没事。\n`;
    }
    context += `- 用关心真实的人的方式对待，但不要反复追问病情，也不要编造尚未发生的治疗结果。\n\n`;
    return context;
}
