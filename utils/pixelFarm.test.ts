import { describe, expect, it } from 'vitest';
import {
    FARM_CROPS,
    FARM_FISH_COOLDOWN_MS,
    FARM_PLOT_COUNT,
    farmPlotView,
    planFallbackFarmActions,
} from './pixelFarm';
import type { FarmActorState, FarmPlot } from './pixelFarm';

const owner = { kind: 'player' as const };

function farm(overrides: Partial<FarmActorState> = {}): FarmActorState {
    return {
        owner,
        plots: Array.from({ length: FARM_PLOT_COUNT }, (_, id) => ({ id, tilled: false } as FarmPlot)),
        seeds: { radish: 3, strawberry: 1, pumpkin: 0 },
        harvests: { radish: 0, strawberry: 0, pumpkin: 0 },
        fish: 0,
        ...overrides,
    };
}

describe('pixelFarm', () => {
    it('按真实时间计算生长阶段，浇水只提供一次额外生长进度', () => {
        const crop = FARM_CROPS[0];
        const plantedAt = 1_000;
        const dry: FarmPlot = { id: 0, tilled: true, cropId: crop.id, plantedAt };
        expect(farmPlotView(dry, plantedAt + crop.growMs * 0.4).stage).toBe(1);
        expect(farmPlotView(dry, plantedAt + crop.growMs).ready).toBe(true);
        const watered: FarmPlot = { ...dry, wateredAt: plantedAt + 100 };
        expect(farmPlotView(watered, plantedAt + crop.growMs * 0.5).ready).toBe(true);
        expect(farmPlotView(dry, plantedAt + crop.growMs * 0.5).ready).toBe(false);
    });

    it('没有模型时也能选出一组可执行的农活', () => {
        const fresh = farm();
        const actions = planFallbackFarmActions(fresh, 50_000);
        expect(actions.map(action => action.type)).toEqual(['till', 'fish']);
        expect(actions[0]).toEqual({ type: 'till', plot: 0 });

        const mature = farm({
            plots: [{ id: 0, tilled: true, cropId: 'radish', plantedAt: 1 }, ...fresh.plots.slice(1)],
        });
        const plan = planFallbackFarmActions(mature, 100_000);
        expect(plan[0]).toEqual({ type: 'harvest', plot: 0 });
        expect(plan.length).toBeLessThanOrEqual(2);
    });

    it('池塘冷却期间不会安排钓鱼', () => {
        const state = farm({ lastFishAt: 100_000 });
        const actions = planFallbackFarmActions(state, 100_000 + FARM_FISH_COOLDOWN_MS - 1);
        expect(actions.some(action => action.type === 'fish')).toBe(false);
    });
});
