export type SecondhandCategory =
    | 'camera'
    | 'lamp'
    | 'bag'
    | 'book'
    | 'digital'
    | 'clothing'
    | 'furniture'
    | 'other';

export const SECONDHAND_CATEGORY_OPTIONS: ReadonlyArray<{ id: SecondhandCategory; label: string }> = [
    { id: 'camera', label: '相机' },
    { id: 'lamp', label: '台灯' },
    { id: 'bag', label: '包包' },
    { id: 'book', label: '图书' },
    { id: 'digital', label: '数码' },
    { id: 'clothing', label: '服饰' },
    { id: 'furniture', label: '家具' },
    { id: 'other', label: '手作/其他' },
];

const CATEGORY_HINTS: ReadonlyArray<{ id: SecondhandCategory; words: readonly string[] }> = [
    { id: 'camera', words: ['相机', '摄像机', '镜头', 'camera'] },
    { id: 'lamp', words: ['台灯', '落地灯', '吊灯', '灯', 'lamp', 'light'] },
    { id: 'bag', words: ['包包', '手提包', '斜挎包', '背包', '书包', '钱包', 'bag'] },
    { id: 'book', words: ['图书', '书籍', '书本', '小说', '杂志', '课本', 'book'] },
    { id: 'digital', words: ['数码', '耳机', '手机', '电脑', '平板', '键盘', '鼠标', '音箱', '充电', 'headphone', 'laptop', 'tablet', 'phone', 'speaker', 'keyboard'] },
    { id: 'clothing', words: ['服饰', '衣服', '上衣', '外套', '裤子', '裙子', '鞋子', '帽子', 't恤', '衬衫', 'shirt', 'dress', 'shoes'] },
    { id: 'furniture', words: ['家具', '沙发', '椅子', '桌', '床', '柜', '书架', 'chair', 'sofa', 'table', 'desk', 'bed', 'furniture'] },
];

export function isSecondhandCategory(value: unknown): value is SecondhandCategory {
    return SECONDHAND_CATEGORY_OPTIONS.some(option => option.id === value);
}

/** Old listings predate the category field; infer a friendly icon without rewriting stored data. */
export function inferSecondhandCategory(title: string, description = ''): SecondhandCategory {
    const text = `${title} ${description}`.toLowerCase();
    return CATEGORY_HINTS.find(group => group.words.some(word => text.includes(word)))?.id ?? 'other';
}
