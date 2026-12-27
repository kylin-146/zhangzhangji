import { describe, expect, it } from 'vitest';
import { normalizeDeviceAppearance } from './deviceAppearance';

describe('整机外观设置', () => {
    it('边界值被限制，损坏的输入回退到安全默认', () => {
        const value = normalizeDeviceAppearance({ chromeTopOffset: 999, bottomBarOffset: -999, keyboardOffset: 12.6, darkStart: '99:99', showStatusBar: false });
        expect(value.chromeTopOffset).toBe(40);
        expect(value.bottomBarOffset).toBe(-40);
        expect(value.keyboardOffset).toBe(13);
        expect(value.darkStart).toBe('20:00');
        expect(value.showStatusBar).toBe(false);
        expect(normalizeDeviceAppearance('bad').bottomBarOffset).toBe(0);
    });
});
