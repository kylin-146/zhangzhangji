import React, { useEffect, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import BackButton from '../components/os/BackButton';
import Switch from '../components/os/Switch';
import { drawCards, emptyPool, generateCardImage, generateCardVideo, readPool, savePool, setCardMedia, type GenerationConfig, type PoolCard, type PoolState } from '../utils/characterCardPool';
import { trackEvent } from '../utils/analytics';

const styles = ['from-indigo-900 via-violet-700 to-rose-500', 'from-slate-900 via-sky-800 to-teal-500', 'from-amber-900 via-orange-700 to-yellow-500'];
const artwork = (card: PoolCard) => <div className={`absolute inset-0 bg-gradient-to-br ${styles[card.name.length % styles.length]} flex items-center justify-center`}>
  <div aria-hidden="true" className="rounded-full border-2 border-white/35 w-32 h-32 flex items-center justify-center text-7xl text-white/80 font-serif">{card.name.slice(0, 1)}</div>
</div>;

const CharacterCardPoolApp: React.FC = () => {
  const { closeApp, characters } = useOS();
  const [pool, setPool] = useState<PoolState>(emptyPool);
  const current = useRef(pool);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<PoolCard[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [imageConfig, setImageConfig] = useState<GenerationConfig>({ endpoint: '', apiKey: '', model: '' });
  const [videoConfig, setVideoConfig] = useState<GenerationConfig>({ endpoint: '', apiKey: '', model: '' });
  const [mediaFailed, setMediaFailed] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { current.current = pool; }, [pool]);
  useEffect(() => { let active = true; readPool().then(value => { if (active) { current.current = value; setPool(value); setReady(true); } }).catch(() => { if (active) { setReady(true); setError('卡池读取失败，请重新打开。'); } }); return () => { active = false; abort.current?.abort(); }; }, []);
  const persist = async (next: PoolState) => { await savePool(next); current.current = next; setPool(next); };
  const draw = async (count: 1 | 10) => {
    if (busy || !ready) return;
    setError(''); setBusy('抽卡');
    try {
      const candidates = characters.map(char => ({ id: char.id, name: char.name || '未命名角色', description: char.description || '' }));
      const result = drawCards(current.current, candidates, count);
      await persist(result.state); trackEvent(count === 1 ? '角色卡池单抽完成' : '角色卡池十连完成'); setRevealed(result.drawn); setSelected(result.drawn[0].id);
      if (current.current.imageEnabled && imageConfig.endpoint && imageConfig.model) {
        for (const card of result.drawn) {
          try {
            const image = await generateCardImage(card, imageConfig);
            await persist(setCardMedia(current.current, card.id, { image }));
          } catch { setError('有卡面生成失败，已显示默认卡面。'); }
        }
      } else if (current.current.imageEnabled) setError('尚未配置卡面模型，本次使用默认卡面。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '抽卡失败，请重试。'); }
    finally { setBusy(null); }
  };
  const generate = async (card: PoolCard) => {
    if (busy) return;
    setError(''); setBusy(card.id);
    const controller = new AbortController(); abort.current = controller;
    try {
      if (!videoConfig.endpoint || !videoConfig.model) throw new Error('请先填写视频模型地址和模型 ID。');
      const video = await generateCardVideo(card, videoConfig, controller.signal);
      await persist(setCardMedia(current.current, card.id, { video }));
      setMediaFailed(null); trackEvent('角色卡池单卡视频完成');
    } catch (cause) { if (!controller.signal.aborted) { trackEvent('角色卡池单卡视频失败'); setError(cause instanceof Error ? cause.message : '视频生成失败，已显示静态卡面。'); } }
    finally { abort.current = null; setBusy(null); }
  };
  const card = pool.cards.find(item => item.id === selected);
  return <div className="min-h-full bg-[#101222] text-white pb-20" style={{ paddingTop: 'var(--chrome-top)' }} data-statusbar-tone="light">
    <header className="flex items-center gap-3 px-4 py-4 border-b border-white/10"><BackButton onClick={closeApp} /><h1 className="font-semibold text-lg">角色卡池</h1><span className="ml-auto text-sm text-white/60">{pool.cards.length} 张</span></header>
    <main className="px-4 space-y-5 pt-5">
      <section className="rounded-2xl bg-white/10 p-4 space-y-4">
        <div className="flex items-center justify-between gap-3"><span>卡面 AI 生图</span><Switch checked={pool.imageEnabled} disabled={!ready || !!busy} onChange={async checked => { try { await persist({ ...current.current, imageEnabled: checked }); } catch { setError('保存设置失败，请重试。'); } }} /></div>
        {pool.imageEnabled && <div className="grid gap-2">{(['endpoint', 'model', 'apiKey'] as const).map((key) => <input key={key} aria-label={{endpoint:'卡面模型地址',model:'卡面模型 ID',apiKey:'卡面模型密钥'}[key]} placeholder={{endpoint:'卡面模型地址（API 根地址）',model:'卡面模型 ID',apiKey:'卡面模型密钥'}[key]} type={key === 'apiKey' ? 'password' : 'text'} value={imageConfig[key]} onChange={event => setImageConfig({ ...imageConfig, [key]: event.target.value })} className="rounded-lg bg-white/10 px-3 py-2 text-white placeholder:text-white/40" />)}</div>}
        <div className="flex gap-3"><button type="button" disabled={!!busy || !ready} onClick={() => draw(1)} className="flex-1 rounded-xl bg-violet-500 py-3 font-semibold disabled:opacity-50">单抽</button><button type="button" disabled={!!busy || !ready} onClick={() => draw(10)} className="flex-1 rounded-xl bg-white/15 py-3 font-semibold disabled:opacity-50">十连</button></div>
        {busy === '抽卡' && <p role="status" className="text-sm text-white/70">正在揭卡……</p>}
        {!!revealed.length && <div className="flex flex-wrap gap-2" aria-label="本次抽到的卡">{revealed.map((item, index) => <button type="button" key={item.id} onClick={() => { setSelected(item.id); setMediaFailed(null); }} className="rounded-lg bg-white/15 px-3 py-2 text-sm animate-pulse" style={{ animationDelay: `${index * 80}ms`, animationIterationCount: 2 }}>{item.name}</button>)}</div>}
      </section>
      {error && <p role="alert" className="rounded-xl bg-rose-950 px-3 py-2 text-rose-100">{error}</p>}
      <section><h2 className="font-semibold mb-3">我的图鉴</h2>{pool.cards.length ? <div className="grid grid-cols-3 gap-2">{pool.cards.map(item => <button type="button" key={item.id} onClick={() => { setSelected(item.id); setMediaFailed(null); setError(''); }} className="relative aspect-[3/4] rounded-lg overflow-hidden border border-white/25 text-left">{artwork(item)}{item.image && <img key={item.image} src={item.image} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="absolute inset-0 h-full w-full object-cover" />}<span className="absolute bottom-0 inset-x-0 bg-black/60 p-1 text-xs truncate">{item.name}</span></button>)}</div> : <p className="text-sm text-white/60">还没有收藏，先抽一张吧。</p>}</section>
      {card && <section aria-label="卡片详情" className="rounded-2xl bg-white/10 p-4 space-y-3"><div className="relative aspect-[3/4] max-w-64 mx-auto overflow-hidden rounded-xl">{artwork(card)}{card.image && <img key={card.image} src={card.image} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="absolute inset-0 w-full h-full object-cover" />}{card.video && mediaFailed !== card.id && <video key={card.id + card.video} src={card.video} autoPlay muted playsInline loop onError={() => setMediaFailed(card.id)} className="absolute inset-0 w-full h-full object-cover" aria-label={`${card.name} 的视频`} />}</div><h3 className="text-lg font-semibold">{card.name}</h3><p className="text-sm text-white/65 line-clamp-3">{card.description}</p>{mediaFailed === card.id && <p role="status" className="text-sm text-white/60">视频无法播放，已显示静态卡面。</p>}
        <div className="space-y-2">{(['endpoint', 'model', 'apiKey'] as const).map(key => <input key={key} aria-label={{endpoint:'视频模型地址',model:'视频模型 ID',apiKey:'视频模型密钥'}[key]} placeholder={{endpoint:'视频模型地址（API 根地址）',model:'视频模型 ID',apiKey:'视频模型密钥'}[key]} type={key === 'apiKey' ? 'password' : 'text'} value={videoConfig[key]} onChange={event => setVideoConfig({ ...videoConfig, [key]: event.target.value })} className="w-full rounded-lg bg-white/10 px-3 py-2 text-white placeholder:text-white/40" />)}</div>
        <button type="button" disabled={!!busy} onClick={() => generate(card)} className="rounded-xl bg-violet-500 px-4 py-2 font-semibold disabled:opacity-50">{busy === card.id ? '正在生成视频…' : card.video ? '重新生成这张卡的视频' : '生成这张卡的视频'}</button>
      </section>}
    </main>
  </div>;
};
export default CharacterCardPoolApp;
