// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
    CONTROL_CENTER_BUILTINS, CONTROL_CENTER_STORAGE_KEY, controlCenterItemKey,
    defaultControlCenterSettings, loadControlCenterSettings, parseControlCenterItem,
    saveControlCenterSettings, setControlCenterQuick,
} from './controlCenterSettings';

describe('控制中心本机偏好', () => {
    beforeEach(() => { localStorage.removeItem(CONTROL_CENTER_STORAGE_KEY); });

    it('默认包含四种可自定义功能、三个应用快捷方式，并保留固定控制', () => {
        const defaults = defaultControlCenterSettings();
        expect(defaults.items).toContain('builtin:flashlight');
        expect(defaults.items).toContain('app:character');
        expect(defaults.items).toContain('app:journal');
        expect(defaults.items).toContain('app:settings');
        expect(defaults.quick).toMatchObject({ wifi: true, cellular: true, airplane: false });
        expect(defaults.builtins.focusMode).toBe(false);
        expect(CONTROL_CENTER_BUILTINS.filter(option => option.customizable).map(option => option.id)).toEqual(
            expect.arrayContaining(['flashlight', 'screenRecording', 'lowPower', 'timer']),
        );
        expect(parseControlCenterItem(controlCenterItemKey('app', 'character'))).toEqual({ kind: 'app', id: 'character' });
    });

    it('可以把应用快捷方式注入列表，保存后重新读取仍然存在', () => {
        const defaults = defaultControlCenterSettings();
        const next = { ...defaults, items: [...defaults.items, 'app:memory_palace'], brightness: 0.42, volume: 0.9 };
        saveControlCenterSettings(next);
        const loaded = loadControlCenterSettings();
        expect(loaded.items).toContain('app:memory_palace');
        expect(loaded.brightness).toBeCloseTo(0.42);
        expect(loaded.volume).toBeCloseTo(0.9);
        expect(JSON.parse(localStorage.getItem(CONTROL_CENTER_STORAGE_KEY)!).items).toContain('app:memory_palace');
    });

    it('飞行模式收起网络，关闭后恢复 Wi-Fi 与蜂窝，无效设置回退默认', () => {
        const defaults = defaultControlCenterSettings();
        const airplaneOn = setControlCenterQuick(defaults, 'airplane', true);
        expect(airplaneOn.quick).toMatchObject({ airplane: true, wifi: false, cellular: false, bluetooth: false });
        const airplaneOff = setControlCenterQuick(airplaneOn, 'airplane', false);
        expect(airplaneOff.quick).toMatchObject({ airplane: false, wifi: true, cellular: true });
        localStorage.setItem(CONTROL_CENTER_STORAGE_KEY, '{broken');
        expect(loadControlCenterSettings().items).toEqual(defaultControlCenterSettings().items);
        localStorage.setItem(CONTROL_CENTER_STORAGE_KEY, JSON.stringify({ items: ['bad:item', 'builtin:unknown'], brightness: 99 }));
        const sanitized = loadControlCenterSettings();
        expect(sanitized.items).toEqual([]);
        expect(sanitized.brightness).toBe(1);
    });
});
