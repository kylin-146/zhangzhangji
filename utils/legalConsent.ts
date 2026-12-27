/**
 * 旧版首次启动确认页的本地记录键。
 * 确认页已移除，不再读写这个键；保留常量是为了旧设备的用户空间共享、备份排除规则兼容。
 */
export const LEGAL_CONSENT_KEY = 'sullyos_notice_legal_consent_v1';

/** 反馈、举报和协议正文里统一使用的联系邮箱与运营方署名。 */
export const LEGAL_CONTACT_EMAIL = 'legal@yukine.cc';
export const LEGAL_OPERATOR = '蟑蟑机开发组';

export type LegalDocId = 'privacy' | 'terms';

/** 网页版 `?legal=privacy` / `?legal=terms` 仍可直接打开协议正文。 */
export function legalDocFromSearch(search: string): LegalDocId | null {
    const doc = new URLSearchParams(search).get('legal');
    return doc === 'privacy' || doc === 'terms' ? doc : null;
}
