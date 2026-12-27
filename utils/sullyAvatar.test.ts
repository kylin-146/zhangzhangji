import { describe, expect, it } from 'vitest';
import { SULLY_DEFAULT_AVATAR_URL, isLegacySullyArtworkUrl, migrateSullyArtworkUrl, shouldMigrateSullyAvatar } from './sullyAvatar';

const PAGE = 'https://qegj567-cloud.github.io/SullyOS/';

describe('阿蟑默认头像迁移', () => {
    it.each([
        'https://sharkpan.xyz/f/BZ3VSa/head.png',
        'sully/head.png',
        './sully/head.png',
        '/sully/head.png',
        '/SullyOS/sully/head.png',
        'https://qegj567-cloud.github.io/sully/head.png',
        'https://qegj567-cloud.github.io/SullyOS/sully/head.png',
        'https://cdn.jsdelivr.net/gh/qegj567-cloud/SullyOS-assets@main/bgm/SULLY/head.png',
    ])('识别旧默认地址 %s', value => {
        expect(shouldMigrateSullyAvatar(value, PAGE)).toBe(true);
    });

    it('recognizes legacy GitHub Pages URLs after cross-environment restore', () => {
        expect(shouldMigrateSullyAvatar('https://qegj567-cloud.github.io/sully/head.png', 'capacitor://localhost/')).toBe(true);
        expect(shouldMigrateSullyAvatar('https://qegj567-cloud.github.io/SullyOS/sully/head.png', 'http://localhost:5173/')).toBe(true);
    });

    it('不覆盖当前资产仓库地址或用户自定义头像', () => {
        expect(shouldMigrateSullyAvatar(SULLY_DEFAULT_AVATAR_URL, PAGE)).toBe(false);
        expect(shouldMigrateSullyAvatar('https://images.example/custom.png', PAGE)).toBe(false);
        expect(shouldMigrateSullyAvatar('/custom/sully/head.png', PAGE)).toBe(false);
    });

    it('旧表情立绘和情人节立绘统一迁移到新阿蟑图，普通自上传图片保持不变', () => {
        for (const file of ['01.png', '05.png', 'S2.png', 'VNormal.png', 'VBl.png']) {
            const old = `https://cdn.jsdelivr.net/gh/qegj567-cloud/SullyOS-assets@main/bgm/SULLY/${file}`;
            expect(isLegacySullyArtworkUrl(old)).toBe(true);
            expect(migrateSullyArtworkUrl(old)).toBe(SULLY_DEFAULT_AVATAR_URL);
        }
        expect(migrateSullyArtworkUrl('https://images.example/custom.png')).toBe('https://images.example/custom.png');
        expect(migrateSullyArtworkUrl('blobref:private-upload')).toBe('blobref:private-upload');
        expect(migrateSullyArtworkUrl(undefined)).toBeUndefined();
    });
});
