import React, { useEffect, useState } from 'react';
import {
    CaretRight, Cube, Gear, Images, PlayCircle, Plus, QrCode, ShieldCheck, Smiley, Storefront,
} from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { AppID } from '../types';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';

type WeChatMeProps = { onOpenMoments: () => void; onOpenApp?: (appId: AppID) => void; onOpenWallet: () => void };

const WECHAT_ID_KEY = 'xiaoshouji_wechat_id_v1';
const STATUS_KEY = 'xiaoshouji_wechat_status_v1';
const statusOptions = ['在线', '忙碌', '离开', '隐身'];

function readWeChatId(): string {
    try {
        const saved = localStorage.getItem(WECHAT_ID_KEY);
        if (saved) return saved;
        const id = `wxid_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem(WECHAT_ID_KEY, id);
        return id;
    } catch {
        return 'wxid_xiaoshouji';
    }
}

function readStatus(): string {
    try { return localStorage.getItem(STATUS_KEY) || ''; } catch { return ''; }
}

const WeChatMe: React.FC<WeChatMeProps> = ({ onOpenMoments, onOpenApp, onOpenWallet }) => {
    const { userProfile, openApp, addToast } = useOS();
    const openDestination = onOpenApp ?? openApp;
    const [wechatId] = useState(readWeChatId);
    const [status, setStatus] = useState(readStatus);
    const [statusOpen, setStatusOpen] = useState(false);

    useLocalBackHandler(() => {
        if (!statusOpen) return false;
        setStatusOpen(false);
        return true;
    }, 100, statusOpen);

    useEffect(() => {
        try { localStorage.setItem(STATUS_KEY, status); } catch { /* ignore */ }
    }, [status]);

    const setStatusValue = (value: string) => {
        setStatus(value);
        setStatusOpen(false);
    };

    const name = userProfile.name || '我';
    const openProfile = () => openDestination(AppID.User);

    return <div className="min-h-full bg-[#f7f7f7] pb-6" data-wechat-me="true">
        <section className="bg-white px-4 pb-5" style={{ paddingTop: 'var(--chrome-top)' }}>
            <div className="flex items-start gap-4">
                <button type="button" aria-label="个人资料" onClick={openProfile} className="shrink-0 overflow-hidden rounded-xl active:opacity-80">
                    {userProfile.avatar
                        ? <TokenImg value={userProfile.avatar} alt="" className="block h-20 w-20 object-cover" />
                        : <span className="flex h-20 w-20 items-center justify-center bg-[#5c8f6b] text-2xl text-white"><span>{Array.from(name)[0]}</span></span>}
                </button>
                <div className="min-w-0 flex-1 pt-1">
                    <button type="button" aria-label="查看个人资料" onClick={openProfile} className="block max-w-full text-left">
                        <div className="truncate text-[22px] font-semibold leading-8 text-slate-900">{name}</div>
                    </button>
                    <div className="mt-1 truncate text-sm text-slate-500">微信号：{wechatId}</div>
                    <div className="mt-3 flex items-center gap-2">
                        {status ? <span className="rounded-full bg-[#e8f5ec] px-3 py-1 text-xs text-[#2f8b4e]">{status}</span> : null}
                        <button type="button" aria-label="设置状态" onClick={() => setStatusOpen(true)} className="flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 active:bg-slate-50">
                            <Plus size={12} weight="bold" /> 状态
                        </button>
                        <span className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-[10px] text-slate-400">○</span>
                    </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2 pt-1">
                    <button type="button" aria-label="我的二维码" onClick={() => addToast(`微信号：${wechatId}`, 'info')} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 active:bg-slate-100">
                        <QrCode size={21} />
                    </button>
                    <button type="button" aria-label="个人资料" onClick={openProfile} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 active:bg-slate-100">
                        <CaretRight size={21} />
                    </button>
                </div>
            </div>
        </section>

        <section className="mt-2 bg-white">
            <MenuRow label="服务" icon={<ShieldCheck size={22} className="text-[#07c160]" />} onClick={onOpenWallet} />
        </section>
        <section className="mt-2 bg-white">
            <MenuRow label="收藏" icon={<Cube size={22} className="text-[#e5a92f]" />} onClick={() => addToast('收藏夹还没有内容', 'info')} />
            <MenuRow label="朋友圈" icon={<Images size={22} className="text-[#4c8fd8]" />} onClick={onOpenMoments} />
            <MenuRow label="哔哩哔哩" icon={<PlayCircle size={22} className="text-[#FB7299]" />} onClick={() => openDestination(AppID.XiaoshoujiLive)} />
            <MenuRow label="小店与卡包" icon={<Storefront size={22} className="text-[#e05a4f]" />} onClick={() => openDestination(AppID.Secondhand)} />
            <MenuRow label="表情" icon={<Smiley size={22} className="text-[#e5a92f]" />} onClick={() => addToast('表情管理还没有内容', 'info')} last />
        </section>
        <section className="mt-2 bg-white">
            <MenuRow label="设置" icon={<Gear size={22} className="text-[#4c8fd8]" />} onClick={() => openDestination(AppID.Settings)} last />
        </section>

        {statusOpen && <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label="设置微信状态" onClick={() => setStatusOpen(false)}>
            <div className="w-full max-w-sm rounded-3xl bg-white px-4 pb-4 pt-2 shadow-2xl" onClick={event => event.stopPropagation()}>
                <div className="px-2 pb-2 text-center text-sm font-semibold text-slate-700">设置状态</div>
                <div className="divide-y divide-slate-100">
                    {statusOptions.map(option => <button type="button" key={option} onClick={() => setStatusValue(option)} className="flex w-full items-center justify-between px-3 py-3 text-left text-sm text-slate-700 active:bg-slate-50">
                        <span>{option}</span>
                        {status === option && <span className="text-[#07c160]">✓</span>}
                    </button>)}
                    {status && <button type="button" onClick={() => setStatusValue('')} className="flex w-full items-center justify-between px-3 py-3 text-left text-sm text-slate-400 active:bg-slate-50">清除状态</button>}
                </div>
                <button type="button" onClick={() => setStatusOpen(false)} className="mt-2 w-full rounded-xl bg-slate-100 py-3 text-sm font-medium text-slate-600">取消</button>
            </div>
        </div>}
    </div>;
};

const MenuRow: React.FC<{ label: string; icon: React.ReactNode; onClick: () => void; last?: boolean }> = ({ label, icon, onClick, last }) => (
    <button type="button" onClick={onClick} className={`flex h-14 w-full items-center gap-3 px-4 text-left active:bg-slate-50 ${last ? '' : 'border-b border-slate-100'}`}>
        <span className="flex h-7 w-7 items-center justify-center">{icon}</span>
        <span className="flex-1 text-[16px] text-slate-900">{label}</span>
        <CaretRight size={19} className="text-slate-400" />
    </button>
);

export default WeChatMe;
