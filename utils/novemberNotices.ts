// Separate, origin-wide read markers. The existing sullyos_update_ prefix keeps
// announcements shared across user spaces; lsMirror preserves them on recovery.
export const AMSG_RECENT_UPDATE_KEY = 'sullyos_update_20261115_amsg2_seen';
/** 已下线的打赏报告弹窗的旧已读键：仅保留字面量供旧数据与测试辨识，不再进入启动队列。 */
export const SULLY_SUPPORT_NOTICE_KEY = 'sullyos_update_20261201_receipts_seen';
export const HELP_STICKERS_UPDATE_KEY = 'sullyos_update_20261119_help_stickers_seen';
