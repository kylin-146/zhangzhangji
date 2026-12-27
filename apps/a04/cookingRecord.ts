import type { Home3DState, HomeRecord } from '../room3d/types';
import { makeHomeRecord } from '../../utils/homeRecords';
import type { Dish } from '../room3d/cooking.js';

/** 独立厨房与小小窝共用 home3D.records；旧档缺少 records/rooms 也能直接上桌。 */
export function serveCookedDish(home: Home3DState | undefined, dish: Dish, ownerName: string): Home3DState {
    const room = home?.rooms?.find(item => item.id === home.activeRoomId) ?? home?.rooms?.find(item => /厨房/.test(item.name));
    const record: HomeRecord = makeHomeRecord({
        kind: 'action', source: 'user', actor: 'character',
        text: `${ownerName}尝了${dish.name}（${dish.description}）：${dish.feedback}`,
        dish: { ingredients: [...dish.ingredients], seasonings: [...dish.seasonings], name: dish.name, description: dish.description, feedback: dish.feedback },
        roomId: room?.id ?? 'kitchen', roomName: room?.name ?? '厨房',
    });
    return {
        ...(home ?? { version: 1 as const, activeRoomId: 'kitchen', rooms: [] }),
        records: [...(home?.records ?? []), record],
    };
}
