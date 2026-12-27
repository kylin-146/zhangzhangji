/** 内置阿蟑统一的头像与静态立绘；同目录资源随网页与安装包一起发布。 */
export const SULLY_DEFAULT_AVATAR_URL = 'azhang/portrait.png';

const OLD_SULLY_AVATAR_URL = 'https://sharkpan.xyz/f/BZ3VSa/head.png';
const CDN_SULLY_AVATAR_URL = 'https://cdn.jsdelivr.net/gh/qegj567-cloud/SullyOS-assets@main/bgm/SULLY/head.png';
const LEGACY_LOCAL_PATHS = new Set([
    '/sully/head.png',
    '/SullyOS/sully/head.png',
]);
const LEGACY_GITHUB_PAGES_HOST = 'qegj567-cloud.github.io';
const LEGACY_BUILTIN_ARTWORK_PATH = /\/bgm\/SULLY\/(?:head|0[1-5]|S2|V(?:Normal|ha|sad|An|shy|Bl))\.png$/i;

/** 是否指向阿蟑曾用的内置头像、表情差分立绘或情人节立绘（不识别用户自上传的图片）。 */
export function isLegacySullyArtworkUrl(value: string | undefined): boolean {
    if (!value) return false;
    try {
        return LEGACY_BUILTIN_ARTWORK_PATH.test(new URL(value).pathname);
    } catch {
        return false;
    }
}

/** 把旧的内置脸图换而保留用户自己的图片。 */
export function migrateSullyArtworkUrl(value: string | undefined): string | undefined {
    return isLegacySullyArtworkUrl(value) ? SULLY_DEFAULT_AVATAR_URL : value;
}

/**
 * 只识别阿蟑曾经使用过的默认头像地址。
 * 用户自定义头像即使文件名同为 head.png，也不会被覆盖。
 */
export function shouldMigrateSullyAvatar(value: string | undefined, pageHref?: string): boolean {
    const avatar = String(value || '').trim();
    if (!avatar) return false;
    if (avatar === OLD_SULLY_AVATAR_URL) return true;
    if (avatar === CDN_SULLY_AVATAR_URL) return true;
    if (avatar === 'sully/head.png' || avatar === './sully/head.png') return true;

    try {
        const page = new URL(
            pageHref || (typeof window !== 'undefined'
                ? window.location.href
                : 'https://local.invalid/SullyOS/'),
        );
        const resolved = new URL(avatar, page);
        return LEGACY_LOCAL_PATHS.has(resolved.pathname)
            && (resolved.origin === page.origin
                || resolved.hostname === LEGACY_GITHUB_PAGES_HOST);
    } catch {
        return false;
    }
}
