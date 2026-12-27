import { describe, expect, it } from 'vitest';
import { makeDish } from '../apps/room3d/cooking.js';
import { recentCookedDish } from './homeRecords';
import { serveCookedDish } from '../apps/a04/cookingRecord';
import type { Home3DState } from '../apps/room3d/types';

const dish = makeDish(['tomato', 'egg', 'egg'], ['salt']);
describe('独立做饭与小小窝共享菜品', () => {
    it('在原家园记录末尾写入完整成品，A02 用餐入口可读', () => {
        const home: Home3DState = { version: 1, activeRoomId: 'living', rooms: [{ id: 'living', name: '客厅', x: 0, z: 0, level: 0, wall: '', items: [] }], records: [] };
        const next = serveCookedDish(home, dish, 'Sully');
        expect(home.records).toEqual([]);
        expect(next.rooms).toBe(home.rooms);
        expect(next.records?.[0]).toMatchObject({ kind: 'action', actor: 'character', roomId: 'living', dish });
        expect(recentCookedDish(JSON.parse(JSON.stringify(next)))).toEqual(dish);
    });
    it('旧档缺少 records 或家园，仍能写入且不覆盖原字段', () => {
        const old = { version: 1, activeRoomId: 'room', rooms: [], activityLog: [{ at: 2, roomId: 'room', roomName: '旧房间', label: '煮饭', kind: 'activity-start' }] } as Home3DState;
        expect(serveCookedDish(old, dish, 'Sully').activityLog).toBe(old.activityLog);
        expect(recentCookedDish(serveCookedDish(old, dish, 'Sully'))).toEqual(dish);
        const fresh = serveCookedDish(undefined, dish, 'Sully');
        expect(fresh.rooms).toEqual([]);
        expect(fresh.records?.[0].roomName).toBe('厨房');
    });
    it('重复上桌各生成一条记录，最近一次菜品优先', () => {
        const first = serveCookedDish(undefined, dish, 'Sully');
        const second = makeDish(['rice', 'mushroom'], ['soy']);
        const next = serveCookedDish(first, second, 'Sully');
        expect(next.records).toHaveLength(2);
        expect(recentCookedDish(next)).toEqual(second);
    });
});
