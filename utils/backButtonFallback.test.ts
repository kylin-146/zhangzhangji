// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clickVisibleBackButton } from './backButtonFallback';

describe('系统返回的可见返回按钮兜底', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
            width: 40, height: 40, top: 0, left: 0, right: 40, bottom: 40, x: 0, y: 0, toJSON: () => ({}),
        } as DOMRect);
    });
    afterEach(() => vi.restoreAllMocks());

    it('只点击最后一个可见的标准返回按钮', () => {
        const first = document.createElement('button');
        first.dataset.backButton = 'true';
        const hidden = document.createElement('button');
        hidden.dataset.backButton = 'true';
        hidden.style.display = 'none';
        const hiddenAncestor = document.createElement('div');
        hiddenAncestor.setAttribute('aria-hidden', 'true');
        const hiddenInside = document.createElement('button');
        hiddenInside.dataset.backButton = 'true';
        hiddenAncestor.appendChild(hiddenInside);
        const last = document.createElement('button');
        last.dataset.backButton = 'true';
        const clicks = { first: 0, hidden: 0, hiddenInside: 0, last: 0 };
        first.addEventListener('click', () => { clicks.first += 1; });
        hidden.addEventListener('click', () => { clicks.hidden += 1; });
        hiddenInside.addEventListener('click', () => { clicks.hiddenInside += 1; });
        last.addEventListener('click', () => { clicks.last += 1; });
        document.body.append(first, hidden, hiddenAncestor, last);

        expect(clickVisibleBackButton()).toBe(true);
        expect(clicks).toEqual({ first: 0, hidden: 0, hiddenInside: 0, last: 1 });
    });
    it('没有可见返回按钮时不拦截，让默认关闭 App 生效', () => {
        expect(clickVisibleBackButton()).toBe(false);
    });
    it('通用返回按钮带兜底标记，系统返回才能找到它', () => {
        const source = readFileSync('components/os/BackButton.tsx', 'utf8');
        expect(source).toContain('data-back-button="true"');
    });
});
