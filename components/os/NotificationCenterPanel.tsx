import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { BellSimple, GearSix, X } from '@phosphor-icons/react';
import { INSTALLED_APPS, Icons } from '../../constants';
import { useOS } from '../../context/OSContext';
import { AppID } from '../../types';
import {
    clearSystemNotifications, formatSystemNotificationTime, getSystemNotifications,
    markSystemNotificationsRead, subscribeSystemNotifications, type SystemNotificationEntry,
} from '../../utils/systemNotificationCenter';
import TokenImg from './TokenImg';

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const APP_ICON_BG: Record<string, string> = {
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

function NoticeIcon({ entry, avatar, charName }: { entry: SystemNotificationEntry; avatar?: string; charName?: string }) {
    if (entry.charId) {
        if (avatar) return <TokenImg value={avatar} alt="" className="nc-avatar" draggable={false} />;
        return <span className="nc-avatar nc-avatar-letter">{(charName || entry.title || '消').slice(0, 1)}</span>;
    }
    const app = entry.appId ? INSTALLED_APPS.find(item => item.id === entry.appId) : undefined;
    const Glyph = app ? (Icons[app.icon] || Icons.Settings) : BellSimple;
    return (
        <span className="nc-avatar nc-app-avatar" style={{ backgroundImage: app ? (APP_ICON_BG[app.color] || APP_ICON_BG.slate) : undefined }}>
            <Glyph className="nc-app-glyph" />
        </span>
    );
}

/**
 * iOS 通知中心风格：左侧日期/时间、半透明玻璃卡片、底部清空。
 * 数据来自全局 systemNotificationCenter 时间线（所有角色新消息 + 全局提醒）。
 */
export default function NotificationCenterPanel({ onClose }: { onClose: () => void }) {
    const { characters, openApp, setActiveCharacterId, virtualTime } = useOS();
    const notifications = useSyncExternalStore(subscribeSystemNotifications, getSystemNotifications, getSystemNotifications);
    const pressStartY = useRef<number | null>(null);

    useEffect(() => {
        markSystemNotificationsRead();
    }, [notifications]);

    const now = new Date();
    const monthDay = `${now.getMonth() + 1}月${now.getDate()}日`;
    const weekday = WEEKDAYS[now.getDay()];
    const timeText = `${String(virtualTime.hours).padStart(2, '0')}:${String(virtualTime.minutes).padStart(2, '0')}`;

    const openEntry = (entry: SystemNotificationEntry) => {
        onClose();
        if (entry.charId) {
            setActiveCharacterId(entry.charId);
            openApp(AppID.Chat);
            return;
        }
        if (entry.appId && INSTALLED_APPS.some(app => app.id === entry.appId)) {
            openApp(entry.appId as AppID);
        }
    };

    const openSettings = () => {
        onClose();
        openApp(AppID.Settings);
    };

    return (
        <section
            className="nc-panel system-panel"
            data-system-notification-center
            role="dialog"
            aria-modal="true"
            aria-label="消息通知"
            onPointerDown={event => {
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                const target = event.target as HTMLElement;
                if (target.closest('button,input,.nc-list')) return;
                pressStartY.current = event.clientY;
            }}
            onPointerUp={event => {
                if (pressStartY.current !== null) {
                    const distance = pressStartY.current - event.clientY;
                    if (distance > 56 || Math.abs(distance) < 4) onClose();
                }
                pressStartY.current = null;
            }}
            onPointerCancel={() => { pressStartY.current = null; }}
        >
            <div className="nc-scroll">
                <header className="nc-header">
                    <div className="nc-date-line">{monthDay} {weekday}</div>
                    <div className="nc-time-line" aria-label={`当前时间 ${timeText}`}>{timeText}</div>
                    <div className="nc-carrier-line">蟑蟑机 · 消息</div>
                    <div className="nc-header-side">
                        <button type="button" className="nc-gear-btn" aria-label="通知设置" title="打开设置" onClick={openSettings}>
                            <GearSix size={23} weight="fill" />
                        </button>
                        <div className="nc-status-line" aria-hidden="true">
                            <span className="nc-signal-bars"><i /><i /><i /><i /></span>
                            <span className="nc-wifi-dot">Wi-Fi</span>
                            <span className="nc-battery"><i /></span>
                        </div>
                    </div>
                </header>

                <div className="nc-count-line">
                    <span>{notifications.length ? `${notifications.length} 条通知` : '消息通知'}</span>
                </div>

                {notifications.length ? (
                    <div className="nc-list" role="list" aria-label="手机消息列表">
                        {notifications.map(entry => {
                            const character = entry.charId ? characters.find(item => item.id === entry.charId) : undefined;
                            const time = formatSystemNotificationTime(entry.at);
                            const sourceLabel = entry.appName || (entry.kind === 'message' ? '消息' : '手机提醒');
                            return (
                                <button
                                    type="button" role="listitem" key={entry.id}
                                    className={`nc-card ${entry.read ? '' : 'is-unread'}`}
                                    aria-label={`${entry.kind === 'message' ? `查看来自${entry.title}的消息` : `${entry.title}：${entry.body}`}`}
                                    onClick={() => openEntry(entry)}
                                >
                                    <span className="nc-card-icon"><NoticeIcon entry={entry} avatar={character?.avatar} charName={character?.name} /></span>
                                    <span className="nc-card-main">
                                        <span className="nc-card-top">
                                            <strong className="nc-card-title">{entry.title}</strong>
                                            <time className="nc-card-time" dateTime={new Date(entry.at).toISOString()}>{time}</time>
                                        </span>
                                        <span className="nc-card-source">{sourceLabel}{!!entry.count && entry.count > 1 ? ` · ${entry.count} 条` : ''}</span>
                                        <span className="nc-card-body">{entry.body}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <div className="nc-empty" role="status">
                        <span className="nc-empty-icon"><BellSimple size={42} weight="thin" /></span>
                        <strong>暂时没有新消息</strong>
                        <span>角色发来的消息和手机提醒会出现在这里</span>
                    </div>
                )}
            </div>

            <footer className="nc-footer">
                <button
                    type="button" className="nc-clear-all"
                    aria-label="清空所有消息通知" title="清空所有消息通知"
                    disabled={!notifications.length}
                    onClick={() => clearSystemNotifications()}
                >
                    <X size={28} weight="bold" />
                </button>
                <button type="button" className="nc-dismiss" onClick={onClose}>收起</button>
            </footer>
        </section>
    );
}
