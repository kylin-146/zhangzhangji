import { describe, expect, it } from 'vitest';
import {
    DEFAULT_VIDEO_NEGATIVE_PROMPT,
    DEFAULT_VIDEO_POSITIVE_PROMPT,
    buildConfiguredVideoPrompt,
    defaultVideoGenerationSettings,
    loadVideoGenerationSettings,
    parseVideoGenerationSettings,
    saveVideoGenerationSettings,
} from './videoGenerationSettings';

describe('video generation settings', () => {
    it('defaults to off with the screenshot prompt text and OpenAI-compatible provider', () => {
        expect(defaultVideoGenerationSettings()).toMatchObject({
            enabled: false,
            provider: 'openai',
            positivePrompt: DEFAULT_VIDEO_POSITIVE_PROMPT,
            negativePrompt: DEFAULT_VIDEO_NEGATIVE_PROMPT,
            interfacePresets: [],
            promptPresets: [],
        });
        expect(parseVideoGenerationSettings('{bad')).toEqual(defaultVideoGenerationSettings());
    });

    it('normalizes providers, prompt text and presets and drops dangling selected ids', () => {
        const value = parseVideoGenerationSettings(JSON.stringify({
            enabled: true,
            provider: 'seegen',
            baseUrl: ' https://video.test/v1 ',
            apiKey: 'secret',
            model: 'video-model',
            positivePrompt: 'film, soft light',
            negativePrompt: '',
            interfacePresets: [
                { id: 'a', name: '站点 A', provider: 'reapi', baseUrl: 'https://a.test', apiKey: 'k1', model: 'm1' },
                { id: 'a', name: '重复 ID', provider: 'veo' },
                { id: '', name: '空 ID' },
            ],
            promptPresets: [{ id: 'p', name: '电影感', positivePrompt: 'cinema', negativePrompt: 'blur' }],
            selectedInterfacePresetId: 'missing',
            selectedPromptPresetId: 'p',
        }));
        expect(value).toMatchObject({
            enabled: true,
            provider: 'seegen',
            baseUrl: 'https://video.test/v1',
            model: 'video-model',
            positivePrompt: 'film, soft light',
            negativePrompt: '',
            selectedPromptPresetId: 'p',
        });
        expect(value.interfacePresets).toHaveLength(1);
        expect(value.interfacePresets[0]).toMatchObject({ id: 'a', name: '站点 A', provider: 'reapi' });
        expect(value.selectedInterfacePresetId).toBeUndefined();
        expect(parseVideoGenerationSettings(JSON.stringify({ provider: 'unknown', enabled: 'yes' }))).toMatchObject({ provider: 'openai', enabled: false });
    });

    it('round-trips through the asset store and combines the positive style prompt', async () => {
        const settings = {
            ...defaultVideoGenerationSettings(), enabled: true, provider: 'reapi' as const,
            baseUrl: 'https://reapi.test/v1', model: 'v1', apiKey: 'k',
            promptPresets: [{ id: 'p1', name: '夜景', positivePrompt: 'night city', negativePrompt: 'text' }],
        };
        await saveVideoGenerationSettings(settings);
        const loaded = await loadVideoGenerationSettings();
        expect(loaded).toMatchObject({
            enabled: true, provider: 'reapi', baseUrl: 'https://reapi.test/v1', model: 'v1', apiKey: 'k',
            promptPresets: [{ id: 'p1', name: '夜景', positivePrompt: 'night city', negativePrompt: 'text' }],
        });
        expect(loaded.updatedAt).toBeGreaterThan(0);
        expect(buildConfiguredVideoPrompt(' 雨夜街头 ', settings)).toBe('雨夜街头, photorealistic, cinematic lighting, shallow depth of field, natural skin texture, smooth natural motion');
    });
});
