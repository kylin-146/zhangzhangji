import React, { useMemo, useRef, useState } from 'react';
import {
    Airplane, Airplay, BatteryLow, Bluetooth, CaretDown, CaretUp, CellSignalHigh,
    Check, Flashlight, GearSix, Globe, LockSimple, Moon, Pause, Play, Plus,
    Power, Record, Screencast, SkipBack, SkipForward, SpeakerHigh, Sun, Timer,
    WifiHigh, X,
} from '@phosphor-icons/react';
import { INSTALLED_APPS, Icons } from '../../constants';
import { useMusic } from '../../context/MusicContext';
import { useOS } from '../../context/OSContext';
import type { AppID } from '../../types';
import {
    CONTROL_CENTER_BUILTINS, CONTROL_CENTER_CUSTOM_BUILTINS,
    controlCenterItemKey, defaultControlCenterSettings, loadControlCenterSettings,
    parseControlCenterItem, saveControlCenterSettings, setControlCenterQuick,
    type ControlCenterBuiltinId, type ControlCenterQuickKey, type ControlCenterSettings,
} from '../../utils/controlCenterSettings';
import { trackEvent } from '../../utils/analytics';

const QUICK_ORDER: { key: ControlCenterQuickKey; label: string }[] = [
    { key: 'airplane', label: '飞行模式' },
    { key: 'cellular', label: '蜂窝网络' },
    { key: 'wifi', label: 'Wi-Fi' },
    { key: 'bluetooth', label: '蓝牙' },
    { key: 'hotspot', label: '个人热点' },
    { key: 'vpn', label: 'VPN' },
];

const APP_GRADIENTS: Record<string, string> = {
    indigo: 'linear-gradient(145deg,#7d84ff,#4649cf)', violet: 'linear-gradient(145deg,#bd8aff,#7947d8)',
    purple: 'linear-gradient(145deg,#db87f4,#8b47ca)', fuchsia: 'linear-gradient(145deg,#ff7fbf,#c33b80)',
    pink: 'linear-gradient(145deg,#ff8da9,#dc4b75)', rose: 'linear-gradient(145deg,#ff7f8c,#cc3c52)',
    red: 'linear-gradient(145deg,#ff7b70,#d83a38)', orange: 'linear-gradient(145deg,#ffbd61,#e47b17)',
    amber: 'linear-gradient(145deg,#ffda64,#dfa117)', yellow: 'linear-gradient(145deg,#ffe967,#d6ae00)',
    lime: 'linear-gradient(145deg,#c7eb6e,#6ea620)', green: 'linear-gradient(145deg,#77e28b,#27a64d)',
    emerald: 'linear-gradient(145deg,#67e1b8,#0da27d)', cyan: 'linear-gradient(145deg,#6ce0f2,#079cbd)',
    sky: 'linear-gradient(145deg,#73caff,#2589d9)', blue: 'linear-gradient(145deg,#62b8ff,#1769e0)',
    slate: 'linear-gradient(145deg,#9aa4b4,#647084)',
};

function builtinGlyph(id: ControlCenterBuiltinId, size = 24): React.ReactNode {
    switch (id) {
        case 'flashlight': return <Flashlight size={size} weight="fill" />;
        case 'screenRecording': return <Record size={size} weight="bold" />;
        case 'lowPower': return <BatteryLow size={size} weight="fill" />;
        case 'timer': return <Timer size={size} weight="fill" />;
        case 'rotationLock': return <LockSimple size={size} weight="fill" />;
        case 'screenMirroring': return <Screencast size={size} weight="fill" />;
        case 'focusMode': return <Moon size={size} weight="fill" />;
    }
}

function quickGlyph(key: ControlCenterQuickKey): React.ReactNode {
    switch (key) {
        case 'airplane': return <Airplane size={24} weight="fill" />;
        case 'cellular': return <CellSignalHigh size={24} weight="bold" />;
        case 'wifi': return <WifiHigh size={25} weight="bold" />;
        case 'bluetooth': return <Bluetooth size={24} weight="bold" />;
        case 'hotspot': return <Globe size={24} weight="fill" />;
        case 'vpn': return <LockSimple size={24} weight="fill" />;
    }
}

function sliderGlyph(id: 'brightness' | 'volume'): React.ReactNode {
    return id === 'brightness' ? <Sun size={24} weight="fill" /> : <SpeakerHigh size={24} weight="fill" />;
}

const CCVerticalSlider: React.FC<{
    id: 'brightness' | 'volume';
    label: string;
    value: number;
    onChange: (value: number) => void;
}> = ({ id, label, value, onChange }) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const setFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
        const rect = trackRef.current?.getBoundingClientRect();
        if (!rect || rect.height <= 0) return;
        onChange(Math.max(0, Math.min(1, (rect.bottom - event.clientY) / rect.height)));
    };
    const nudge = (delta: number) => onChange(Math.max(0, Math.min(1, value + delta)));
    return (
        <div
            ref={trackRef}
            id={`cc-${id}-slider`}
            className="cc-slider"
            data-cc-slider={id}
            role="slider"
            tabIndex={0}
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(value * 100)}
            aria-valuetext={`${Math.round(value * 100)}%`}
            onPointerDown={(event) => {
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                event.currentTarget.setPointerCapture?.(event.pointerId);
                setFromPointer(event);
            }}
            onPointerMove={(event) => {
                if (event.currentTarget.hasPointerCapture?.(event.pointerId)) setFromPointer(event);
            }}
            onKeyDown={(event) => {
                if (event.key === 'ArrowUp' || event.key === 'ArrowRight') { nudge(0.05); event.preventDefault(); }
                else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') { nudge(-0.05); event.preventDefault(); }
                else if (event.key === 'Home') { onChange(0); event.preventDefault(); }
                else if (event.key === 'End') { onChange(1); event.preventDefault(); }
            }}
        >
            <div className="cc-slider-fill" style={{ height: `${Math.round(value * 100)}%` }} />
            <span className="cc-slider-icon" style={{ color: value > 0.12 ? '#202025' : '#fff' }}>
                {sliderGlyph(id)}
            </span>
        </div>
    );
};

interface ItemMeta {
    kind: 'builtin' | 'app';
    id: string;
    label: string;
    app?: typeof INSTALLED_APPS[number];
}

function itemMeta(item: string): ItemMeta | null {
    const parsed = parseControlCenterItem(item);
    if (!parsed) return null;
    if (parsed.kind === 'builtin') {
        const option = CONTROL_CENTER_BUILTINS.find(entry => entry.id === parsed.id);
        return option ? { ...parsed, id: option.id, label: option.label } : null;
    }
    const app = INSTALLED_APPS.find(entry => entry.id === parsed.id);
    return app ? { ...parsed, label: app.name, app } : null;
}

function AppTileGlyph({ app }: { app: NonNullable<ItemMeta['app']> }) {
    const Glyph = Icons[app.icon] || Icons.Settings;
    return <Glyph className="cc-app-tile-glyph" />;
}

/**
 * iOS 控制中心风格的模拟面板：连接组、音乐卡、亮度/音量、可自定义快捷组件。
 * 这里的开关只影响控制中心里的模拟状态与本机偏好，不调用真实系统开关。
 */
export default function ControlCenterPanel({ onClose }: { onClose: () => void }) {
    const { openApp, lock } = useOS();
    const { current, playing, togglePlay, nextSong, prevSong } = useMusic();
    const [settings, setSettings] = useState<ControlCenterSettings>(() => loadControlCenterSettings());
    const [editing, setEditing] = useState(false);
    const [appSearch, setAppSearch] = useState('');
    const [powerHint, setPowerHint] = useState(false);
    const dismissStartY = useRef<number | null>(null);

    const update = (change: (previous: ControlCenterSettings) => ControlCenterSettings) => {
        setSettings(previous => {
            const next = change(previous);
            saveControlCenterSettings(next);
            return next;
        });
    };

    const itemMetas = useMemo(() => settings.items.map(itemMeta).filter((item): item is ItemMeta => !!item), [settings.items]);
    const currentItemKeys = useMemo(() => new Set(settings.items), [settings.items]);
    const addableBuiltins = CONTROL_CENTER_CUSTOM_BUILTINS.filter(option => !currentItemKeys.has(controlCenterItemKey('builtin', option.id)));
    const addableApps = INSTALLED_APPS.filter(app => {
        if (currentItemKeys.has(controlCenterItemKey('app', app.id))) return false;
        const query = appSearch.trim().toLowerCase();
        return !query || app.name.toLowerCase().includes(query) || app.id.toLowerCase().includes(query);
    });

    const toggleBuiltin = (id: ControlCenterBuiltinId) => {
        const next = !settings.builtins[id];
        trackEvent('切换控制中心功能', { 功能: id, 状态: next ? '开启' : '关闭' });
        update(previous => ({ ...previous, builtins: { ...previous.builtins, [id]: next } }));
    };
    const toggleQuick = (key: ControlCenterQuickKey) => {
        const next = !settings.quick[key];
        trackEvent('切换控制中心连接', { 连接: key, 状态: next ? '开启' : '关闭' });
        update(previous => setControlCenterQuick(previous, key, next));
    };
    const addItem = (item: string) => {
        if (currentItemKeys.has(item)) return;
        trackEvent('自定义控制中心', { 动作: '添加组件' });
        update(previous => ({ ...previous, items: [...previous.items, item] }));
    };
    const removeItem = (item: string) => {
        trackEvent('自定义控制中心', { 动作: '移除组件' });
        update(previous => ({ ...previous, items: previous.items.filter(entry => entry !== item) }));
    };
    const restoreDefaults = () => {
        trackEvent('自定义控制中心', { 动作: '恢复默认' });
        update(() => defaultControlCenterSettings());
    };
    const toggleEditing = () => {
        trackEvent('自定义控制中心', { 动作: editing ? '完成编辑' : '进入编辑' });
        setEditing(value => !value);
        setAppSearch('');
    };
    const launchApp = (appId: string) => {
        trackEvent('使用控制中心应用快捷方式');
        onClose();
        openApp(appId as AppID);
    };

    const powerAction = () => {
        if (lock) { onClose(); lock(); }
        else setPowerHint(true);
    };

    return (
        <section
            className="cc-panel system-panel"
            data-system-control-center
            role="dialog"
            aria-modal="true"
            aria-label="控制中心"
            onPointerDown={event => {
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                const target = event.target as HTMLElement;
                if (target.closest('button,input,[role="slider"],.cc-scroll')) return;
                dismissStartY.current = event.clientY;
            }}
            onPointerUp={event => {
                if (dismissStartY.current !== null) {
                    const distance = dismissStartY.current - event.clientY;
                    if (distance > 56 || Math.abs(distance) < 4) onClose();
                }
                dismissStartY.current = null;
            }}
            onPointerCancel={() => { dismissStartY.current = null; }}
        >
            <header className="cc-toolbar">
                <button
                    type="button"
                    className={`cc-tool-btn ${editing ? 'is-editing' : ''}`}
                    aria-label={editing ? '完成自定义控制中心' : '自定义控制中心'}
                    title={editing ? '完成' : '自定义'}
                    onClick={toggleEditing}
                >
                    {editing ? <Check size={24} weight="bold" /> : <Plus size={27} weight="regular" />}
                </button>
                <span className="cc-grab" aria-hidden="true" />
                <button type="button" className="cc-tool-btn cc-power-btn" aria-label="电源键" title="锁屏" onClick={powerAction}>
                    <Power size={25} weight="bold" />
                </button>
            </header>

            {powerHint && (
                <div className="cc-power-hint" role="status">
                    电源键已模拟 · <button type="button" onClick={() => setPowerHint(false)}>知道了</button>
                </div>
            )}

            <div className="cc-scroll">
                {editing ? (
                    <div className="cc-edit" data-cc-edit>
                        <div className="cc-edit-intro">
                            <h2>自定义控制中心</h2>
                            <p>点组件移除；从下面把功能或应用快捷方式加进来。改动立即生效，下次拉下控制中心还在。</p>
                        </div>

                        <div className="cc-edit-section-title"><span>已添加 · {itemMetas.length}</span><button type="button" onClick={restoreDefaults}>恢复默认</button></div>
                        {itemMetas.length ? (
                            <div className="cc-edit-grid" role="list" aria-label="已添加的控制中心组件">
                                {itemMetas.map(item => {
                                    const key = controlCenterItemKey(item.kind, item.id);
                                    return (
                                        <button type="button" role="listitem" key={key} className="cc-edit-chip is-removable" onClick={() => removeItem(key)} aria-label={`移除 ${item.label}`}>
                                            <span className="cc-edit-chip-icon">{item.kind === 'builtin' ? builtinGlyph(item.id as ControlCenterBuiltinId, 21) : <AppTileGlyph app={item.app!} />}</span>
                                            <span className="cc-edit-chip-label">{item.label}</span>
                                            <X size={14} weight="bold" className="cc-edit-chip-x" />
                                        </button>
                                    );
                                })}
                            </div>
                        ) : <p className="cc-edit-empty">还没有快捷组件，请在下方添加。</p>}

                        {!!addableBuiltins.length && (
                            <>
                                <div className="cc-edit-section-title"><span>功能组件</span></div>
                                <div className="cc-edit-grid" aria-label="可添加的功能组件">
                                    {addableBuiltins.map(option => (
                                        <button type="button" key={option.id} className="cc-edit-chip is-add" onClick={() => addItem(controlCenterItemKey('builtin', option.id))} aria-label={`添加功能 ${option.label}`}>
                                            <span className="cc-edit-chip-icon">{builtinGlyph(option.id, 21)}</span>
                                            <span className="cc-edit-chip-label">{option.label}</span>
                                            <Plus size={14} weight="bold" className="cc-edit-chip-x" />
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}

                        <div className="cc-edit-section-title"><span>应用快捷方式</span><span className="cc-edit-hint">点一下添加</span></div>
                        <input
                            className="cc-app-search"
                            type="search"
                            value={appSearch}
                            onChange={event => setAppSearch(event.target.value)}
                            placeholder="搜索要添加的应用"
                            aria-label="搜索要添加的应用"
                        />
                        <div className="cc-edit-grid cc-app-add-grid" aria-label="可添加的应用快捷方式">
                            {addableApps.map(app => (
                                <button type="button" key={app.id} className="cc-edit-chip is-add is-app" onClick={() => addItem(controlCenterItemKey('app', app.id))} aria-label={`添加应用 ${app.name}`}>
                                    <span className="cc-app-tile-icon" style={{ backgroundImage: APP_GRADIENTS[app.color] || APP_GRADIENTS.slate }}>
                                        <AppTileGlyph app={app} />
                                    </span>
                                    <span className="cc-edit-chip-label">{app.name}</span>
                                    <Plus size={14} weight="bold" className="cc-edit-chip-x" />
                                </button>
                            ))}
                            {!addableApps.length && <p className="cc-edit-empty">没有找到可以添加的应用。</p>}
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="cc-top-grid">
                            <section className="cc-card cc-connect-card" aria-label="连接控制">
                                {QUICK_ORDER.map(entry => {
                                    const active = settings.quick[entry.key];
                                    return (
                                        <button
                                            type="button" key={entry.key}
                                            className={`cc-connect-btn cc-connect-${entry.key} ${active ? 'is-on' : ''}`}
                                            aria-label={entry.label}
                                            aria-pressed={active}
                                            title={entry.label}
                                            data-quick-key={entry.key}
                                            onClick={() => toggleQuick(entry.key)}
                                        >
                                            {quickGlyph(entry.key)}
                                        </button>
                                    );
                                })}
                            </section>

                            <section className="cc-card cc-music-card" aria-label="音乐">
                                <div className="cc-music-top">
                                    <div className={`cc-art ${current ? 'has-song' : ''}`}>
                                        {current?.albumPic ? <img src={current.albumPic} alt="" /> : <span className="cc-art-note">♪</span>}
                                    </div>
                                    <span className="cc-airplay" aria-hidden="true"><Airplay size={22} weight="fill" /></span>
                                </div>
                                <div className="cc-music-title" title={current?.name || '未在播放'}>{current?.name || '未在播放'}</div>
                                <div className="cc-music-artist" title={current?.artists || ''}>{current?.artists || ''}</div>
                                <div className="cc-music-controls">
                                    <button type="button" aria-label="上一首" disabled={!current} onClick={() => void prevSong()}><SkipBack size={20} weight="fill" /></button>
                                    <button type="button" className="cc-music-play" aria-label={playing ? '暂停' : '播放'} disabled={!current} onClick={() => togglePlay()}>{playing ? <Pause size={22} weight="fill" /> : <Play size={22} weight="fill" />}</button>
                                    <button type="button" aria-label="下一首" disabled={!current} onClick={() => void nextSong()}><SkipForward size={20} weight="fill" /></button>
                                </div>
                            </section>
                        </div>

                        <div className="cc-middle">
                            <div className="cc-card cc-utility-card">
                                <div className="cc-utility-buttons">
                                    <button type="button" className={`cc-round-btn ${settings.builtins.rotationLock ? 'is-on' : ''}`} aria-label="方向锁定" aria-pressed={settings.builtins.rotationLock} title="方向锁定" onClick={() => toggleBuiltin('rotationLock')}>
                                        <LockSimple size={23} weight="fill" />
                                    </button>
                                    <button type="button" className={`cc-round-btn ${settings.builtins.screenMirroring ? 'is-on is-green' : ''}`} aria-label="屏幕镜像" aria-pressed={settings.builtins.screenMirroring} title="屏幕镜像" onClick={() => toggleBuiltin('screenMirroring')}>
                                        <Screencast size={23} weight="fill" />
                                    </button>
                                </div>
                                <button type="button" className={`cc-focus-pill ${settings.builtins.focusMode ? 'is-on' : ''}`} aria-label="专注模式" aria-pressed={settings.builtins.focusMode} onClick={() => toggleBuiltin('focusMode')}>
                                    <span className="cc-focus-icon"><Moon size={19} weight="fill" /></span>
                                    <span className="cc-focus-label">{settings.builtins.focusMode ? '专注模式 · 已开启' : '专注模式'}</span>
                                    <CaretUp size={12} weight="bold" className="cc-focus-caret" />
                                </button>
                            </div>
                            <div className="cc-sliders">
                                <CCVerticalSlider id="brightness" label="屏幕亮度" value={settings.brightness} onChange={value => update(previous => ({ ...previous, brightness: value }))} />
                                <CCVerticalSlider id="volume" label="音量" value={settings.volume} onChange={value => update(previous => ({ ...previous, volume: value }))} />
                            </div>
                        </div>

                        <div className="cc-section-head">
                            <span>快捷组件</span>
                            <button type="button" className="cc-edit-link" onClick={toggleEditing}>编辑</button>
                        </div>

                        <div className="cc-item-grid" aria-label="控制中心快捷组件">
                            {itemMetas.map(item => {
                                const key = controlCenterItemKey(item.kind, item.id);
                                if (item.kind === 'app') {
                                    return (
                                        <button key={key} type="button" className="cc-shortcut-item" aria-label={`打开应用 ${item.label}`} onClick={() => launchApp(item.id)}>
                                            <span className="cc-item-icon cc-app-tile-icon" style={{ backgroundImage: APP_GRADIENTS[item.app!.color] || APP_GRADIENTS.slate }}>
                                                <AppTileGlyph app={item.app!} />
                                            </span>
                                            <span className="cc-item-label">{item.label}</span>
                                        </button>
                                    );
                                }
                                const id = item.id as ControlCenterBuiltinId;
                                const active = settings.builtins[id];
                                return (
                                    <button key={key} type="button" className={`cc-shortcut-item ${active ? 'is-on' : ''}`} aria-label={item.label} aria-pressed={active} data-cc-builtin={id} onClick={() => toggleBuiltin(id)}>
                                        <span className="cc-item-icon">{builtinGlyph(id)}</span>
                                        <span className="cc-item-label">{id === 'timer' && active ? '计时中' : item.label}</span>
                                    </button>
                                );
                            })}
                            {!itemMetas.length && (
                                <button type="button" className="cc-empty-add" onClick={toggleEditing}>
                                    <Plus size={20} weight="bold" /><span>添加快捷组件</span>
                                </button>
                            )}
                        </div>

                    </>
                )}
            </div>

            <button type="button" className="cc-collapse-btn" aria-label="收起控制中心" onClick={onClose}>
                <CaretDown size={20} weight="bold" />
            </button>
        </section>
    );
}
