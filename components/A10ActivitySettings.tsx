import React, {useEffect, useState} from 'react';
import type {APIConfig, CharacterProfile} from '../types';
import Switch from './os/Switch';
import {A10_SYNC_STATE_CHANGED, defaultA10Settings, getA10SyncPending, readA10Settings, saveA10Settings, syncA10Settings, type A10PendingSync, type A10Role, type A10Settings} from '../utils/a10Activity';
import {trackEvent} from '../utils/analytics';

const labels: Record<A10Role, string> = {forum_post: '论坛发帖', submission: '图文投稿', free_roam: '自由活动'};
const roles: A10Role[] = ['forum_post', 'submission', 'free_roam'];
export default function A10ActivitySettings({char, apiConfig}: {char: CharacterProfile; apiConfig: APIConfig}) {
  const [settings, setSettings] = useState<A10Settings>(() => defaultA10Settings(char));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<A10PendingSync | null>(null);
  useEffect(() => {
    let alive = true;
    void readA10Settings(char).then(value => {if (alive) setSettings(value);}).catch(() => {if (alive) setMessage('设置读取失败');});
    const refreshPending = () => {
      void getA10SyncPending(char.id).then(value => {if (alive) setPending(value);}).catch(() => {if (alive) setPending(null);});
    };
    refreshPending();
    window.addEventListener(A10_SYNC_STATE_CHANGED, refreshPending);
    return () => {alive = false; window.removeEventListener(A10_SYNC_STATE_CHANGED, refreshPending);};
  }, [char.id]);
  const updateRole = (role: A10Role, patch: Partial<A10Settings['roles'][A10Role]>) => setSettings(previous => ({...previous, roles: {...previous.roles, [role]: {...previous.roles[role], ...patch}}}));
  const save = async () => {
    if (settings.roles.submission.enabled && !(settings.imageUrl && /^https:\/\/\S+$/.test(settings.imageUrl) && settings.imageUrl.length <= 2048)) {setMessage('图文投稿需要一张不超过 2048 字符、可公开访问的 HTTPS 图片地址'); return;}
    if (settings.activeHours.start === settings.activeHours.end) {setMessage('开始和结束时间不能相同'); return;}
    if (roles.some(role => settings.roles[role].enabled && (!Number.isInteger(settings.roles[role].intervalMinutes) || settings.roles[role].intervalMinutes < 240 || settings.roles[role].intervalMinutes > 10080))) {setMessage('活动间隔请设为 240–10080 分钟'); return;}
    if (!settings.prompt?.trim()) {setMessage('请填写活动口吻或角色设定'); return;}
    setBusy(true); setMessage('');
    try {
      await saveA10Settings(char, settings);
      await syncA10Settings(char, apiConfig);
      trackEvent('角色后台活动设置同步成功');
      setMessage('后台活动设置已同步');
    } catch (error) { trackEvent('角色后台活动设置同步失败'); setMessage(`设置已保存在本机，云端同步待重试：${error instanceof Error ? error.message : '连接失败'}`); }
    finally {
      try { setPending(await getA10SyncPending(char.id)); } catch { /* 底账读不到时保留上一次展示 */ }
      setBusy(false);
    }
  };
  return <section className="rounded-xl border border-rose-100 bg-white p-4 space-y-3" aria-label="后台自主活动设置">
    <h3 className="font-semibold text-slate-800">后台自主活动</h3>
    {roles.map(role => <div key={role} className="border-t border-slate-100 pt-3">
      <div className="flex items-center justify-between gap-2"><span className="text-sm text-slate-700">{labels[role]}</span><Switch aria-label={`${labels[role]}后台运行`} checked={settings.roles[role].enabled} onChange={(enabled: boolean) => updateRole(role, {enabled})}/></div>
      {settings.roles[role].enabled && <label className="text-xs text-slate-600 flex items-center gap-2 mt-2">间隔（分钟）<input className="w-20 rounded border border-slate-200 px-2 py-1" inputMode="numeric" value={settings.roles[role].intervalMinutes} onChange={e => updateRole(role, {intervalMinutes: Number(e.target.value)})}/></label>}
    </div>)}
    <div className="flex gap-2 text-xs text-slate-600"><label>开始活动<input aria-label="开始活动" type="time" className="block rounded border border-slate-200 p-1" value={settings.activeHours.start} onChange={e => setSettings({...settings, activeHours: {...settings.activeHours, start: e.target.value}})}/></label><label>结束活动<input aria-label="结束活动" type="time" className="block rounded border border-slate-200 p-1" value={settings.activeHours.end} onChange={e => setSettings({...settings, activeHours: {...settings.activeHours, end: e.target.value}})}/></label></div>
    <label className="block text-xs text-slate-600">活动口吻 / 角色设定（可选，默认取角色人设）<textarea className="mt-1 w-full rounded border border-slate-200 px-2 py-1" rows={3} value={settings.prompt || ''} onChange={e => setSettings({...settings, prompt: e.target.value})}/></label>
    <label className="block text-xs text-slate-600">图文投稿画面（HTTPS 图片地址）<input className="mt-1 w-full rounded border border-slate-200 px-2 py-1" type="url" placeholder="https://…" value={settings.imageUrl || ''} onChange={e => setSettings({...settings, imageUrl: e.target.value})}/></label>
    <p className="text-xs text-slate-500">按角色时区运行；关闭客户端期间由后台执行，重开后同步已生成的内容。</p>
    <button className="rounded-lg bg-rose-500 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={busy} onClick={() => void save()}>{busy ? '同步中…' : '保存并同步'}</button>
    {pending && <p role="status" className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800">云端仍待同步：本机设置已保存{pending.error ? `（上次失败：${pending.error}）` : ''}。将在应用启动或 Worker 就绪时自动重试。</p>}
    {message && <p role="status" className="text-xs text-slate-600">{message}</p>}
  </section>;
}
