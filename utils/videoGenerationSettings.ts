import { DB } from './db';

export const VIDEO_GENERATION_SETTINGS_KEY = 'sully_video_generation_settings_v1';
export type VideoGenerationProviderId = 'seegen' | 'reapi' | 'veo' | 'openai';
export type VideoGenerationSettings = {
    version: 1;
    enabled: boolean;
    provider: VideoGenerationProviderId;
    baseUrl: string;
    apiKey: string;
    model: string;
    positivePrompt: string;
    negativePrompt: string;
    interfacePresets: VideoGenerationInterfacePreset[];
    promptPresets: VideoGenerationPromptPreset[];
    selectedInterfacePresetId?: string;
    selectedPromptPresetId?: string;
    updatedAt: number;
};
export interface VideoGenerationInterfacePreset {
    id: string;
    name: string;
    provider: VideoGenerationProviderId;
    baseUrl: string;
    apiKey: string;
    model: string;
}
export interface VideoGenerationPromptPreset {
    id: string;
    name: string;
    positivePrompt: string;
    negativePrompt: string;
}

export const VIDEO_GENERATION_PROVIDERS: ReadonlyArray<{ id: VideoGenerationProviderId; label: string }> = [
    { id: 'seegen', label: 'SeeGen' },
    { id: 'reapi', label: 'reAPI' },
    { id: 'veo', label: 'Gemini Veo' },
    { id: 'openai', label: 'OpenAI Compatible' },
];
export const DEFAULT_VIDEO_POSITIVE_PROMPT = 'photorealistic, cinematic lighting, shallow depth of field, natural skin texture, smooth natural motion';
export const DEFAULT_VIDEO_NEGATIVE_PROMPT = 'cartoon, anime, blurry, distorted face, extra fingers, flickering, watermark, text';

export function defaultVideoGenerationSettings(): VideoGenerationSettings {
    return {
        version: 1,
        enabled: false,
        provider: 'openai',
        baseUrl: '',
        apiKey: '',
        model: '',
        positivePrompt: DEFAULT_VIDEO_POSITIVE_PROMPT,
        negativePrompt: DEFAULT_VIDEO_NEGATIVE_PROMPT,
        interfacePresets: [],
        promptPresets: [],
        updatedAt: 0,
    };
}

const clean = (value: unknown, max = 600): string => typeof value === 'string' ? value.trim().slice(0, max) : '';
const providerIds = new Set<VideoGenerationProviderId>(VIDEO_GENERATION_PROVIDERS.map(provider => provider.id));
const cleanProvider = (value: unknown): VideoGenerationProviderId => providerIds.has(value as VideoGenerationProviderId) ? value as VideoGenerationProviderId : 'openai';
const cleanId = (value: unknown): string => clean(value, 120);
const cleanName = (value: unknown): string => clean(value, 60);
const uniqueById = <T extends { id: string }>(items: T[], limit: number): T[] => {
    const seen = new Set<string>();
    return items.filter(item => {
        if (!item.id || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
    }).slice(0, limit);
};

/** Missing fields fall back to the screenshot's defaults; older records keep working after additions. */
export function parseVideoGenerationSettings(raw: string | null | undefined): VideoGenerationSettings {
    const base = defaultVideoGenerationSettings();
    if (!raw) return base;
    try {
        const value = JSON.parse(raw);
        if (!value || typeof value !== 'object') return base;
        const interfacePresets = uniqueById<VideoGenerationInterfacePreset>((Array.isArray(value.interfacePresets) ? value.interfacePresets : [])
            .map((preset: any): VideoGenerationInterfacePreset => ({
                id: cleanId(preset?.id),
                name: cleanName(preset?.name),
                provider: cleanProvider(preset?.provider),
                baseUrl: clean(preset?.baseUrl, 1000),
                apiKey: clean(preset?.apiKey, 500),
                model: clean(preset?.model, 200),
            })).filter((preset: VideoGenerationInterfacePreset) => preset.id && preset.name), 30);
        const promptPresets = uniqueById<VideoGenerationPromptPreset>((Array.isArray(value.promptPresets) ? value.promptPresets : [])
            .map((preset: any): VideoGenerationPromptPreset => ({
                id: cleanId(preset?.id),
                name: cleanName(preset?.name),
                positivePrompt: typeof preset?.positivePrompt === 'string' ? preset.positivePrompt.slice(0, 4000) : base.positivePrompt,
                negativePrompt: typeof preset?.negativePrompt === 'string' ? preset.negativePrompt.slice(0, 4000) : base.negativePrompt,
            })).filter((preset: VideoGenerationPromptPreset) => preset.id && preset.name), 30);
        const selectedInterfacePresetId = interfacePresets.some((preset: VideoGenerationInterfacePreset) => preset.id === value.selectedInterfacePresetId)
            ? value.selectedInterfacePresetId as string : undefined;
        const selectedPromptPresetId = promptPresets.some((preset: VideoGenerationPromptPreset) => preset.id === value.selectedPromptPresetId)
            ? value.selectedPromptPresetId as string : undefined;
        return {
            version: 1,
            enabled: value.enabled === true,
            provider: cleanProvider(value.provider),
            baseUrl: typeof value.baseUrl === 'string' ? value.baseUrl.trim().slice(0, 1000) : base.baseUrl,
            apiKey: typeof value.apiKey === 'string' ? value.apiKey.trim().slice(0, 500) : base.apiKey,
            model: typeof value.model === 'string' ? value.model.trim().slice(0, 200) : base.model,
            positivePrompt: typeof value.positivePrompt === 'string' ? value.positivePrompt.slice(0, 4000) : base.positivePrompt,
            negativePrompt: typeof value.negativePrompt === 'string' ? value.negativePrompt.slice(0, 4000) : base.negativePrompt,
            interfacePresets,
            promptPresets,
            ...(selectedInterfacePresetId ? { selectedInterfacePresetId } : {}),
            ...(selectedPromptPresetId ? { selectedPromptPresetId } : {}),
            updatedAt: typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? value.updatedAt : 0,
        };
    } catch { return base; }
}

export async function loadVideoGenerationSettings(): Promise<VideoGenerationSettings> {
    return parseVideoGenerationSettings(await DB.getAsset(VIDEO_GENERATION_SETTINGS_KEY));
}
export async function saveVideoGenerationSettings(settings: VideoGenerationSettings): Promise<void> {
    await DB.saveAsset(VIDEO_GENERATION_SETTINGS_KEY, JSON.stringify({ ...parseVideoGenerationSettings(JSON.stringify(settings)), updatedAt: Date.now() }));
}

/** Use the configured style prompt around a scene description; negative prompt is kept separately. */
export function buildConfiguredVideoPrompt(scene: string, settings: Pick<VideoGenerationSettings, 'positivePrompt'>): string {
    return [scene.trim(), settings.positivePrompt.trim()].filter(Boolean).join(', ');
}
