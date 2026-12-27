import type { CharacterProfile } from '../types';
import { DB } from './db';
import { getLocalDateKey } from './localDate';
import { readCardPoolModelSettings } from './characterCardPool';
import {
    buildRolePortraitPrompt,
    generateImageFromPrompt,
    readRoleAppearance,
    type RoleAppearance,
    type RoleImageModelConfig,
} from './roleAppearance';
import { putImageBlob } from './blobRef';
import { processImageToBlob } from './file';

/** 「AI 发图」的命令标签。SEND_IMAGE 是回应/请求图，SEND_IMAGE_AUTO 是角色主动发图。 */
export type AiImageIntent = 'requested' | 'proactive';

export interface AiImageRequest {
    intent: AiImageIntent;
    prompt: string;
}

export interface AiImageTagExtraction {
    text: string;
    requests: AiImageRequest[];
}

export interface AiImagePromptPolicy {
    available: boolean;
    proactiveAllowed: boolean;
}

export interface AiImagePromptOptions {
    available: boolean;
    /** true=可主动发图；false=只能被动；数组=群聊里允许主动发图的角色名。 */
    proactive: boolean | string[];
    context?: 'private' | 'group';
}

export type AiImageFailureReason =
    | 'no-image-model'
    | 'proactive-disabled'
    | 'daily-limit'
    | 'character-missing'
    | 'generation-failed'
    | 'aborted';

export type AiImageResult =
    | { ok: true; content: string; prompt: string; local: boolean }
    | { ok: false; reason: AiImageFailureReason; message: string };

export const AI_IMAGE_USAGE_PREFIX = 'xiaoshouji_ai_image_usage_v1:';

const AI_IMAGE_TAG_RE = /\[\[\s*(SEND_IMAGE_AUTO|SEND_IMAGE)\s*[:：]\s*([^\]]*?)\s*\]\]/gi;
const MAX_IMAGE_PROMPT_CHARS = 600;
const IMAGE_REQUEST_RE = /(?:给|帮|替我|请你|你|快|再|发|画|生成|来|拍|整|做|想要|要).{0,10}(?:图|照片|自拍|插画|画)|画一(?:张|个|幅|副)|来一(?:张|个|幅|副)/i;
const IMAGE_NEGATION_RE = /(?:不要|别|不用|不想|不需要|不能|不可以|无法|没让你).{0,10}(?:图|照片|画)/i;
/** 判断用户是否在明确索要图片，供模型偶尔漏写 SEND_IMAGE 标签时做安全兜底。 */
export function explicitAiImageRequestFromUser(text: string): string | null {
    const value = String(text || '').trim().replace(/\s+/g, ' ');
    if (!value || IMAGE_NEGATION_RE.test(value) || !IMAGE_REQUEST_RE.test(value)) return null;
    return value.slice(0, 320);
}

/**
 * 把模型输出里的发图命令摘出来。命令本身不得进入气泡、朋友圈正文或语音文本。
 * 多条命令都保留，由调用方决定这一轮最多实际发送几张。
 */
export function extractAiImageTags(raw: string): AiImageTagExtraction {
    const requests: AiImageRequest[] = [];
    const text = String(raw || '').replace(AI_IMAGE_TAG_RE, (_match, rawTag: string, rawPrompt: string) => {
        const prompt = String(rawPrompt || '').replace(/\s+/g, ' ').trim().slice(0, MAX_IMAGE_PROMPT_CHARS);
        if (prompt) {
            requests.push({
                intent: rawTag.toUpperCase() === 'SEND_IMAGE_AUTO' ? 'proactive' : 'requested',
                prompt,
            });
        }
        return '';
    });
    return { text, requests };
}

const cleanConfig = (config?: Partial<RoleImageModelConfig> | null): RoleImageModelConfig => ({
    endpoint: typeof config?.endpoint === 'string' ? config.endpoint.trim() : '',
    apiKey: typeof config?.apiKey === 'string' ? config.apiKey.trim() : '',
    model: typeof config?.model === 'string' ? config.model.trim() : '',
});

export function isUsableImageModelConfig(config: RoleImageModelConfig | undefined | null): boolean {
    return !!config && !!config.endpoint.trim() && !!config.apiKey.trim() && !!config.model.trim();
}

/** 读取当前生图模型配置；只检查配置是否完整，不向模型发请求。 */
export async function readAiImageAvailability(): Promise<{ configured: boolean; config: RoleImageModelConfig }> {
    try {
        const settings = await readCardPoolModelSettings();
        const config = cleanConfig(settings.image);
        return { configured: isUsableImageModelConfig(config), config };
    } catch {
        return { configured: false, config: { endpoint: '', apiKey: '', model: '' } };
    }
}

/** 角色级权限。主动开关只影响 SEND_IMAGE_AUTO / 主动配图，被动请求图仍可用。 */
export async function readAiImagePolicy(roleId: string): Promise<AiImagePromptPolicy> {
    const { configured } = await readAiImageAvailability();
    if (!configured) return { available: false, proactiveAllowed: false };
    try {
        const appearance = await readRoleAppearance(roleId);
        return { available: true, proactiveAllowed: appearance.autoGenerate === true };
    } catch {
        return { available: true, proactiveAllowed: false };
    }
}

/**
 * 注入聊天/群聊提示词的说明。没有配置生图模型时返回空串，模型不会尝试发图。
 * 群聊导演模式可以按角色名逐个授权主动发图。
 */
export function buildAiImageInstruction(options: AiImagePromptOptions): string {
    if (!options.available) return '';
    const isGroup = options.context === 'group';
    const autoRule = (() => {
        if (options.proactive === true) {
            return isGroup
                ? '- 本群成员可以在合适的时候主动发图：在对应成员的发言中单独一行写 `[[SEND_IMAGE_AUTO: 画面描述]]`；对方明确要图时用 `[[SEND_IMAGE: 画面描述]]`。'
                : '- 你可以在合适的时候主动发图（即使对方没有要求），用 `[[SEND_IMAGE_AUTO: 画面描述]]`；对方明确要图时用 `[[SEND_IMAGE: 画面描述]]`。';
        }
        if (Array.isArray(options.proactive)) {
            const names = options.proactive.filter(Boolean);
            return names.length
                ? `- 本群只有这些角色可以主动发图：${names.join('、')}。这些成员可主动使用 \`[[SEND_IMAGE_AUTO: 画面描述]]\`；其他成员不要主动发图。`
                : '- 本群当前没有成员开启主动发图，只有对方明确要图时才可使用被动发图标签。';
        }
        return isGroup
            ? '- 本群当前没有成员开启主动发图，只有对方明确要图时才可使用 `[[SEND_IMAGE: 画面描述]]`。'
            : '- 你当前没有开启主动发图；只有对方明确要求图片时，才使用 `[[SEND_IMAGE: 画面描述]]`，不要主动发图。';
    })();

    return [
        '### AI 发图（可选）',
        isGroup
            ? '当某位成员确定要发一张图片时，在该成员的发言中单独一行写下面的标签：'
            : '当你确定要发一张图片时，在回复中单独一行写下面的标签：',
        '`[[SEND_IMAGE: 画面描述]]`',
        '画面描述要具体写清场景、动作、表情、服装、构图和光线；系统会结合角色的外貌设定生成图片。标签本身不会显示给对方。',
        '- 普通文字回复仍正常写，图片会在文字之后发出，不要只输出标签。',
        '- 每次回复最多一张图；不要每轮都发、不要重复发同一画面；只在确实有画面可分享时使用。',
        '- 如果对方明确说“发张图”“画一张”“来张照片”等，必须在本轮写一次 `[[SEND_IMAGE: 画面描述]]`，不要只用文字说已经发了图片。',
        '- 不要输出图片 URL、base64 或 Markdown 图片链接。',
        autoRule,
        '- 如果图片没有生成，系统不会发送图片，也不要假装自己已经发过了。',
    ].join('\n');
}

/** 私聊与群聊轮流模式的提示词片段。 */
export async function getAiImageInstructionForRole(roleId: string): Promise<string> {
    try {
        const policy = await readAiImagePolicy(roleId);
        if (!policy.available) return '';
        return buildAiImageInstruction({ available: true, proactive: policy.proactiveAllowed, context: 'private' });
    } catch {
        return '';
    }
}

/** 群聊导演模式的提示词片段：只把开了主动开关的成员列入可主动发图名单。 */
export async function getAiImageInstructionForGroup(
    members: ReadonlyArray<{ id: string; name: string }>,
): Promise<string> {
    try {
        const { configured } = await readAiImageAvailability();
        if (!configured) return '';
        const allowed: string[] = [];
        await Promise.all(members.map(async member => {
            try {
                const appearance = await readRoleAppearance(member.id);
                if (appearance.autoGenerate === true) allowed.push(member.name);
            } catch {
                /* 单个角色读不到外观时不影响整个群 */
            }
        }));
        return buildAiImageInstruction({ available: true, proactive: allowed, context: 'group' });
    } catch {
        return '';
    }
}

interface DailyUsage {
    date: string;
    count: number;
}

async function readUsage(roleId: string): Promise<DailyUsage> {
    const today = getLocalDateKey();
    try {
        const raw = await DB.getAsset(`${AI_IMAGE_USAGE_PREFIX}${roleId}`);
        if (!raw) return { date: today, count: 0 };
        const value = JSON.parse(raw);
        return {
            date: typeof value?.date === 'string' ? value.date : today,
            count: value?.date === today && typeof value?.count === 'number' && value.count > 0 ? value.count : 0,
        };
    } catch {
        return { date: today, count: 0 };
    }
}

async function addUsage(roleId: string): Promise<void> {
    const today = getLocalDateKey();
    const usage = await readUsage(roleId);
    await DB.saveAsset(`${AI_IMAGE_USAGE_PREFIX}${roleId}`, JSON.stringify({
        date: today,
        count: (usage.date === today ? usage.count : 0) + 1,
    }));
}

async function fetchGeneratedImage(url: string, signal?: AbortSignal): Promise<Blob> {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`图片下载失败（${response.status}）。`);
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) throw new Error('生图接口返回的不是图片。');
    return blob;
}

export interface GenerateAiImageInput {
    character: Pick<CharacterProfile, 'id' | 'name' | 'description'>;
    scene: string;
    intent: AiImageIntent;
    /** Moments 只能用本地图片；聊天允许在无法落地时退回原图直链。 */
    allowRemote?: boolean;
    signal?: AbortSignal;
}

/**
 * 生成一张角色场景图。图片优先压成 JPEG 并写入本地 blob store；
 * 聊天场景下载失败时可以退回生图接口的 https 直链，朋友圈必须本地化。
 */
export async function generateAiImageForCharacter(input: GenerateAiImageInput): Promise<AiImageResult> {
    const { character, scene, intent, signal } = input;
    if (signal?.aborted) return { ok: false, reason: 'aborted', message: '图片生成已取消。' };
    if (!scene.trim()) return { ok: false, reason: 'generation-failed', message: '画面描述为空。' };

    const { configured, config } = await readAiImageAvailability();
    if (!configured) {
        return {
            ok: false,
            reason: 'no-image-model',
            message: '还没有配置生图模型，请到 设置 → 角色卡池模型 填写图片模型的地址、密钥和模型 ID。',
        };
    }

    let appearance: RoleAppearance;
    try {
        appearance = await readRoleAppearance(character.id);
    } catch {
        return { ok: false, reason: 'character-missing', message: '读不到这个角色的生图外观设置。' };
    }
    if (intent === 'proactive' && appearance.autoGenerate !== true) {
        return { ok: false, reason: 'proactive-disabled', message: '这个角色没有开启允许自动生图。' };
    }

    if (appearance.dailyLimit > 0) {
        const usage = await readUsage(character.id);
        if (usage.date === getLocalDateKey() && usage.count >= appearance.dailyLimit) {
            return { ok: false, reason: 'daily-limit', message: `今天已达到 ${character.name || '这个角色'} 的每日生图上限。` };
        }
    }

    const built = buildRolePortraitPrompt(character, appearance, scene);
    let imageUrl: string;
    try {
        imageUrl = await generateImageFromPrompt(built.prompt, config, signal);
    } catch (error) {
        if (signal?.aborted) return { ok: false, reason: 'aborted', message: '图片生成已取消。' };
        return {
            ok: false,
            reason: 'generation-failed',
            message: error instanceof Error ? error.message : '图片生成失败。',
        };
    }

    let content = imageUrl;
    let local = false;
    try {
        const raw = await fetchGeneratedImage(imageUrl, signal);
        const blob = await processImageToBlob(raw, { maxWidth: 1280, quality: 0.86 });
        content = await putImageBlob(blob);
        local = true;
    } catch (error) {
        if (signal?.aborted) return { ok: false, reason: 'aborted', message: '图片生成已取消。' };
        if (!input.allowRemote || !/^https?:\/\//i.test(imageUrl)) {
            return {
                ok: false,
                reason: 'generation-failed',
                message: error instanceof Error ? error.message : '图片保存失败。',
            };
        }
    }

    try {
        await addUsage(character.id);
    } catch {
        /* 计数写失败不影响已经生成好的图片 */
    }

    return { ok: true, content, prompt: built.prompt, local };
}
