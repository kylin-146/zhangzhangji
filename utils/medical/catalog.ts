export type MedicalSeverity = 'mild' | 'moderate' | 'severe';
export type MedicalExamId = 'body' | 'blood' | 'imaging';

export interface MedicalExamDefinition {
    id: MedicalExamId;
    name: string;
    costCents: number;
}

export interface MedicalDisease {
    id: string;
    name: string;
    emoji: string;
    color: string;
    department: string;
    severity: MedicalSeverity;
    symptoms: string[];
    findings: Record<MedicalExamId, string>;
    treatment: {
        label: string;
        medications: string[];
        costCents: number;
        admission: boolean;
        surgery: boolean;
        durationDays: number;
    };
    tags: Array<'common' | 'surgery' | 'pregnancy' | 'admission'>;
}

export const MEDICAL_EXAMS: MedicalExamDefinition[] = [
    { id: 'body', name: '查体', costCents: 0 },
    { id: 'blood', name: '血常规', costCents: 2000 },
    { id: 'imaging', name: '影像检查', costCents: 6000 },
];

const disease = (
    id: string, name: string, emoji: string, color: string, department: string, severity: MedicalSeverity,
    symptoms: string[], body: string, blood: string, imaging: string,
    treatment: MedicalDisease['treatment'], tags: MedicalDisease['tags'],
): MedicalDisease => ({
    id, name, emoji, color, department, severity, symptoms,
    findings: { body, blood, imaging }, treatment, tags,
});

export const MEDICAL_DISEASES: MedicalDisease[] = [
    disease('cold', '感冒', '🤧', '#38bdf8', '内科', 'mild',
        ['鼻塞流涕', '咽干', '轻微发热'], '咽部轻度充血，体温 37.8℃。', '白细胞正常或偏低，淋巴细胞比例偏高。', '胸部影像未见明显异常。',
        { label: '门诊用药', medications: ['复方氨酚烷胺', '生理盐水'], costCents: 3800, admission: false, surgery: false, durationDays: 3 }, ['common']),
    disease('flu', '流感', '🤒', '#f97316', '内科', 'moderate',
        ['高热', '肌肉酸痛', '明显乏力'], '体温 38.9℃，咽部充血，精神稍差。', '白细胞正常或偏低，淋巴细胞比例偏高。', '胸片未见大片实变。',
        { label: '抗病毒及对症治疗', medications: ['奥司他韦', '对乙酰氨基酚'], costCents: 9800, admission: false, surgery: false, durationDays: 5 }, ['common']),
    disease('gastroenteritis', '急性胃肠炎', '🤢', '#84cc16', '内科', 'moderate',
        ['恶心', '呕吐', '腹泻', '脐周痛'], '上腹部轻压痛，肠鸣音活跃。', '白细胞轻度升高。', '腹部平片未见梗阻。',
        { label: '补液与对症治疗', medications: ['口服补液盐', '蒙脱石散'], costCents: 5600, admission: false, surgery: false, durationDays: 3 }, ['common']),
    disease('migraine', '偏头痛', '🤕', '#8b5cf6', '神经内科', 'mild',
        ['单侧头痛', '畏光', '恶心'], '神经系统查体未见明显定位体征。', '血常规未见异常。', '头颅影像未见急性异常。',
        { label: '止痛与休息', medications: ['布洛芬', '安静休息'], costCents: 2800, admission: false, surgery: false, durationDays: 2 }, ['common']),
    disease('allergy', '急性过敏', '🌡️', '#f43f5e', '皮肤科', 'moderate',
        ['皮肤风团', '瘙痒', '眼睑肿胀'], '躯干散在风团，皮肤划痕阳性。', '嗜酸性粒细胞偏高。', '胸部影像未见异常。',
        { label: '抗过敏治疗', medications: ['氯雷他定', '炉甘石洗剂'], costCents: 4500, admission: false, surgery: false, durationDays: 2 }, ['common']),
    disease('anemia', '缺铁性贫血', '🩸', '#dc2626', '血液科', 'mild',
        ['乏力', '头晕', '活动后心慌'], '睑结膜苍白，心率 96 次/分。', '血红蛋白 92 g/L，小细胞低色素性贫血。', '脾脏不大。',
        { label: '补铁治疗', medications: ['琥珀酸亚铁', '维生素 C'], costCents: 6800, admission: false, surgery: false, durationDays: 10 }, ['common']),
    disease('uti', '尿路感染', '🚽', '#06b6d4', '泌尿外科', 'moderate',
        ['尿频', '尿急', '尿痛'], '膀胱区轻压痛，肾区叩击痛阴性。', '白细胞偏高。', '泌尿系超声未见梗阻。',
        { label: '抗菌治疗', medications: ['左氧氟沙星', '碳酸氢钠'], costCents: 7200, admission: false, surgery: false, durationDays: 5 }, ['common']),
    disease('pharyngitis', '急性咽炎', '🗣️', '#f59e0b', '耳鼻喉科', 'mild',
        ['咽痛', '声音嘶哑', '吞咽不适'], '咽后壁充血，扁桃体 I 度肿大。', '白细胞轻度升高。', '胸部影像未见异常。',
        { label: '对症消炎', medications: ['阿莫西林', '复方硼砂含漱液'], costCents: 4200, admission: false, surgery: false, durationDays: 4 }, ['common']),
    disease('sprain', '韧带扭伤', '🦶', '#a3e635', '骨科', 'mild',
        ['踝部肿胀', '局部压痛', '活动受限'], '右踝肿胀压痛，活动受限。', '血常规未见明显异常。', '踝关节影像未见骨折线。',
        { label: '固定与制动', medications: ['双氯芬酸凝胶', '弹力绷带'], costCents: 4000, admission: false, surgery: false, durationDays: 7 }, ['common']),
    disease('pneumonia', '肺炎', '🫁', '#ef4444', '呼吸科', 'severe',
        ['持续高热', '咳嗽', '气促'], '右肺湿啰音，体温 38.6℃，呼吸 24 次/分。', '白细胞及中性粒细胞升高。', '胸部影像见右下肺片状实变。',
        { label: '抗感染住院治疗', medications: ['头孢曲松', '雾化吸入'], costCents: 35000, admission: true, surgery: false, durationDays: 5 }, ['admission']),
    disease('appendicitis', '急性阑尾炎', '🔪', '#b91c1c', '外科', 'severe',
        ['右下腹痛', '恶心', '活动时疼痛加重'], '右下腹麦氏点压痛、反跳痛，腹肌紧张。', '白细胞及中性粒细胞升高。', '腹部 CT 见阑尾增粗，周围渗出。',
        { label: '阑尾切除手术', medications: ['术前禁食', '静脉抗菌药'], costCents: 58000, admission: true, surgery: true, durationDays: 5 }, ['admission', 'surgery']),
    disease('fracture', '桡骨骨折', '🦴', '#a16207', '骨科', 'severe',
        ['前臂疼痛', '肿胀', '活动障碍'], '右前臂畸形、肿胀、骨擦感。', '血常规未见明显异常。', 'X 线见桡骨骨折。',
        { label: '复位固定手术', medications: ['石膏固定', '镇痛处理'], costCents: 46000, admission: true, surgery: true, durationDays: 6 }, ['admission', 'surgery']),
    disease('cholecystitis', '急性胆囊炎', '🫄', '#ca8a04', '外科', 'severe',
        ['右上腹痛', '发热', '深呼吸时疼痛加重'], '右上腹压痛，墨菲征阳性。', '白细胞升高。', '彩超见胆囊壁增厚、胆囊结石。',
        { label: '腹腔镜胆囊切除手术', medications: ['术前禁食', '静脉抗菌药'], costCents: 42000, admission: true, surgery: true, durationDays: 4 }, ['admission', 'surgery']),
    disease('asthma', '哮喘急性发作', '🌬️', '#0ea5e9', '呼吸科', 'severe',
        ['喘不上气', '喘息', '说话断续'], '双肺哮鸣音，呼吸 28 次/分，说话断续。', '嗜酸性粒细胞偏高。', '胸片见肺过度充气。',
        { label: '吸氧及支气管扩张治疗', medications: ['沙丁胺醇雾化', '布地奈德雾化'], costCents: 28000, admission: true, surgery: false, durationDays: 3 }, ['admission']),
    disease('hernia', '腹股沟疝', '🩹', '#64748b', '外科', 'severe',
        ['腹股沟包块', '站立时突出', '局部酸胀'], '右侧腹股沟可复性包块，咳嗽冲击感阳性。', '血常规未见异常。', '腹股沟超声见疝囊。',
        { label: '疝修补手术', medications: ['术前评估', '镇痛处理'], costCents: 36000, admission: true, surgery: true, durationDays: 3 }, ['admission', 'surgery']),
    disease('pregnancy', '怀孕', '🤰', '#f472b6', '妇产科', 'moderate',
        ['停经', '晨起恶心', '验孕阳性'], '子宫增大，宫底位于耻骨联合上方。', '血 HCG 阳性。', '超声见宫内孕囊。',
        { label: '产科建档与住院待产', medications: ['产科建档', '孕期随访'], costCents: 168000, admission: true, surgery: false, durationDays: 2 }, ['pregnancy', 'admission']),
    disease('preeclampsia', '妊娠高血压', '🩺', '#e11d48', '妇产科', 'severe',
        ['孕期头痛', '视物模糊', '下肢水肿'], '血压 156/102 mmHg，下肢水肿。', '血小板偏低，尿蛋白（+）。', '超声见胎儿及胎盘。',
        { label: '产科住院监护', medications: ['降压治疗', '胎心监护'], costCents: 132000, admission: true, surgery: false, durationDays: 4 }, ['pregnancy', 'admission']),
];

export const MEDICAL_DISEASE_BY_ID = new Map(MEDICAL_DISEASES.map(item => [item.id, item]));

export function findDisease(id: string): MedicalDisease | undefined {
    return MEDICAL_DISEASE_BY_ID.get(id);
}

export const COMMON_RANDOM_DISEASE_IDS = MEDICAL_DISEASES
    .filter(item => item.tags.includes('common') && !item.treatment.admission)
    .map(item => item.id);
