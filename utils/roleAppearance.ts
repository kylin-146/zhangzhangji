import type { CharacterProfile, CharacterPortraitKind } from '../types';
import { DB } from './db';

export const BASE_IMAGE_STYLE = {
    id: 'base',
    name: '基础画风',
    strength: 0.7,
    positive: '统一线条、干净上色、柔和光影、自然人物比例、适中背景复杂度、清晰主体',
    negative: '照片写实、3D 渲染、过度锐化、水印、文字、畸形手指、多余肢体、低清晰度',
} as const;

export type VisualAnchorKey = 'hairstyle' | 'hairColor' | 'eyeColor' | 'skin' | 'face' | 'body' | 'age' | 'marks' | 'casual' | 'work' | 'formal' | 'accessories' | 'expressions' | 'taboo';
export const VISUAL_ANCHOR_FIELDS: Array<{ key: VisualAnchorKey; label: string; placeholder: string }> = [
    { key: 'hairstyle', label: '发型', placeholder: '例如：及肩黑发、低马尾' },
    { key: 'hairColor', label: '发色', placeholder: '例如：自然黑' },
    { key: 'eyeColor', label: '瞳色', placeholder: '例如：浅琥珀色' },
    { key: 'skin', label: '肤色', placeholder: '例如：白皙偏暖' },
    { key: 'face', label: '脸型', placeholder: '例如：鹅蛋脸' },
    { key: 'body', label: '体型', placeholder: '例如：纤细' },
    { key: 'age', label: '年龄感', placeholder: '例如：二十出头' },
    { key: 'marks', label: '标志物', placeholder: '例如：眼角泪痣、耳钉' },
    { key: 'casual', label: '常服', placeholder: '例如：白色衬衫、针织开衫' },
    { key: 'work', label: '工作服', placeholder: '例如：深色制服' },
    { key: 'formal', label: '礼服', placeholder: '例如：黑色长裙' },
    { key: 'accessories', label: '配饰', placeholder: '例如：银色细链、发夹' },
    { key: 'expressions', label: '表情习惯', placeholder: '例如：笑时眯眼、思考时抿嘴' },
    { key: 'taboo', label: '禁忌', placeholder: '不希望在画面中出现的元素' },
];

export type RoleImageStyle = {
    mode: 'inherit' | 'custom';
    strength: number;
    positiveExtra: string;
    negativeExtra: string;
};
export type RoleAppearance = {
    appearanceText: string;
    visualAnchors: Partial<Record<VisualAnchorKey, string>>;
    style: RoleImageStyle;
    baselineAssetId?: string;
    baselineVersion: number;
    autoGenerate: boolean;
    /** 角色发朋友圈时也生成真实配图；关闭后保留文字配图卡，聊天里生图不受影响。 */
    momentsAutoGenerate?: boolean;
    /**
     * 是否已经在新版（AI 聊天/朋友圈发图接入后）里显式选择过自动生图。
     * 旧数据此前没有消费这个开关，缺标记时升级后默认开启，避免新功能默认关闭；
     * 用户手动关闭一次后即写入 true，之后按开关值尊重选择。
     */
    autoGenerateExplicit?: boolean;
    dailyLimit: number;
    updatedAt: number;
};
export type RoleImageEntry = {
    id: string;
    url: string;
    createdAt: number;
    isBaseline: boolean;
    baselineVersion?: number;
    prompt?: string;
    source?: string;
    kind?: CharacterPortraitKind;
    transparent?: boolean;
    width?: number;
    height?: number;
    focusPart?: string;
};
const emptyAnchors = (): Partial<Record<VisualAnchorKey, string>> => ({});

export const defaultRoleAppearance = (): RoleAppearance => ({
    appearanceText: '',
    visualAnchors: emptyAnchors(),
    style: { mode: 'inherit', strength: BASE_IMAGE_STYLE.strength, positiveExtra: '', negativeExtra: '' },
    baselineVersion: 0,
    autoGenerate: true,
    momentsAutoGenerate: true,
    autoGenerateExplicit: true,
    dailyLimit: 0,
    updatedAt: Date.now(),
});

const appearanceKey = (roleId: string) => `xiaoshouji_role_appearance_v1:${roleId}`;
const galleryKey = (roleId: string) => `xiaoshouji_role_gallery_v1:${roleId}`;

export function parseRoleAppearance(raw: string | null): RoleAppearance {
    if (!raw) return defaultRoleAppearance();
    try {
        const value = JSON.parse(raw);
        const anchors: Partial<Record<VisualAnchorKey, string>> = {};
        for (const field of VISUAL_ANCHOR_FIELDS) {
            if (typeof value?.visualAnchors?.[field.key] === 'string') anchors[field.key] = value.visualAnchors[field.key];
        }
        return {
            appearanceText: typeof value?.appearanceText === 'string' ? value.appearanceText : '',
            visualAnchors: anchors,
            style: {
                mode: value?.style?.mode === 'custom' ? 'custom' : 'inherit',
                strength: typeof value?.style?.strength === 'number' ? value.style.strength : BASE_IMAGE_STYLE.strength,
                positiveExtra: typeof value?.style?.positiveExtra === 'string' ? value.style.positiveExtra : '',
                negativeExtra: typeof value?.style?.negativeExtra === 'string' ? value.style.negativeExtra : '',
            },
            baselineAssetId: typeof value?.baselineAssetId === 'string' ? value.baselineAssetId : undefined,
            baselineVersion: typeof value?.baselineVersion === 'number' ? value.baselineVersion : 0,
            // 旧版开关尚未接到任何自动生成入口；缺显式标记时升级为开启，再允许用户关闭。
            autoGenerate: value?.autoGenerateExplicit === true ? value?.autoGenerate === true : true,
            momentsAutoGenerate: value?.momentsAutoGenerate !== false,
            autoGenerateExplicit: true,
            dailyLimit: typeof value?.dailyLimit === 'number' ? value.dailyLimit : 0,
            updatedAt: typeof value?.updatedAt === 'number' ? value.updatedAt : Date.now(),
        };
    } catch { return defaultRoleAppearance(); }
}

export async function readRoleAppearance(roleId: string): Promise<RoleAppearance> {
    return parseRoleAppearance(await DB.getAsset(appearanceKey(roleId)) ?? null);
}
export async function saveRoleAppearance(roleId: string, appearance: RoleAppearance): Promise<void> {
    await DB.saveAsset(appearanceKey(roleId), JSON.stringify({ ...appearance, updatedAt: Date.now() }));
}
export async function readRoleGallery(roleId: string): Promise<RoleImageEntry[]> {
    const raw = await DB.getAsset(galleryKey(roleId));
    if (!raw) return [];
    try {
        const value = JSON.parse(raw);
        return Array.isArray(value) ? value.filter((item: RoleImageEntry) => item && typeof item.id === 'string' && typeof item.url === 'string').map((item: RoleImageEntry) => ({
            id: item.id, url: item.url, createdAt: item.createdAt, isBaseline: item.isBaseline === true,
            baselineVersion: item.baselineVersion, prompt: item.prompt, source: item.source,
            kind: ['avatar', 'bust', 'fullBody', 'detail'].includes(String(item.kind)) ? item.kind : undefined,
            transparent: item.transparent === true, width: item.width, height: item.height, focusPart: item.focusPart,
        })) : [];
    } catch { return []; }
}
export async function saveRoleGallery(roleId: string, gallery: RoleImageEntry[]): Promise<void> {
    await DB.saveAsset(galleryKey(roleId), JSON.stringify(gallery));
}

export const ROLE_PORTRAIT_PRESETS: Record<CharacterPortraitKind, { label: string; scene: string; size: string }> = {
    avatar: { label: '头像立绘', scene: '头像立绘，头肩像，头部居中，完整头发和肩部入画，表情自然，适合圆形头像裁切', size: '1024x1024' },
    bust: { label: '半身立绘', scene: '角色半身立绘，头顶到大腿或腰部，完整头部，清晰主体', size: '1024x1536' },
    fullBody: { label: '全身立绘', scene: '角色全身立绘，从头顶到脚完整入画，自然站姿，不裁掉手和脚', size: '1024x1536' },
    detail: { label: '随机部位特写立绘', scene: '随机部位特写立绘，聚焦眼睛、手、发丝、服装或饰品中的随机一个局部，不出现完整身体', size: '1024x1024' },
};

const ROLE_TRANSPARENT_POSITIVE = '纯透明背景（PNG alpha），无场景背景、无地面、无道具、无投射阴影、无边框、无文字';
const ROLE_TRANSPARENT_NEGATIVE = '场景背景、室内、室外、风景、地面、投射阴影、复杂背景、边框、文字、水印、拼图';

/**
 * 只拼接画风与外貌锚点；不读聊天正文。当前图片模型接口不支持参考图时，
 * 脸部基准仍保留在生图库里，后续生成会用外貌文本 + 固定锚点保持一致性。
 */
export function buildRolePortraitPrompt(
    character: Pick<CharacterProfile, 'name'> & Partial<Pick<CharacterProfile, 'description'>>,
    appearance: RoleAppearance,
    scene = '角色半身立绘',
    options: { transparent?: boolean } = {},
): { prompt: string; negative: string } {
    const anchors = VISUAL_ANCHOR_FIELDS
        .map(field => appearance.visualAnchors[field.key] ? `${field.label}：${appearance.visualAnchors[field.key]}` : '')
        .filter(Boolean).join('；');
    const style = appearance.style.mode === 'custom' ? appearance.style : { ...BASE_IMAGE_STYLE, positiveExtra: '', negativeExtra: '' };
    const basePositive = options.transparent
        ? BASE_IMAGE_STYLE.positive.replace('适中背景复杂度、', '').replace('、适中背景复杂度', '')
        : BASE_IMAGE_STYLE.positive;
    const positiveParts = [
        basePositive,
        style.positiveExtra,
        `角色：${character.name || '未命名角色'}`,
        character.description ? `角色简介：${character.description}` : '',
        appearance.appearanceText ? `外貌设定：${appearance.appearanceText}` : '',
        anchors ? `视觉锚点：${anchors}` : '',
        scene,
        options.transparent ? ROLE_TRANSPARENT_POSITIVE : '',
    ].filter(Boolean);
    const negative = [BASE_IMAGE_STYLE.negative, style.negativeExtra, options.transparent ? ROLE_TRANSPARENT_NEGATIVE : ''].filter(Boolean).join('，');
    return { prompt: `${positiveParts.join('，')}。画面避免：${negative}。`, negative };
}

export type RoleImageModelConfig = { endpoint: string; apiKey: string; model: string };
/** 所有新增生图入口共用，只拿提示词和模型设置，不依赖角色记忆或钱包。 */
export async function generateImageFromPrompt(prompt: string, config: RoleImageModelConfig, signal?: AbortSignal, options: { size?: string; transparent?: boolean } = {}): Promise<string> {
    if (!config.endpoint.trim() || !config.apiKey.trim() || !config.model.trim()) throw new Error('请先在 设置 → 角色卡池模型 中填写生图模型地址、密钥和模型 ID。');
    const url = new URL(config.endpoint);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('生图模型地址需使用 HTTPS。');
    url.pathname = `${url.pathname.replace(/\/$/, '')}/images/generations`;
    const baseBody = { model: config.model, prompt, size: options.size || '1024x1536' };
    const send = (body: Record<string, unknown>) => fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.apiKey.trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
    });
    let response: Response;
    if (options.transparent === true) {
        // 优先进原生透明 PNG + b64（避免跨域读取图片失败）；部分兼容网关不认这些参数，
        // 逐级退回，最后由客户端把白底图转透明，避免新增参数反而让生图完全失败。
        response = await send({ ...baseBody, background: 'transparent', response_format: 'b64_json' });
        if (!response.ok && (response.status === 400 || response.status === 422)) {
            response = await send({ ...baseBody, background: 'transparent' });
        }
        if (!response.ok && (response.status === 400 || response.status === 422)) {
            response = await send(baseBody);
        }
    } else {
        response = await send(baseBody);
    }
    if (!response.ok) throw new Error(`生图请求失败（${response.status}）。`);
    const result = await response.json();
    const image = result?.data?.[0]?.url || (result?.data?.[0]?.b64_json && `data:image/png;base64,${result.data[0].b64_json}`);
    if (typeof image !== 'string' || !(/^https:\/\//i.test(image) || /^data:image\/(png|jpeg|webp);base64,/i.test(image))) throw new Error('生图模型没有返回可用图片。');
    return image;
}
export async function generateRolePortrait(character: Pick<CharacterProfile, 'name'> & Partial<Pick<CharacterProfile, 'description'>>, appearance: RoleAppearance, config: RoleImageModelConfig, scene?: string, signal?: AbortSignal): Promise<{ url: string; prompt: string }> {
    const built = buildRolePortraitPrompt(character, appearance, scene);
    const url = await generateImageFromPrompt(built.prompt, config, signal);
    return { url, prompt: built.prompt };
}

export async function generateRolePortraitKind(
    character: Pick<CharacterProfile, 'name'> & Partial<Pick<CharacterProfile, 'description'>>,
    appearance: RoleAppearance,
    config: RoleImageModelConfig,
    kind: CharacterPortraitKind,
    signal?: AbortSignal,
): Promise<{ url: string; prompt: string; kind: CharacterPortraitKind }> {
    const preset = ROLE_PORTRAIT_PRESETS[kind];
    const built = buildRolePortraitPrompt(character, appearance, preset.scene, { transparent: true });
    const url = await generateImageFromPrompt(built.prompt, config, signal, { size: preset.size, transparent: true });
    return { url, prompt: built.prompt, kind };
}
