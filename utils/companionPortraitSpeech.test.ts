import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import StaticCompanionPortrait from '../components/os/StaticCompanionPortrait';

it('角色说话才启用立绘轻动作，不改图片定位，且保留角色名称', () => {
  const props = { value: 'data:image/png;base64,iVBORw0KGgo=', characterName: '阿糯', spriteConfig: { x: 8, y: -3, scale: 1.25 } };
  const idle = renderToStaticMarkup(React.createElement(StaticCompanionPortrait, props));
  const talking = renderToStaticMarkup(React.createElement(StaticCompanionPortrait, { ...props, speaking: true }));
  expect(idle).not.toContain('companion-portrait-speaking');
  expect(talking).toContain('companion-portrait-speaking');
  expect(talking).toContain('translate(8%, -3%) scale(1.25)');
  expect(talking).toContain('阿糯');
});
