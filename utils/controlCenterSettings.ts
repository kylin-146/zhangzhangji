/** 控制中心的本机偏好：功能开关、快捷组件、亮度/音量。随当前设备保存，不进备份。 */

export type ControlCenterBuiltinId =
    | 'flashlight'
    | 'screenRecording'
    | 'lowPower'
    | 'timer'
    | 'rotationLock'
    | 'screenMirroring'
    | 'focusMode';

export type ControlCenterQuickKey = 'airplane' | 'cellular' | 'wifi' | 'bluetooth' | 'hotspot' | 'vpn';

export interface ControlCenterBuiltinOption {
    id: ControlCenterBuiltinId;
    label: string;
    description: string;
    /** 进入「自定义」后可以加入/移出下面快捷组件网格的功能。 */
    customizable: boolean;
}

export const CONTROL_CENTER_BUILTINS: readonly ControlCenterBuiltinOption[] = [
    { id: 'flashlight', label: '手电筒', description: '点亮屏幕照明', customizable: true },
    { id: 'screenRecording', label: '屏幕录制', description: '录制当前手机画面', customizable: true },
    { id: 'lowPower', label: '低电量模式', description: '减少后台耗电', customizable: true },
    { id: 'timer', label: '计时器', description: '开始一段专注计时', customizable: true },
    { id: 'rotationLock', label: '方向锁定', description: '锁住屏幕方向', customizable: false },
    { id: 'screenMirroring', label: '屏幕镜像', description: '投送到附近屏幕', customizable: false },
    { id: 'focusMode', label: '专注模式', description: '暂时收起打扰', customizable: false },
] as const;

export const CONTROL_CENTER_CUSTOM_BUILTINS = CONTROL_CENTER_BUILTINS.filter(option => option.customizable);

export const CONTROL_CENTER_QUICK_DEFAULTS: Record<ControlCenterQuickKey, boolean> = {
    airplane: false,
    cellular: true,
    wifi: true,
    bluetooth: false,
    hotspot: false,
    vpn: false,
};

export const CONTROL_CENTER_DEFAULT_ITEMS = [
    'builtin:flashlight',
    'builtin:screenRecording',
    'builtin:lowPower',
    'builtin:timer',
    'app:character',
    'app:journal',
    'app:settings',
];

export interface ControlCenterSettings {
    items: string[];
    builtins: Record<ControlCenterBuiltinId, boolean>;
    quick: Record<ControlCenterQuickKey, boolean>;
    brightness: number;
    volume: number;
}

export const CONTROL_CENTER_STORAGE_KEY = 'sully.control-center.v1';

export function defaultControlCenterSettings(): ControlCenterSettings {
    const builtins = {} as Record<ControlCenterBuiltinId, boolean>;
    for (const option of CONTROL_CENTER_BUILTINS) builtins[option.id] = false;
    return {
        items: [...CONTROL_CENTER_DEFAULT_ITEMS],
        builtins,
        quick: { ...CONTROL_CENTER_QUICK_DEFAULTS },
        brightness: 0.72,
        volume: 0.35,
    };
}

function isBuiltin(value: string): value is ControlCenterBuiltinId {
    return CONTROL_CENTER_BUILTINS.some(option => option.id === value);
}

function isQuick(value: string): value is ControlCenterQuickKey {
    return Object.prototype.hasOwnProperty.call(CONTROL_CENTER_QUICK_DEFAULTS, value);
}

function clamp01(value: number, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

export function controlCenterItemKey(kind: 'builtin' | 'app', id: string): string {
    return `${kind}:${id}`;
}

export function parseControlCenterItem(item: string): { kind: 'builtin' | 'app'; id: string } | null {
    const [kind, ...rest] = item.split(':');
    const id = rest.join(':');
    if ((kind === 'builtin' || kind === 'app') && id) return { kind, id };
    return null;
}

export function loadControlCenterSettings(): ControlCenterSettings {
    const defaults = defaultControlCenterSettings();
    if (typeof localStorage === 'undefined') return defaults;
    try {
        const raw = JSON.parse(localStorage.getItem(CONTROL_CENTER_STORAGE_KEY) || 'null') as Partial<ControlCenterSettings> | null;
        if (!raw || typeof raw !== 'object') return defaults;
        const builtins = { ...defaults.builtins };
        if (raw.builtins && typeof raw.builtins === 'object') {
            for (const [key, value] of Object.entries(raw.builtins)) if (isBuiltin(key) && typeof value === 'boolean') builtins[key] = value;
        }
        const quick = { ...defaults.quick };
        if (raw.quick && typeof raw.quick === 'object') {
            for (const [key, value] of Object.entries(raw.quick)) if (isQuick(key) && typeof value === 'boolean') quick[key] = value;
        }
        const items = Array.isArray(raw.items)
            ? [...new Set(raw.items.filter((item): item is string => {
                if (typeof item !== 'string') return false;
                const parsed = parseControlCenterItem(item);
                return !!parsed && (parsed.kind === 'app' || isBuiltin(parsed.id));
            }))]
            : defaults.items;
        return {
            items,
            builtins,
            quick,
            brightness: clamp01(raw.brightness as number, defaults.brightness),
            volume: clamp01(raw.volume as number, defaults.volume),
        };
    } catch {
        return defaults;
    }
}

export function saveControlCenterSettings(settings: ControlCenterSettings): void {
    if (typeof localStorage === 'undefined') return;
    try { localStorage.setItem(CONTROL_CENTER_STORAGE_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
}

/** 飞行模式打开会收起蜂窝/Wi-Fi/蓝牙；关掉后回到飞行前可用的基础网络。 */
export function setControlCenterQuick(
    settings: ControlCenterSettings,
    key: ControlCenterQuickKey,
    value: boolean,
): ControlCenterSettings {
    if (key === 'airplane') {
        return {
            ...settings,
            quick: {
                ...settings.quick,
                airplane: value,
                ...(value ? { wifi: false, cellular: false, bluetooth: false, hotspot: false } : { wifi: true, cellular: true }),
            },
        };
    }
    return { ...settings, quick: { ...settings.quick, [key]: value } };
}
