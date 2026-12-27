import { describe, expect, it } from 'vitest';
import { aiJsonText, parseAiJson } from './aiTextGeneration';

describe('AI 文本结果解析', () => {
    it('从代码块和前后说明里取出 JSON', () => {
        expect(parseAiJson('```json\n{"title":"今天","text":"正文"}\n```')).toEqual({ title: '今天', text: '正文' });
        expect(parseAiJson('这是结果：{"title":"今天","text":"正文"} 请查收')).toEqual({ title: '今天', text: '正文' });
        expect(parseAiJson('没有 JSON')).toBeNull();
    });
    it('字段限制长度并拒绝非字符串', () => {
        expect(aiJsonText('  测试内容  ', 2)).toBe('测试');
        expect(aiJsonText({ text: 'x' }, 10)).toBe('');
        expect(aiJsonText(undefined, 10)).toBe('');
    });
});
