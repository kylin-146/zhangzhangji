import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import EmojiImage from '../components/chat/EmojiImage';

// 表情图还没读出来时，<img> 不能没有 src：浏览器会露出裂图图标和 alt 文字（「阿蟑偷看」）。
describe('表情图读出前先显示自己的占位', () => {
    it('本地表情令牌解析前用占位图', () => {
        const html = renderToStaticMarkup(createElement(EmojiImage, { value: 'blobref:missing-sticker', alt: '阿蟑偷看' }));
        expect(html).toContain('src="data:image/svg+xml');
    });
    it('地址为空时直接显示缺图占位', () => {
        const html = renderToStaticMarkup(createElement(EmojiImage, { value: '', alt: '' }));
        expect(html).toContain('src="data:image/svg+xml');
    });
});
