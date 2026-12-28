import { describe, expect, it } from 'vitest';
import type { APIConfig, CharacterProfile } from '../types';
import {
    applyChatStreamOverride,
    applyChatTemperatureOverride,
    buildChatActingInstruction,
    draftChatAdvancedSettings,
    resolveChatAdvancedSettings,
} from './chatAdvancedSettings';
import { resolveDialogueApi } from './characterApi';

describe('chat advanced controls', () => {
    it('normalizes defaults, temperature range and enum modes', () => {
        expect(resolveChatAdvancedSettings(undefined)).toEqual({
            temperatureEnabled: false, temperature: 0.85, streamMode: 'inherit', actingMode: 'off',
        });
        expect(resolveChatAdvancedSettings({ temperatureEnabled: true, temperature: 9, streamMode: 'on' as any, actingMode: 'director' }))
            .toMatchObject({ temperatureEnabled: true, temperature: 2, streamMode: 'on', actingMode: 'director' });
        expect(resolveChatAdvancedSettings({ streamMode: 'weird' as any, actingMode: 'weird' as any }))
            .toMatchObject({ streamMode: 'inherit', actingMode: 'off' });
        expect(draftChatAdvancedSettings({ chatAdvanced: { temperatureEnabled: false, temperature: 1.9 } }, 0.7).temperature).toBe(0.7);
    });

    it('overrides only when the matching per-character switch is on', () => {
        const api = { temperature: 0.85, stream: false };
        expect(applyChatTemperatureOverride(api, { temperatureEnabled: true, temperature: 1.2 })).toMatchObject({ temperature: 1.2, stream: false });
        expect(applyChatTemperatureOverride(api, { temperatureEnabled: false, temperature: 1.2 })).toBe(api);
        expect(applyChatStreamOverride(api, { streamMode: 'on' })).toMatchObject({ stream: true });
        expect(applyChatStreamOverride(api, { streamMode: 'off' })).toMatchObject({ stream: false });
        expect(applyChatStreamOverride({ ...api, stream: true }, { streamMode: 'off' })).toMatchObject({ stream: false });
        expect(applyChatStreamOverride(api, { streamMode: 'inherit' })).toBe(api);
    });

    it('uses the temperature override in resolveDialogueApi for that character only', () => {
        const globalApi = { baseUrl: 'https://api.invalid/v1', apiKey: 'k', model: 'm', temperature: 0.8 } as APIConfig;
        const tuned = { id: 'tuned', chatAdvanced: { temperatureEnabled: true, temperature: 1.35 } } as unknown as CharacterProfile;
        const other = { id: 'other' } as unknown as CharacterProfile;
        expect(resolveDialogueApi(globalApi, tuned).temperature).toBe(1.35);
        expect(resolveDialogueApi(globalApi, other).temperature).toBe(0.8);
    });

    it('only adds acting guidance when that mode is selected', () => {
        expect(buildChatActingInstruction('off')).toBe('');
        expect(buildChatActingInstruction(undefined)).toBe('');
        expect(buildChatActingInstruction('light')).toContain('演艺模式（轻量）');
        expect(buildChatActingInstruction('director')).toContain('演艺模式（导演）');
        expect(buildChatActingInstruction('director')).not.toBe(buildChatActingInstruction('light'));
    });
});
