import { describe, expect, it } from 'vitest';
import { homeRecords, makeHomeRecord, recentCookedDish } from './homeRecords';
import type { Home3DState } from '../apps/room3d/types';

const room = { roomId: 'kitchen', roomName: '厨房' };
const dish = { ingredients: ['tomato', 'egg'], seasonings: ['salt'], name: '番茄炒蛋', description: '番茄、鸡蛋，加盐炒制', feedback: '番茄和鸡蛋炒得真香！' };
const record = makeHomeRecord({ ...room, kind: 'action', source: 'user', actor: 'character', text: '尝了番茄炒蛋', dish });

describe('家园成品菜记录', () => {
  it('能从最新结构化记录读取实际做成的菜，备份 JSON 恢复后仍有效', () => {
    const home = { version: 1, activeRoomId: room.roomId, rooms: [], records: [record] } as Home3DState;
    expect(recentCookedDish(JSON.parse(JSON.stringify(home)))).toEqual(dish);
    expect(homeRecords(home)).toHaveLength(1);
  });

  it('旧家园记录和不完整的菜品元数据保持可读，不会猜测菜品', () => {
    const home = { version: 1, activeRoomId: room.roomId, rooms: [], records: [
      { ...record, dish: undefined },
      { ...record, id: 'broken', dish: { name: '未知' } },
    ] } as unknown as Home3DState;
    expect(recentCookedDish(home)).toBeUndefined();
    expect(homeRecords(home)).toHaveLength(2);
  });
});
