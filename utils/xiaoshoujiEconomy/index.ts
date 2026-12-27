export { createEconomy } from './economy.ts';
export { createIndexedDbEconomyStore, ECONOMY_STORE_NAME } from './indexedDb.ts';
export { legacyOpeningBalance, parseAmountCents } from './legacy.ts';
export type { EconomyReader, EconomyRecord, EconomyStore, EconomyTransaction } from './store.ts';
export * from './types.ts';

/** 账本写入成功后通知同页的其它钱包视图刷新（例如悬浮微信零钱与支付宝互转）。 */
export const ECONOMY_CHANGED_EVENT = 'xiaoshouji-economy-changed';
