import { DOCK_APPS } from '../constants';

/** 主屏幕底部固定栏最多放五款应用。 */
export const MAX_DOCK_APPS = 5;

/**
 * 归一化底栏成员与顺序。
 * - 从未保存过（旧存档/新用户）：沿用原来的三款出厂底栏。
 * - 保存过：完全以保存的列表为准，移除的不会自动补回来；空列表合法。
 * - 只认当前可见、可打开的应用；去重并最多保留五款。
 */
export function normalizeDockOrder(saved: readonly unknown[] | undefined, allowedAppIds: readonly string[]): string[] {
  const allowed = new Set(allowedAppIds);
  if (!Array.isArray(saved)) return DOCK_APPS.filter(id => allowed.has(id)).slice(0, MAX_DOCK_APPS);
  const result: string[] = [];
  for (const raw of saved) {
    if (typeof raw !== 'string' || !allowed.has(raw) || result.includes(raw)) continue;
    result.push(raw);
    if (result.length === MAX_DOCK_APPS) break;
  }
  return result;
}

/** 加入一款应用；已存在、不可用或已经满五款时返回 null，不改原列表。 */
export function appendDockApp(order: readonly string[], appId: string, allowedAppIds: readonly string[]): string[] | null {
  if (order.length >= MAX_DOCK_APPS || order.includes(appId) || !allowedAppIds.includes(appId)) return null;
  return [...order, appId];
}

/** 从底栏移除一款应用；它仍在桌面网格中可用。空列表合法。 */
export function removeDockApp(order: readonly string[], appId: string): string[] {
  return order.filter(id => id !== appId);
}

/** 把一款已在底栏中的应用拖到另一款的位置；source === target 或任一不存在时返回 null。 */
export function reorderDockApps(order: readonly string[], source: string, target: string): string[] | null {
  const from = order.indexOf(source);
  const to = order.indexOf(target);
  if (source === target || from < 0 || to < 0) return null;
  const next = [...order];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

