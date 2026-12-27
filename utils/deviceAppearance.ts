export type DeviceDarkMode = 'manual' | 'system' | 'schedule';
export interface DeviceAppearanceSettings {
    chromeTopOffset: number;
    bottomBarOffset: number;
    keyboardOffset: number;
    offlineOffset: number;
    showStatusBar: boolean;
    customStatusBar: boolean;
    statusBarText: string;
    darkModeMode: DeviceDarkMode;
    darkMode: boolean;
    darkStart: string;
    darkEnd: string;
    hapticFeedback: boolean;
}
export const DEVICE_APPEARANCE_KEY = 'sully_device_appearance_v1';
export const DEVICE_APPEARANCE_EVENT = 'sully-device-appearance-changed';
export const DEFAULT_DEVICE_APPEARANCE: DeviceAppearanceSettings = {
    chromeTopOffset: 0, bottomBarOffset: 0, keyboardOffset: 0, offlineOffset: 0,
    showStatusBar: true, customStatusBar: false, statusBarText: 'SullyOS',
    darkModeMode: 'manual', darkMode: false, darkStart: '20:00', darkEnd: '07:00', hapticFeedback: true,
};
const clamp = (value: unknown, fallback: number, min = -40, max = 40) => {
    const parsed = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    return Math.max(min, Math.min(max, Math.round(parsed)));
};
const time = (value: unknown, fallback: string) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;
export function normalizeDeviceAppearance(raw: unknown): DeviceAppearanceSettings {
    const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    return {
        chromeTopOffset: clamp(value.chromeTopOffset, DEFAULT_DEVICE_APPEARANCE.chromeTopOffset),
        bottomBarOffset: clamp(value.bottomBarOffset, DEFAULT_DEVICE_APPEARANCE.bottomBarOffset),
        keyboardOffset: clamp(value.keyboardOffset, DEFAULT_DEVICE_APPEARANCE.keyboardOffset),
        offlineOffset: clamp(value.offlineOffset, DEFAULT_DEVICE_APPEARANCE.offlineOffset),
        showStatusBar: value.showStatusBar !== false,
        customStatusBar: value.customStatusBar === true,
        statusBarText: typeof value.statusBarText === 'string' ? value.statusBarText.slice(0, 18) : DEFAULT_DEVICE_APPEARANCE.statusBarText,
        darkModeMode: value.darkModeMode === 'system' || value.darkModeMode === 'schedule' ? value.darkModeMode : 'manual',
        darkMode: value.darkMode === true,
        darkStart: time(value.darkStart, DEFAULT_DEVICE_APPEARANCE.darkStart),
        darkEnd: time(value.darkEnd, DEFAULT_DEVICE_APPEARANCE.darkEnd),
        hapticFeedback: value.hapticFeedback !== false,
    };
}
export function readDeviceAppearance(): DeviceAppearanceSettings {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_DEVICE_APPEARANCE };
    try { return normalizeDeviceAppearance(JSON.parse(localStorage.getItem(DEVICE_APPEARANCE_KEY) || 'null')); }
    catch { return { ...DEFAULT_DEVICE_APPEARANCE }; }
}
export function saveDeviceAppearance(patch: Partial<DeviceAppearanceSettings>): DeviceAppearanceSettings {
    const next = normalizeDeviceAppearance({ ...readDeviceAppearance(), ...patch });
    try { localStorage.setItem(DEVICE_APPEARANCE_KEY, JSON.stringify(next)); } catch { /* 本机存储不可用时仍应用当前会话 */ }
    applyDeviceAppearance(next);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(DEVICE_APPEARANCE_EVENT, { detail: next }));
    return next;
}
export function deviceDarkActive(settings: DeviceAppearanceSettings, now = new Date()): boolean {
    if (settings.darkModeMode === 'system') {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    if (settings.darkModeMode === 'schedule') {
        const minutes = now.getHours() * 60 + now.getMinutes();
        const parse = (value: string) => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };
        const start = parse(settings.darkStart), end = parse(settings.darkEnd);
        return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
    }
    return settings.darkMode;
}
export function applyDeviceAppearance(settings = readDeviceAppearance()): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.setProperty('--phone-chrome-offset', `${settings.chromeTopOffset}px`);
    root.style.setProperty('--phone-bottom-offset', `${settings.bottomBarOffset}px`);
    root.style.setProperty('--phone-keyboard-offset', `${settings.keyboardOffset}px`);
    root.style.setProperty('--phone-offline-offset', `${settings.offlineOffset}px`);
    root.classList.toggle('sully-device-dark', deviceDarkActive(settings));
    root.style.colorScheme = deviceDarkActive(settings) ? 'dark' : 'light';
}
export function installDeviceAppearanceListeners(): () => void {
    if (typeof window === 'undefined') return () => {};
    const apply = () => applyDeviceAppearance();
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    window.addEventListener(DEVICE_APPEARANCE_EVENT, apply);
    media?.addEventListener?.('change', apply);
    const timer = window.setInterval(apply, 60_000);
    apply();
    return () => {
        window.removeEventListener(DEVICE_APPEARANCE_EVENT, apply);
        media?.removeEventListener?.('change', apply);
        window.clearInterval(timer);
    };
}
