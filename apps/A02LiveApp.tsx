import React, { useEffect, useRef, useState } from 'react';
import { useOS } from '../context/OSContext';
import type { CharacterProfile } from '../types';
import BackButton from '../components/os/BackButton';
import TokenImg from '../components/os/TokenImg';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { createEconomy, createIndexedDbEconomyStore, type EconomyChannel } from '../utils/xiaoshoujiEconomy';
import { openDB } from '../utils/db';
import { ContextBuilder } from '../utils/context';
import { resolveDialogueApi } from '../utils/characterApi';
import { llmApiType, normalizeLlmBaseUrl } from '../utils/llmEndpoint';
import { extractContent, safeFetchJson } from '../utils/safeApi';
import { trackEvent } from '../utils/analytics';
import { CharacterScene, scenePortrait } from './a02/CharacterScene';
import SubmissionPanel from './a02/SubmissionPanel';
import './a02/A02Scenes.css';

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
const CHANNELS: { value: EconomyChannel; label: string }[] = [
    { value: 'wechat', label: '微信' }, { value: 'alipay', label: '支付宝' }, { value: 'bank', label: '银行卡' },
];
export const segmentLiveScript = (input: string): string[] => input.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 40);

const A02LiveApp: React.FC = () => {
    const { characters, closeApp, apiConfig, userProfile } = useOS();
    const [tab, setTab] = useState<'posts'|'live'>('posts');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [script, setScript] = useState('');
    const [segment, setSegment] = useState(-1);
    const [playing, setPlaying] = useState(false);
    const [danmakuDraft, setDanmakuDraft] = useState('');
    const [danmaku, setDanmaku] = useState<string[]>([]);
    const [channel, setChannel] = useState<EconomyChannel>('wechat');
    const [giftBusy, setGiftBusy] = useState(false);
    const [scriptBusy, setScriptBusy] = useState(false);
    const [feedback, setFeedback] = useState('');
    const pendingGift = useRef<string | null>(null);
    const scriptAbort = useRef<AbortController | null>(null);
    useEffect(() => () => scriptAbort.current?.abort(), []);
    const character = characters.find(item => item.id === selectedId);
    const lines = segmentLiveScript(script);
    const speaking = playing && segment >= 0 && segment < lines.length;

    const leave = () => { setPlaying(false); setSelectedId(null); setSegment(-1); setFeedback(''); setDanmaku([]); };
    useLocalBackHandler(() => { leave(); return true; }, 20, selectedId !== null);
    useEffect(() => {
        if (!playing || !character || segment < 0) return;
        if (segment >= lines.length) { setPlaying(false); return; }
        const timer = window.setTimeout(() => {
            if (segment + 1 >= lines.length) setPlaying(false);
            else setSegment(segment + 1);
        }, Math.max(1800, Math.min(9000, lines[segment].length * 180)));
        return () => window.clearTimeout(timer);
    }, [playing, character?.id, segment, script]);

    const choose = (item: CharacterProfile) => { scriptAbort.current?.abort(); pendingGift.current = null; setSelectedId(item.id); setScript(''); setSegment(-1); setPlaying(false); setDanmaku([]); setFeedback(''); };
    const generateScript = async () => {
        if (!character || scriptBusy) return;
        const api = resolveDialogueApi(apiConfig, character);
        if (!api.baseUrl?.trim() || !api.model?.trim()) { setFeedback('请先在设置中配置对话模型。'); return; }
        const controller = new AbortController(); scriptAbort.current = controller;
        setScriptBusy(true); setFeedback('');
        try {
            const messages = await ContextBuilder.buildCharacterRequest({ char: character, user: userProfile, scene: 'apps.live' }, [
                { role: 'user', content: `请以你自己的口吻，为刚进入直播间的观众写 3 到 5 段简短直播台词。每段独占一行，聊聊你此刻想分享的事情。只输出台词，不写角色名、序号或舞台说明。` },
            ]);
            const base = normalizeLlmBaseUrl(api.baseUrl, llmApiType(api));
            const data = await safeFetchJson(`${base}/chat/completions`, {
                method: 'POST', signal: controller.signal,
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.apiKey || 'sk-none'}` },
                body: JSON.stringify({ model: api.model, messages, temperature: api.temperature ?? 0.85, max_tokens: 700, stream: false }),
            }, 0, 0, { appId: 'a02_live', appName: '直播', charId: character.id, charName: character.name, purpose: '生成直播台词' });
            const lines = segmentLiveScript(extractContent(data).replace(/^```[^\n]*\n?|```$/gm, ''));
            if (!lines.length) throw new Error('模型没有返回直播台词，请重试。');
            if (controller.signal.aborted) return;
            setScript(lines.join('\n')); setSegment(0); setPlaying(true); trackEvent('角色直播台词生成成功');
        } catch (error) {
            if (!controller.signal.aborted) { trackEvent('角色直播台词生成失败'); setFeedback(error instanceof Error ? error.message : '生成直播台词失败，请重试。'); }
        } finally {
            if (scriptAbort.current === controller) { scriptAbort.current = null; setScriptBusy(false); }
        }
    };
    const sendDanmaku = (event: React.FormEvent) => {
        event.preventDefault();
        const text = danmakuDraft.trim().slice(0, 80);
        if (!text) return;
        setDanmaku(prev => [...prev, text].slice(-4));
        setDanmakuDraft('');
    };
    const sendGift = async () => {
        if (!character || giftBusy) return;
        const commandId = pendingGift.current || `a02-live-gift:${crypto.randomUUID()}`;
        pendingGift.current = commandId;
        setGiftBusy(true); setFeedback('');
        try {
            const result = await economy.execute({ type: 'send-gift', actor: { kind: 'player' }, fromChannel: channel,
                to: { owner: { kind: 'character', characterId: character.id }, channel: 'wechat' }, amountCents: 100,
                note: '直播礼物', commandId, at: Date.now() });
            pendingGift.current = null;
            trackEvent('角色直播送礼成功');
            setFeedback(result.replayed ? '礼物已送达' : `已送给${character.name}一份礼物（虚拟金额 1 元）`);
        } catch (error) {
            // Keep the same command ID for a retry after an uncertain transaction outcome.
            trackEvent('角色直播送礼失败');
            setFeedback(error instanceof Error ? error.message : '送礼失败，请重试');
        } finally { setGiftBusy(false); }
    };

    return <div className="a02-app" data-testid="a02-live-app">
        <header className="a02-header"><BackButton onClick={tab === 'live' && character ? leave : closeApp} className="a02-back" /><h1>{tab === 'posts' ? '蟑蟑机 · 图文' : character ? `${character.name}的直播间` : '直播'}</h1></header>
        <nav className="a02-tabs" aria-label="蟑蟑机分区"><button type="button" aria-current={tab === 'posts' ? 'page' : undefined} onClick={()=>{setPlaying(false);setTab('posts');}}>图文投稿</button><button type="button" aria-current={tab === 'live' ? 'page' : undefined} onClick={()=>setTab('live')}>直播区</button></nav>
        {tab === 'posts' ? <SubmissionPanel authorName={userProfile.name || '我'}/> : !character ? <div className="a02-list">{characters.length ? characters.map(item => <button type="button" key={item.id} onClick={() => choose(item)}>
            {scenePortrait(item) && <TokenImg value={scenePortrait(item)} alt="" />}<span>{item.name}</span></button>) : <p>还没有角色，请先到神经链接添加角色。</p>}</div> :
        <main className="a02-content">
            <div className="a02-stage"><CharacterScene character={character} speaking={speaking} />
                <div className="a02-danmaku" aria-label="本场弹幕">{danmaku.map((text, i) => <span key={i}>{text}</span>)}</div>
                {speaking && <div className="a02-subtitle" role="status">{lines[segment]}</div>}</div>
            <div className="a02-panel a02-form"><label htmlFor="a02-script">直播台词（每行一段）</label>
                <textarea id="a02-script" value={script} onChange={e => { scriptAbort.current?.abort(); scriptAbort.current = null; setScriptBusy(false); setScript(e.target.value); setPlaying(false); setSegment(-1); }} placeholder="输入要播出的台词" maxLength={4000} />
                <button type="button" className="a02-primary" disabled={scriptBusy} onClick={() => void generateScript()}>{scriptBusy ? '正在生成台词…' : '让角色生成直播台词'}</button>
                <div className="a02-controls"><button type="button" disabled={!lines.length || scriptBusy} onClick={() => { setSegment(0); setPlaying(true); }}>开始播放</button>
                    <button type="button" className="a02-secondary" disabled={!playing} onClick={() => setPlaying(false)}>暂停</button>
                    <button type="button" className="a02-secondary" disabled={!lines.length || segment < 0 || segment >= lines.length - 1} onClick={() => { setSegment(segment + 1); setPlaying(true); }}>下一段</button></div>
                {segment >= 0 && <span aria-live="polite">{playing ? `第 ${segment + 1} / ${lines.length} 段` : '已暂停或播放结束'}</span>}
            </div>
            <form className="a02-panel a02-form" onSubmit={sendDanmaku}><label htmlFor="a02-danmaku-input">弹幕</label><input id="a02-danmaku-input" value={danmakuDraft} maxLength={80} onChange={e => setDanmakuDraft(e.target.value)} placeholder="说点什么" /><button className="a02-primary" type="submit" disabled={!danmakuDraft.trim()}>发送</button></form>
            <div className="a02-panel a02-form"><label htmlFor="a02-gift-channel">虚拟礼物 · 1 元</label><select id="a02-gift-channel" value={channel} onChange={e => { setChannel(e.target.value as EconomyChannel); pendingGift.current = null; }}>{CHANNELS.map(entry => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select>
                <button className="a02-primary" type="button" disabled={giftBusy} onClick={() => void sendGift()}>{giftBusy ? '送出中…' : '送礼物'}</button><p className="a02-feedback" role="status">{feedback}</p></div>
        </main>}
    </div>;
};
export default A02LiveApp;
