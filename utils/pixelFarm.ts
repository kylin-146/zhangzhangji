import { DB, openDB } from './db';
import { createLocalId } from './localId';
import { createEconomy, createIndexedDbEconomyStore, EconomyError } from './xiaoshoujiEconomy';
import type { EconomyChannel, EconomyOwner } from './xiaoshoujiEconomy';

/**
 * 像素农场：轻量种菜/钓鱼玩法。
 * 农场里的金币直接是全局钱包，不另建货币；买卖种子、收成和鱼都走全局经济账本。
 */

export const FARM_CROPS = [
    { id: 'radish', name: '萝卜', seedCostCents: 100, sellCents: 350, growMs: 45_000, image: 'radish.png', emoji: '🌱', accent: '#d95763', description: '长得快，适合第一次下地。' },
    { id: 'strawberry', name: '草莓', seedCostCents: 250, sellCents: 850, growMs: 90_000, image: 'strawberry.png', emoji: '🍓', accent: '#ff6b7a', description: '要一点耐心，但卖价更好。' },
    { id: 'pumpkin', name: '南瓜', seedCostCents: 500, sellCents: 1700, growMs: 150_000, image: 'pumpkin.png', emoji: '🎃', accent: '#e98532', description: '大个头，成熟的南瓜能压弯藤。' },
] as const;

export type CropId = typeof FARM_CROPS[number]['id'];
export type CropDefinition = typeof FARM_CROPS[number];

export const FARM_PLOT_COUNT = 9;
export const FARM_FISH_COOLDOWN_MS = 20_000;
export const FARM_FISH_PRICE_CENTS = 650;
export const FARM_INITIAL_SEEDS: Record<CropId, number> = { radish: 3, strawberry: 1, pumpkin: 0 };
export const FARM_SHOP_OWNER: EconomyOwner = { kind: 'character', characterId: '__pixel_farm_shop__' };
export const FARM_SHOP_CHANNEL: EconomyChannel = 'wechat';
const FARM_SHOP_FLOAT_CENTS = 10_000_000;
const FARM_ASSET_KEY = 'xiaoshouji_pixel_farm_v1';
export const FARM_CHANGED = 'xiaoshouji-pixel-farm-changed';

export interface FarmPlot {
    id: number;
    tilled: boolean;
    cropId?: CropId;
    plantedAt?: number;
    wateredAt?: number;
}

export interface FarmActorState {
    owner: EconomyOwner;
    plots: FarmPlot[];
    seeds: Record<CropId, number>;
    harvests: Record<CropId, number>;
    fish: number;
    lastFishAt?: number;
}

export interface FarmPlotView {
    crop?: CropDefinition;
    progress: number;
    stage: number;
    ready: boolean;
    watered: boolean;
}

export type FarmAction =
    | { type: 'till'; plot: number }
    | { type: 'plant'; plot: number; crop: CropId }
    | { type: 'water'; plot: number }
    | { type: 'harvest'; plot: number }
    | { type: 'fish' }
    | { type: 'buy_seed'; crop: CropId }
    | { type: 'sell_crop'; crop: CropId; qty?: number }
    | { type: 'sell_fish'; qty?: number };

interface FarmState {
    version: 1;
    farms: Record<string, FarmActorState>;
}

const economy = createEconomy(createIndexedDbEconomyStore(openDB));
let cache: FarmState | null = null;
let loadPromise: Promise<FarmState> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let shopPromise: Promise<void> | null = null;

const ownerKey = (owner: EconomyOwner) => owner.kind === 'player' ? 'player' : `character:${owner.characterId}`;
const nowMs = () => Date.now();
const notify = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(FARM_CHANGED)); };
const emptyState = (): FarmState => ({ version: 1, farms: {} });
const cropById = (id: CropId) => FARM_CROPS.find(crop => crop.id === id);

export function farmCrop(id: CropId): CropDefinition | undefined {
    return cropById(id);
}

export function farmPlotView(plot: FarmPlot, now: number): FarmPlotView {
    if (!plot.cropId || !plot.plantedAt) return { progress: 0, stage: 0, ready: false, watered: !!plot.wateredAt };
    const crop = cropById(plot.cropId);
    if (!crop) return { progress: 0, stage: 0, ready: false, watered: !!plot.wateredAt };
    // 浇水一次给这块地加 50% 生长进度，让轻量玩法不需要复杂的土壤湿度系统。
    const bonus = plot.wateredAt ? crop.growMs * 0.5 : 0;
    const progress = Math.min(1, Math.max(0, (now - plot.plantedAt + bonus) / crop.growMs));
    const stage = progress >= 1 ? 3 : progress >= 2 / 3 ? 2 : progress >= 1 / 3 ? 1 : 0;
    return { crop, progress, stage, ready: progress >= 1, watered: !!plot.wateredAt };
}

function newFarm(owner: EconomyOwner): FarmActorState {
    return {
        owner: structuredClone(owner),
        plots: Array.from({ length: FARM_PLOT_COUNT }, (_, id) => ({ id, tilled: false })),
        seeds: { ...FARM_INITIAL_SEEDS },
        harvests: { radish: 0, strawberry: 0, pumpkin: 0 },
        fish: 0,
    };
}

function normalizeFarm(raw: Partial<FarmActorState> | undefined, owner: EconomyOwner): FarmActorState {
    const fallback = newFarm(owner);
    if (!raw) return fallback;
    const plots = Array.from({ length: FARM_PLOT_COUNT }, (_, id) => {
        const input = raw.plots?.find(plot => plot?.id === id);
        const plot: FarmPlot = { id, tilled: !!input?.tilled };
        if (input?.cropId && cropById(input.cropId) && typeof input.plantedAt === 'number' && input.plantedAt > 0) {
            plot.cropId = input.cropId;
            plot.plantedAt = input.plantedAt;
            if (typeof input.wateredAt === 'number' && input.wateredAt > 0) plot.wateredAt = input.wateredAt;
        }
        return plot;
    });
    return {
        owner: structuredClone(owner),
        plots,
        seeds: {
            radish: Math.max(0, Math.floor(Number(raw.seeds?.radish) || 0)),
            strawberry: Math.max(0, Math.floor(Number(raw.seeds?.strawberry) || 0)),
            pumpkin: Math.max(0, Math.floor(Number(raw.seeds?.pumpkin) || 0)),
        },
        harvests: {
            radish: Math.max(0, Math.floor(Number(raw.harvests?.radish) || 0)),
            strawberry: Math.max(0, Math.floor(Number(raw.harvests?.strawberry) || 0)),
            pumpkin: Math.max(0, Math.floor(Number(raw.harvests?.pumpkin) || 0)),
        },
        fish: Math.max(0, Math.floor(Number(raw.fish) || 0)),
        ...(typeof raw.lastFishAt === 'number' ? { lastFishAt: raw.lastFishAt } : {}),
    };
}

function normalizeState(raw: unknown): FarmState {
    if (!raw || typeof raw !== 'object') return emptyState();
    const value = raw as Partial<FarmState>;
    const farms: Record<string, FarmActorState> = {};
    if (value.farms && typeof value.farms === 'object') {
        for (const [key, farm] of Object.entries(value.farms)) {
            if (!farm || typeof farm !== 'object') continue;
            const owner = farm.owner;
            if (!owner || (owner.kind !== 'player' && owner.kind !== 'character')) continue;
            farms[key] = normalizeFarm(farm, owner);
        }
    }
    return { version: 1, farms };
}

async function readState(): Promise<FarmState> {
    if (cache) return cache;
    if (!loadPromise) {
        loadPromise = (async () => {
            try {
                const raw = await DB.getAsset(FARM_ASSET_KEY);
                const state = raw ? normalizeState(JSON.parse(raw)) : emptyState();
                cache = state;
                return state;
            } catch {
                const state = emptyState();
                cache = state;
                return state;
            }
        })();
    }
    try { return await loadPromise; } catch (error) { loadPromise = null; throw error; }
}

async function persist(state: FarmState) {
    await DB.saveAsset(FARM_ASSET_KEY, JSON.stringify(state));
    cache = state;
    notify();
}

function serialize<T>(work: () => Promise<T>): Promise<T> {
    const run = queue.then(work, work);
    queue = run.then(() => undefined, () => undefined);
    return run;
}

async function ensureFarm(state: FarmState, owner: EconomyOwner) {
    const key = ownerKey(owner);
    if (!state.farms[key]) state.farms[key] = newFarm(owner);
    return state.farms[key];
}

async function ensureShop() {
    if (!shopPromise) shopPromise = (async () => {
        const account = { owner: FARM_SHOP_OWNER, channel: FARM_SHOP_CHANNEL };
        const balance = await economy.getBalance(account);
        if (balance > 0) return;
        try {
            await economy.execute({
                type: 'open-balance', account, amountCents: FARM_SHOP_FLOAT_CENTS,
                commandId: 'pixel-farm-shop-opening-float', at: Date.now(),
            });
        } catch (error) {
            if (!(error instanceof EconomyError) || error.code !== 'account_already_open') throw error;
        }
    })();
    return shopPromise;
}

async function pickWalletChannel(owner: EconomyOwner, amountCents: number): Promise<EconomyChannel> {
    const balances = await economy.getBalances(owner);
    const channel = (['wechat', 'alipay', 'bank'] as const).find(item => balances[item] >= amountCents);
    if (!channel) throw new Error('钱包余额不足');
    return channel;
}

export async function getFarm(owner: EconomyOwner): Promise<FarmActorState> {
    return serialize(async () => {
        const state = await readState();
        const before = !!state.farms[ownerKey(owner)];
        const farm = await ensureFarm(state, owner);
        if (!before) await persist(state);
        return structuredClone(farm);
    });
}

export async function getFarmWallet(owner: EconomyOwner): Promise<Record<EconomyChannel, number>> {
    return economy.getBalances(owner);
}

function commandId(prefix: string) {
    return `pixel-farm:${prefix}:${createLocalId()}`;
}

function validatePlot(action: { plot: number }): number {
    if (!Number.isInteger(action.plot) || action.plot < 0 || action.plot >= FARM_PLOT_COUNT) throw new Error('没有这块地');
    return action.plot;
}

export async function applyFarmAction(owner: EconomyOwner, action: FarmAction): Promise<{ farm: FarmActorState; message: string }> {
    return serialize(async () => {
        const state = await readState();
        const draft = structuredClone(state);
        const farm = await ensureFarm(draft, owner);
        const now = nowMs();
        let message = '';
        if (action.type === 'till') {
            const plot = farm.plots[validatePlot(action)];
            if (plot.cropId) throw new Error('这块地已经种了作物');
            if (plot.tilled) throw new Error('这块地已经开垦过了');
            plot.tilled = true;
            message = '翻开了一块新土地';
        } else if (action.type === 'plant') {
            const crop = cropById(action.crop);
            if (!crop) throw new Error('没有这种作物');
            const plot = farm.plots[validatePlot(action)];
            if (!plot.tilled) throw new Error('先开垦这块地');
            if (plot.cropId) throw new Error('这块地已经种了作物');
            if ((farm.seeds[action.crop] || 0) < 1) throw new Error('种子不够了');
            farm.seeds[action.crop] -= 1;
            plot.cropId = crop.id;
            plot.plantedAt = now;
            plot.wateredAt = undefined;
            message = `种下了${crop.name}`;
        } else if (action.type === 'water') {
            const plot = farm.plots[validatePlot(action)];
            const view = farmPlotView(plot, now);
            if (!view.crop) throw new Error('这块地还没有作物');
            if (view.ready) throw new Error('作物已经成熟了');
            if (plot.wateredAt) throw new Error('这块地已经浇过水了');
            plot.wateredAt = now;
            message = `给${view.crop.name}浇水，生长速度加快`;
        } else if (action.type === 'harvest') {
            const plot = farm.plots[validatePlot(action)];
            const view = farmPlotView(plot, now);
            if (!view.ready || !view.crop) throw new Error('作物还没有成熟');
            farm.harvests[view.crop.id] = (farm.harvests[view.crop.id] || 0) + 1;
            const name = view.crop.name;
            plot.cropId = undefined;
            plot.plantedAt = undefined;
            plot.wateredAt = undefined;
            message = `收获了${name}`;
        } else if (action.type === 'fish') {
            if (now - (farm.lastFishAt || 0) < FARM_FISH_COOLDOWN_MS) throw new Error('池塘还在恢复，等一会儿再钓');
            farm.fish += 1;
            farm.lastFishAt = now;
            message = '钓上来一条鱼';
        } else if (action.type === 'buy_seed') {
            const crop = cropById(action.crop);
            if (!crop) throw new Error('没有这种种子');
            const channel = await pickWalletChannel(owner, crop.seedCostCents);
            await ensureShop();
            await economy.execute({
                type: 'transfer', actor: owner, fromChannel: channel,
                to: { owner: FARM_SHOP_OWNER, channel: FARM_SHOP_CHANNEL }, amountCents: crop.seedCostCents,
                note: `农场购买${crop.name}种子`, commandId: commandId(`buy-seed:${action.crop}`), at: now,
            });
            farm.seeds[action.crop] = (farm.seeds[action.crop] || 0) + 1;
            message = `买了 1 包${crop.name}种子`;
        } else if (action.type === 'sell_crop') {
            const crop = cropById(action.crop);
            if (!crop) throw new Error('没有这种作物');
            const qty = Math.max(1, Math.floor(action.qty || 1));
            if ((farm.harvests[action.crop] || 0) < qty) throw new Error('仓库里没有这么多收成');
            await ensureShop();
            await economy.execute({
                type: 'transfer', actor: FARM_SHOP_OWNER, fromChannel: FARM_SHOP_CHANNEL,
                to: { owner, channel: 'wechat' }, amountCents: crop.sellCents * qty,
                note: `农场收购${crop.name}`, commandId: commandId(`sell-crop:${action.crop}`), at: now,
            });
            farm.harvests[action.crop] -= qty;
            message = `卖出 ${qty} 个${crop.name}，金币进入钱包`;
        } else if (action.type === 'sell_fish') {
            const qty = Math.max(1, Math.floor(action.qty || 1));
            if (farm.fish < qty) throw new Error('池塘里没有这么多鱼');
            await ensureShop();
            await economy.execute({
                type: 'transfer', actor: FARM_SHOP_OWNER, fromChannel: FARM_SHOP_CHANNEL,
                to: { owner, channel: 'wechat' }, amountCents: FARM_FISH_PRICE_CENTS * qty,
                note: '农场收购鱼获', commandId: commandId('sell-fish'), at: now,
            });
            farm.fish -= qty;
            message = `卖出 ${qty} 条鱼，金币进入钱包`;
        } else {
            throw new Error('未知的农场动作');
        }
        await persist(draft);
        return { farm: structuredClone(farm), message };
    });
}

/** 没有模型时也能工作的简单农活计划；一次最多两个动作。 */
export function planFallbackFarmActions(farm: FarmActorState, now = Date.now()): FarmAction[] {
    const actions: FarmAction[] = [];
    const views = farm.plots.map(plot => ({ plot, view: farmPlotView(plot, now) }));
    const ready = views.find(item => item.view.ready);
    if (ready) actions.push({ type: 'harvest', plot: ready.plot.id });
    const dry = views.find(item => !!item.view.crop && !item.view.ready && !item.view.watered);
    if (dry && actions.length < 2) actions.push({ type: 'water', plot: dry.plot.id });
    const emptyTilled = views.find(item => item.plot.tilled && !item.plot.cropId);
    if (emptyTilled && actions.length < 2) {
        const crop = (FARM_CROPS.find(item => (farm.seeds[item.id] || 0) > 0) || FARM_CROPS[0]).id;
        if ((farm.seeds[crop] || 0) > 0) actions.push({ type: 'plant', plot: emptyTilled.plot.id, crop });
    }
    const emptyUntilled = views.find(item => !item.plot.tilled);
    if (emptyUntilled && actions.length < 2) actions.push({ type: 'till', plot: emptyUntilled.plot.id });
    if (actions.length < 2 && now - (farm.lastFishAt || 0) >= FARM_FISH_COOLDOWN_MS) actions.push({ type: 'fish' });
    return actions.slice(0, 2);
}

export function farmOwnerKey(owner: EconomyOwner): string {
    return ownerKey(owner);
}
