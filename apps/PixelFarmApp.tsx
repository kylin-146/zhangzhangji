import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useOS } from '../context/OSContext';
import { extractJson, safeFetchJson } from '../utils/safeApi';
import type { EconomyChannel, EconomyOwner } from '../utils/xiaoshoujiEconomy';
import {
    FARM_CROPS,
    FARM_FISH_COOLDOWN_MS,
    FARM_FISH_PRICE_CENTS,
    FARM_PLOT_COUNT,
    applyFarmAction,
    farmCrop,
    farmPlotView,
    getFarm,
    getFarmWallet,
    planFallbackFarmActions,
} from '../utils/pixelFarm';
import type { CropId, FarmAction, FarmActorState } from '../utils/pixelFarm';

const ASSET_BASE = `${((import.meta as any).env?.BASE_URL ?? '/') || '/'}pixel-farm/`;
const asset = (name: string) => `${ASSET_BASE}${name}`;
const money = (cents: number) => `¥${(Math.max(0, cents) / 100).toFixed(2)}`;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const PLOT_POSITIONS = [
    { x: 13, y: 34 }, { x: 33, y: 34 }, { x: 53, y: 34 },
    { x: 13, y: 57 }, { x: 33, y: 57 }, { x: 53, y: 57 },
    { x: 13, y: 79 }, { x: 33, y: 79 }, { x: 53, y: 79 },
];
const POND_POSITION = { x: 82, y: 53 };
const DEFAULT_POSITION = { x: 66, y: 68 };

type FarmActor = { id: string; name: string; owner: EconomyOwner };
type Wallet = Record<EconomyChannel, number>;

function actionPosition(action: FarmAction) {
    if (action.type === 'till' || action.type === 'plant' || action.type === 'water' || action.type === 'harvest') {
        return PLOT_POSITIONS[action.plot] || DEFAULT_POSITION;
    }
    if (action.type === 'fish') return POND_POSITION;
    return DEFAULT_POSITION;
}

export default function PixelFarmApp() {
    const { closeApp, characters, userProfile, apiConfig } = useOS();
    const [actorId, setActorId] = useState('player');
    const [farm, setFarm] = useState<FarmActorState | null>(null);
    const [wallet, setWallet] = useState<Wallet>({ wechat: 0, alipay: 0, bank: 0 });
    const [now, setNow] = useState(Date.now());
    const [selectedPlot, setSelectedPlot] = useState<number | null>(null);
    const [actorPos, setActorPos] = useState(DEFAULT_POSITION);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState('');
    const [aiLog, setAiLog] = useState<string[]>([]);
    const [usedFallback, setUsedFallback] = useState(false);

    const actors: FarmActor[] = useMemo(() => [
        { id: 'player', name: userProfile.name || '我', owner: { kind: 'player' } },
        ...characters.map(character => ({ id: character.id, name: character.name, owner: { kind: 'character' as const, characterId: character.id } })),
    ], [characters, userProfile.name]);
    const actor = actors.find(item => item.id === actorId) || actors[0];

    useEffect(() => {
        if (!actors.some(item => item.id === actorId) && actors[0]) setActorId(actors[0].id);
    }, [actors, actorId]);

    const load = useCallback(async () => {
        const [nextFarm, nextWallet] = await Promise.all([getFarm(actor.owner), getFarmWallet(actor.owner)]);
        setFarm(nextFarm);
        setWallet(nextWallet);
        setLoading(false);
    }, [actor.owner]);

    useEffect(() => {
        let alive = true;
        setLoading(true);
        setFarm(null);
        setSelectedPlot(null);
        setMessage('');
        setAiLog([]);
        setActorPos(DEFAULT_POSITION);
        void load().catch(error => {
            if (!alive) return;
            setMessage(error instanceof Error ? error.message : '农场读取失败');
            setLoading(false);
        });
        return () => { alive = false; };
    }, [load]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    const selected = selectedPlot !== null && farm ? farm.plots[selectedPlot] : undefined;
    const selectedView = selected ? farmPlotView(selected, now) : undefined;
    const walletTotal = wallet.wechat + wallet.alipay + wallet.bank;

    async function runAction(action: FarmAction, source = '手动') {
        if (busy || !farm) return;
        setBusy(true);
        setMessage('');
        try {
            setActorPos(actionPosition(action));
            await sleep(220);
            const result = await applyFarmAction(actor.owner, action);
            setFarm(result.farm);
            setMessage(result.message);
            const nextWallet = await getFarmWallet(actor.owner);
            setWallet(nextWallet);
            setAiLog(previous => [...previous.slice(-3), `${source}：${result.message}`]);
        } catch (cause) {
            setMessage(cause instanceof Error ? cause.message : '农活没做成');
        } finally {
            setBusy(false);
        }
    }

    function farmPrompt(state: FarmActorState) {
        const lines = state.plots.map(plot => {
            const view = farmPlotView(plot, now);
            if (!plot.tilled) return `地块${plot.id + 1}: 荒地，需要开垦`;
            if (!view.crop) return `地块${plot.id + 1}: 已开垦空地`;
            if (view.ready) return `地块${plot.id + 1}: ${view.crop.name}已成熟，可收获`;
            return `地块${plot.id + 1}: ${view.crop.name}生长中${view.watered ? '（已浇水）' : '（可浇水）'}，进度${Math.round(view.progress * 100)}%`;
        });
        return [
            `你是${actor.name}的像素农场角色。请根据当前农场，选择接下来最多 2 个动作。`,
            `当前农场：${lines.join('；')}。`,
            `种子库存：萝卜${state.seeds.radish}、草莓${state.seeds.strawberry}、南瓜${state.seeds.pumpkin}。`,
            `收成库存：萝卜${state.harvests.radish}、草莓${state.harvests.strawberry}、南瓜${state.harvests.pumpkin}；鱼${state.fish}条。`,
            `可用动作（JSON actions）：{"type":"till","plot":0-${FARM_PLOT_COUNT - 1}} 开垦；{"type":"plant","plot":0-${FARM_PLOT_COUNT - 1},"crop":"radish|strawberry|pumpkin"} 播种；{"type":"water","plot":0-${FARM_PLOT_COUNT - 1}} 浇水；{"type":"harvest","plot":0-${FARM_PLOT_COUNT - 1}} 收获；{"type":"fish"} 钓鱼；{"type":"buy_seed","crop":"radish|strawberry|pumpkin"} 买种子；{"type":"sell_crop","crop":"radish|strawberry|pumpkin","qty":1} 卖收成；{"type":"sell_fish","qty":1} 卖鱼。`,
            `只选择当前真正能做的动作，例如没有种子就不要播种、鱼塘冷却时不要钓鱼。播种优先选有库存的种子。不要输出解释或 Markdown，只输出 {"actions":[...]}。`,
        ].join('\n');
    }

    async function requestAiPlan(state: FarmActorState): Promise<FarmAction[]> {
        if (!apiConfig?.baseUrl || !apiConfig?.model) throw new Error('未配置模型');
        const data = await safeFetchJson(
            `${apiConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiConfig.apiKey || 'sk-none'}` },
                body: JSON.stringify({
                    model: apiConfig.model,
                    messages: [{ role: 'user', content: farmPrompt(state) }],
                    temperature: 0.7,
                    max_tokens: 600,
                    stream: false,
                }),
                __sullyFixedOutputLimit: true,
            },
            1, 0, { appName: '像素农场', purpose: '角色农场行动' },
        );
        const raw = String(data?.choices?.[0]?.message?.content || '');
        const parsed = extractJson(raw, { silent: true }) as { actions?: unknown[] } | null;
        if (!parsed || !Array.isArray(parsed.actions)) throw new Error('模型没有返回农场动作');
        const actions: FarmAction[] = [];
        for (const item of parsed.actions.slice(0, 2)) {
            if (!item || typeof item !== 'object') continue;
            const input = item as Record<string, unknown>;
            const type = String(input.type || '');
            if (type === 'till' || type === 'water' || type === 'harvest') {
                const plot = Number(input.plot);
                if (Number.isInteger(plot) && plot >= 0 && plot < FARM_PLOT_COUNT) actions.push({ type, plot });
            } else if (type === 'plant') {
                const plot = Number(input.plot);
                const crop = String(input.crop || '') as CropId;
                if (Number.isInteger(plot) && plot >= 0 && plot < FARM_PLOT_COUNT && farmCrop(crop)) actions.push({ type, plot, crop });
            } else if (type === 'fish') {
                actions.push({ type: 'fish' });
            } else if (type === 'buy_seed' || type === 'sell_crop') {
                const crop = String(input.crop || '') as CropId;
                if (!farmCrop(crop)) continue;
                if (type === 'buy_seed') actions.push({ type, crop });
                else actions.push({ type, crop, qty: Math.max(1, Math.floor(Number(input.qty) || 1)) });
            } else if (type === 'sell_fish') {
                actions.push({ type, qty: Math.max(1, Math.floor(Number(input.qty) || 1)) });
            }
        }
        return actions.slice(0, 2);
    }

    async function runAi(mode: 'farm' | 'fish') {
        if (busy || !farm) return;
        setBusy(true);
        setMessage(mode === 'fish' ? 'AI 正在看着池塘…' : 'AI 正在看今天的农活…');
        setUsedFallback(false);
        let actions: FarmAction[] = [];
        let usedModel = false;
        if (mode === 'fish') {
            actions = [{ type: 'fish' }];
        } else {
            try {
                actions = await requestAiPlan(farm);
                usedModel = actions.length > 0;
            } catch {
                actions = [];
            }
            if (actions.length === 0) {
                actions = planFallbackFarmActions(farm, Date.now());
                setUsedFallback(true);
            }
        }
        if (actions.length === 0) {
            setMessage('现在没有适合做的农活');
            setBusy(false);
            return;
        }
        const done: string[] = [];
        try {
            for (const action of actions) {
                setActorPos(actionPosition(action));
                await sleep(420);
                try {
                    const result = await applyFarmAction(actor.owner, action);
                    setFarm(result.farm);
                    setMessage(result.message);
                    done.push(result.message);
                    const nextWallet = await getFarmWallet(actor.owner);
                    setWallet(nextWallet);
                    await sleep(280);
                } catch (cause) {
                    done.push(cause instanceof Error ? cause.message : '动作未完成');
                }
            }
            if (done.length) setAiLog(previous => [...previous.slice(-3), `${mode === 'fish' ? 'AI 钓鱼' : usedModel ? 'AI 农活' : '简单农活'}：${done.join('；')}`]);
            if (!done.length) setMessage('今天的农活没有做成');
        } finally {
            setBusy(false);
        }
    }

    if (loading || !farm) {
        return (
            <main className="absolute inset-0 flex items-center justify-center bg-[#fff7df] text-[#65452d]" data-pixel-farm="true">
                <div className="text-center">
                    <img src={asset('farmer-sprite.png')} alt="" className="mx-auto h-28 w-auto animate-bounce" style={{ imageRendering: 'pixelated' }} />
                    <p className="mt-2 text-sm font-bold">农场正在开门…</p>
                </div>
            </main>
        );
    }

    return (
        <main className="absolute inset-0 flex flex-col overflow-hidden bg-[#9fd36d] text-[#3f3024] [image-rendering:pixelated]" data-pixel-farm="true" data-statusbar-tone="dark">
            <header className="shrink-0 bg-[#fff4d4] px-4 pb-3 shadow-sm" style={{ paddingTop: 'var(--chrome-top)' }}>
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <h1 className="text-[23px] font-black leading-none tracking-[0.04em] text-[#523a25]">像素农场</h1>
                        <p className="mt-1 text-[10px] font-bold text-[#9a7655]">先种一块地，再去池边钓一条鱼</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        <select aria-label="农场主人" value={actor.id} onChange={event => setActorId(event.target.value)}
                            className="max-w-[105px] rounded-full border-2 border-[#c79b65] bg-[#fffaf0] px-2.5 py-1.5 text-[11px] font-bold text-[#5c422d] outline-none">
                            {actors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select>
                        <button type="button" aria-label="关闭像素农场" onClick={closeApp}
                            className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#c79b65] bg-[#fffaf0] text-[14px] font-black text-[#6b4c30]">✕</button>
                    </div>
                </div>
                <div className="mt-3 flex items-center gap-2 rounded-2xl border-2 border-[#dfb984] bg-[#fff9e8] px-3 py-2 text-[11px]">
                    <span className="text-[17px]">🪙</span>
                    <span className="font-bold text-[#6b4c30]">金币 {money(walletTotal)}</span>
                    <span className="text-[#a07b57]">已接入全局钱包</span>
                    <span className="ml-auto max-w-[38%] truncate font-bold text-[#8a5e3c]">{actor.name}</span>
                </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 no-scrollbar">
                <div className="relative mt-3 overflow-hidden rounded-[24px] border-4 border-[#8a5a35] shadow-[0_5px_0_#694323]">
                    <img src={asset('farm-hero.webp')} alt="Muse 生成的像素农场" className="h-[150px] w-full object-cover" style={{ imageRendering: 'pixelated' }} />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#3e2a18]/80 to-transparent px-3 pb-2 pt-8 text-[11px] font-bold text-white">
                        {actor.name} 的农场 · {FARM_CROPS.length} 种作物 · 1 个池塘
                    </div>
                </div>

                {message && <div role="status" className="mt-2 rounded-2xl border-2 border-[#e6c18b] bg-[#fff9e8] px-3 py-2 text-[12px] font-bold text-[#6b4528]">{message}</div>}

                <section className="mt-3">
                    <div className="mb-2 flex items-center justify-between px-1">
                        <h2 className="text-[15px] font-black text-[#4e3521]">农场</h2>
                        <span className="text-[10px] font-bold text-[#56743e]">{busy ? 'AI/农场正在动…' : '点地块或池塘，也可以让 AI 来'}</span>
                    </div>
                    <div className="relative min-h-[360px] overflow-hidden rounded-[24px] border-4 border-[#8b5b36] bg-[#b6d977] shadow-[0_5px_0_#6b452a]">
                        <div className="absolute inset-0 opacity-25" style={{ backgroundImage: `url(${asset('farm-hero.webp')})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
                        <div className="relative flex gap-2 p-3" style={{ minHeight: 350 }}>
                            <div className="w-[65%]">
                                <div className="mb-1 flex items-center justify-between text-[11px] font-black text-[#3e5b2d]"><span>菜地</span><span>3 × 3</span></div>
                                <div className="grid grid-cols-3 gap-1.5">
                                    {farm.plots.map(plot => {
                                        const view = farmPlotView(plot, now);
                                        const active = selectedPlot === plot.id;
                                        return (
                                            <button key={plot.id} type="button" aria-label={`第${plot.id + 1}块地${view.ready ? '，可收获' : ''}`} onClick={() => setSelectedPlot(plot.id)}
                                                className={`relative aspect-square overflow-hidden rounded-[9px] border-2 text-left transition ${active ? 'border-[#ffe27a] ring-2 ring-[#ffe27a]' : 'border-[#694528]/40'} ${plot.tilled ? 'bg-[#9a623a]' : 'bg-[#7eae57]'}`}
                                                style={{ backgroundImage: plot.tilled ? 'repeating-linear-gradient(0deg, rgba(255,255,255,.07) 0 4px, transparent 4px 8px), repeating-linear-gradient(90deg, rgba(0,0,0,.08) 0 3px, transparent 3px 9px)' : 'repeating-linear-gradient(45deg, rgba(255,255,255,.08) 0 5px, transparent 5px 10px)' }}>
                                                <span className="absolute left-1 top-0.5 text-[9px] font-black text-white/70">{plot.id + 1}</span>
                                                {!plot.tilled && <span className="absolute inset-0 flex items-center justify-center text-[12px] font-black text-[#4f7e35]/80">荒地</span>}
                                                {plot.tilled && !view.crop && <span className="absolute inset-0 flex items-center justify-center text-[18px] text-[#653e24]/35">＋</span>}
                                                {view.crop && view.stage >= 2 && (
                                                    <img src={asset(view.crop.image)} alt={view.crop.name} className={`absolute inset-x-0 bottom-0 mx-auto h-[75%] w-auto max-w-[90%] object-contain ${view.ready ? 'drop-shadow-[0_0_4px_#ffe47d]' : 'opacity-80'}`} style={{ imageRendering: 'pixelated' }} />
                                                )}
                                                {view.crop && view.stage < 2 && <span className="absolute inset-0 flex items-center justify-center text-[25px]">{view.stage === 0 ? '🌱' : '🌿'}</span>}
                                                {view.crop && !view.ready && <span className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-full bg-black/25"><span className="block h-full rounded-full bg-[#ffe789]" style={{ width: `${Math.round(view.progress * 100)}%` }} /></span>}
                                                {view.ready && <span className="absolute right-1 top-1 rounded-full bg-[#ffe56f] px-1.5 py-0.5 text-[8px] font-black text-[#5a3a1e]">可收</span>}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <div className="w-[32%]">
                                <div className="mb-1 flex items-center justify-between text-[11px] font-black text-[#315b52]"><span>池塘</span><span>鱼 {farm.fish}</span></div>
                                <button type="button" aria-label="在池塘钓鱼" disabled={busy} onClick={() => void runAction({ type: 'fish' }, '手动钓鱼')}
                                    className="relative block h-[230px] w-full overflow-hidden rounded-[12px] border-2 border-[#2e6d72]/50 bg-[#4f9bdb] text-left active:scale-[0.99] disabled:opacity-70">
                                    <img src={asset('pond.webp')} alt="Muse 生成的像素池塘" className="h-full w-full object-cover" style={{ imageRendering: 'pixelated' }} />
                                    <span className="absolute inset-x-0 bottom-0 bg-[#183e4e]/75 px-2 py-1.5 text-center text-[10px] font-black text-white">
                                        钓鱼 · {Math.max(0, Math.ceil((FARM_FISH_COOLDOWN_MS - (now - (farm.lastFishAt || 0))) / 1000)) > 0 ? `${Math.ceil((FARM_FISH_COOLDOWN_MS - (now - (farm.lastFishAt || 0))) / 1000)}秒后` : '可以抛竿'}
                                    </span>
                                </button>
                                <div className="mt-2 rounded-xl bg-[#fff8e5]/90 px-2 py-2 text-[10px] font-bold leading-4 text-[#6c4c2c]">
                                    鱼价 {money(FARM_FISH_PRICE_CENTS)} / 条<br />金币进入当前钱包
                                </div>
                            </div>
                        </div>
                        <div className="pointer-events-none absolute inset-0">
                            <img src={asset('farmer-sprite.png')} alt="" className={`absolute w-[54px] max-w-none transition-[left,top] duration-700 ease-out ${busy ? 'animate-bounce' : ''}`}
                                style={{ left: `${actorPos.x}%`, top: `${actorPos.y}%`, transform: 'translate(-50%, -85%)', imageRendering: 'pixelated' }} />
                            <span className="absolute rounded-full bg-[#3a2517]/80 px-1.5 py-0.5 text-[9px] font-black text-white transition-[left,top] duration-700" style={{ left: `${actorPos.x}%`, top: `${actorPos.y}%`, transform: 'translate(-50%, 0)' }}>{actor.name}</span>
                        </div>
                    </div>
                </section>

                <section className="mt-3 rounded-[22px] border-2 border-[#dfb984] bg-[#fff9e8] p-3">
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <h2 className="text-[14px] font-black text-[#4e3521]">像素小人</h2>
                            <p className="mt-0.5 text-[10px] font-bold text-[#a17c58]">{usedFallback ? '这次按简单农活规则' : 'AI 可以替你照顾农场'}</p>
                        </div>
                        <div className="flex gap-2">
                            <button type="button" disabled={busy} onClick={() => void runAi('farm')} className="rounded-full border-2 border-[#6d4b2c] bg-[#f3b44f] px-3 py-2 text-[11px] font-black text-[#4a2f18] disabled:opacity-50">AI 干农活</button>
                            <button type="button" disabled={busy} onClick={() => void runAi('fish')} className="rounded-full border-2 border-[#2c5f6f] bg-[#7bd2d5] px-3 py-2 text-[11px] font-black text-[#123d47] disabled:opacity-50">AI 钓鱼</button>
                        </div>
                    </div>
                    {aiLog.length > 0 && <p className="mt-2 truncate rounded-xl bg-[#f6e4be] px-2 py-1.5 text-[10px] font-bold text-[#7a5735]">最近：{aiLog.slice(-2).join(' · ')}</p>}
                </section>

                <section className="mt-3 rounded-[22px] border-2 border-[#dfb984] bg-[#fff9e8] p-3">
                    <div className="flex items-center justify-between">
                        <h2 className="text-[14px] font-black text-[#4e3521]">农具与当前地块</h2>
                        <span className="text-[10px] font-bold text-[#a17c58]">{selectedPlot === null ? '点一下菜地' : `第 ${selectedPlot + 1} 块地`}</span>
                    </div>
                    {!selected && <p className="mt-3 rounded-xl bg-[#f6e4be] px-3 py-3 text-center text-[11px] font-bold text-[#8b6948]">点一块地：荒地可以开垦，空地可以播种。</p>}
                    {selected && (
                        <div className="mt-3">
                            <div className="flex items-center gap-3">
                                {selectedView?.crop && selectedView.stage >= 2 ? <img src={asset(selectedView.crop.image)} alt="" className="h-14 w-14 object-contain" style={{ imageRendering: 'pixelated' }} /> : <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#d9b586] text-2xl">{selectedView?.crop ? (selectedView.stage === 0 ? '🌱' : '🌿') : selected.tilled ? '＋' : '🌾'}</span>}
                                <div className="min-w-0 flex-1">
                                    <div className="text-[12px] font-black text-[#4e3521]">
                                        {!selected.tilled ? '荒地' : !selected.cropId ? '已开垦的空地' : selectedView?.ready ? `${selectedView.crop?.name}成熟了` : selectedView?.crop?.name}
                                    </div>
                                    <div className="mt-1 text-[10px] font-bold text-[#9a7655]">
                                        {selected.cropId && selectedView ? `${Math.round(selectedView.progress * 100)}%${selectedView.watered ? ' · 已浇水' : ' · 未浇水'}` : selected.tilled ? '选一种种子播种' : '开垦后可以播种'}
                                    </div>
                                    {selected.cropId && selectedView && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#d9b586]"><div className="h-full rounded-full bg-[#57a95c]" style={{ width: `${Math.round(selectedView.progress * 100)}%` }} /></div>}
                                </div>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-2">
                                {!selected.tilled && <button type="button" disabled={busy} onClick={() => void runAction({ type: 'till', plot: selected.id })} className="rounded-xl border-2 border-[#6b4a2c] bg-[#d99a57] px-4 py-2.5 text-[12px] font-black text-[#3f2b1a] disabled:opacity-50">开垦</button>}
                                {selected.tilled && !selected.cropId && FARM_CROPS.map(crop => (
                                    <button key={crop.id} type="button" disabled={busy || (farm.seeds[crop.id] || 0) < 1} onClick={() => void runAction({ type: 'plant', plot: selected.id, crop: crop.id })}
                                        className="flex items-center gap-1 rounded-xl border-2 border-[#7b5a36] bg-[#f3ddb0] px-2.5 py-1.5 text-[11px] font-black text-[#5b3d24] disabled:opacity-40">
                                        <img src={asset(crop.image)} alt="" className="h-6 w-6 object-contain" />种{crop.name}（{farm.seeds[crop.id] || 0}）
                                    </button>
                                ))}
                                {selected.cropId && !selectedView?.ready && !selectedView?.watered && <button type="button" disabled={busy} onClick={() => void runAction({ type: 'water', plot: selected.id })} className="rounded-xl border-2 border-[#3a6870] bg-[#8fd4d5] px-4 py-2.5 text-[12px] font-black text-[#123d47] disabled:opacity-50">浇水</button>}
                                {selected.cropId && selectedView?.ready && <button type="button" disabled={busy} onClick={() => void runAction({ type: 'harvest', plot: selected.id })} className="rounded-xl border-2 border-[#6d4a21] bg-[#ffd85e] px-4 py-2.5 text-[12px] font-black text-[#4a2f18] disabled:opacity-50">收获</button>}
                            </div>
                        </div>
                    )}
                </section>

                <section className="mt-3 rounded-[22px] border-2 border-[#dfb984] bg-[#fff9e8] p-3">
                    <div className="flex items-center justify-between">
                        <div><h2 className="text-[14px] font-black text-[#4e3521]">种子商店</h2><p className="mt-0.5 text-[10px] font-bold text-[#a17c58]">用全局钱包买种子</p></div>
                        <span className="text-[11px] font-black text-[#7b5735]">{money(walletTotal)}</span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                        {FARM_CROPS.map(crop => (
                            <div key={crop.id} className="rounded-2xl border-2 border-[#e0be8d] bg-[#fffdf5] p-2 text-center">
                                <img src={asset(crop.image)} alt={crop.name} className="mx-auto h-14 w-14 object-contain" style={{ imageRendering: 'pixelated' }} />
                                <div className="mt-1 text-[11px] font-black text-[#5b3d24]">{crop.name}</div>
                                <div className="text-[10px] font-bold text-[#a17c58]">种子 {farm.seeds[crop.id] || 0}</div>
                                <button type="button" disabled={busy || walletTotal < crop.seedCostCents} onClick={() => void runAction({ type: 'buy_seed', crop: crop.id }, '手动买种子')}
                                    className="mt-1.5 w-full rounded-lg border border-[#7b5a36] bg-[#f0cc86] py-1.5 text-[10px] font-black text-[#54371f] disabled:opacity-40">{money(crop.seedCostCents)} 买</button>
                            </div>
                        ))}
                    </div>
                </section>

                <section className="mt-3 rounded-[22px] border-2 border-[#dfb984] bg-[#fff9e8] p-3">
                    <div className="flex items-center justify-between"><h2 className="text-[14px] font-black text-[#4e3521]">仓库</h2><span className="text-[10px] font-bold text-[#a17c58]">卖出的金币直接进钱包</span></div>
                    <div className="mt-2 space-y-2">
                        {FARM_CROPS.map(crop => (
                            <div key={crop.id} className="flex items-center gap-2 rounded-2xl border-2 border-[#ecd2a6] bg-[#fffdf5] p-2.5">
                                <img src={asset(crop.image)} alt="" className="h-10 w-10 object-contain" style={{ imageRendering: 'pixelated' }} />
                                <div className="min-w-0 flex-1"><div className="text-[12px] font-black text-[#5b3d24]">{crop.name} × {farm.harvests[crop.id] || 0}</div><div className="text-[10px] font-bold text-[#a17c58]">收购价 {money(crop.sellCents)}</div></div>
                                <button type="button" disabled={busy || (farm.harvests[crop.id] || 0) < 1} onClick={() => void runAction({ type: 'sell_crop', crop: crop.id, qty: farm.harvests[crop.id] || 0 }, '手动卖收成')}
                                    className="rounded-lg border-2 border-[#6b4a2c] bg-[#f3b44f] px-3 py-1.5 text-[10px] font-black text-[#4a2f18] disabled:opacity-40">卖出</button>
                            </div>
                        ))}
                        <div className="flex items-center gap-2 rounded-2xl border-2 border-[#ecd2a6] bg-[#fffdf5] p-2.5">
                            <img src={asset('pond.webp')} alt="" className="h-10 w-10 rounded-lg object-cover" />
                            <div className="min-w-0 flex-1"><div className="text-[12px] font-black text-[#5b3d24]">池塘鱼获 × {farm.fish}</div><div className="text-[10px] font-bold text-[#a17c58]">收购价 {money(FARM_FISH_PRICE_CENTS)} / 条</div></div>
                            <button type="button" disabled={busy || farm.fish < 1} onClick={() => void runAction({ type: 'sell_fish', qty: farm.fish }, '手动卖鱼')}
                                className="rounded-lg border-2 border-[#2c5f6f] bg-[#8fd4d5] px-3 py-1.5 text-[10px] font-black text-[#123d47] disabled:opacity-40">卖出</button>
                        </div>
                    </div>
                </section>

                <p className="mt-3 text-center text-[10px] font-bold text-[#557a3c]">农场金币与全局钱包共用同一本账 · 本 App 图片由 Muse 生成</p>
            </div>
        </main>
    );
}
