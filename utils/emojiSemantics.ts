import type { Emoji } from '../types';

/**
 * 表情图片的语义描述由「看图起名」在识别图片时生成，留在表情记录自身。
 * Emoji 是共享类型，不在这里扩字段；读写都走这层，旧记录没有描述时照常工作。
 */
export interface EmojiWithSemantics extends Emoji {
    semanticDescription?: string;
    /** 兼容早期可能写入的字段名。 */
    description?: string;
}

export function getEmojiSemanticDescription(emoji: Emoji): string {
    const row = emoji as EmojiWithSemantics;
    const value = row.semanticDescription ?? row.description;
    return typeof value === 'string' ? value.trim() : '';
}

/** 供提示词使用的图意参考。名称仍保持原样，描述只帮助理解图片本身。 */
export function buildEmojiSemanticReference(emojis: Emoji[]): string {
    return emojis
        .map((emoji) => {
            const description = getEmojiSemanticDescription(emoji);
            return description ? `${emoji.name}：${description}` : '';
        })
        .filter(Boolean)
        .join('；');
}
