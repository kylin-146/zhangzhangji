import { beforeEach, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { commitSpaceRows } from './userSpaceData';
import { saveUserSpaces } from './userSpaces';
import { DB, openDB } from './db';
import {
    importSticker,
    newPersonalGroup,
    openStickerFiles,
    setStickerRoleVisibility,
    suggestStickerNames,
} from './emojiLibrary';
import { ChatPrompts } from './chatPrompts';
import { CHAT_BUBBLE_FORMAT_RULES } from './chatOutputStylePrompt';
import { prepareEmojiExport } from './emojiExport';

const gif = new File(
    [
        Uint8Array.from(
            Buffer.from(
                '47494638396101000100800000000000ffffff21f904000a0000002c000000000100010000020244010021f904000a0000002c00000000010001000002024c01003b',
                'hex'
            )
        ),
    ],
    '探头.gif',
    { type: 'image/gif' }
);

beforeEach(async () => {
    saveUserSpaces([{ id: 'default', name: '本地' }]);
    await commitSpaceRows(
        await openDB(),
        { emojis: [], emoji_categories: [], messages: [], characters: [] },
        true
    );
});

it('导入的分组默认仅自己使用；分配给角色后进入该角色清单并从其他角色隐藏', async () => {
    const imported = newPersonalGroup('小猫');
    expect(imported).toMatchObject({ personalOnly: true });
    expect(imported.allowedCharacterIds).toBeUndefined();
    const assigned = setStickerRoleVisibility(imported, 'char-a', ['char-a', 'char-b'], true);
    expect(assigned).toMatchObject({ personalOnly: false, allowedCharacterIds: ['char-a'] });

    await DB.saveEmoji('探头', 'https://example.test/probe.gif', imported.id);
    await DB.saveEmojiCategory(assigned);

    const emojis = await DB.getEmojis();
    const categories = await DB.getEmojiCategories();
    expect(ChatPrompts.filterVisibleEmojis(emojis, categories, 'char-a').emojis.map(e => e.name)).toEqual(['探头']);
    expect(ChatPrompts.filterVisibleEmojis(emojis, categories, 'char-b').emojis).toEqual([]);
    expect(ChatPrompts.buildEmojiContext(emojis, categories)).toContain('小猫: [探头]');
});

it('维护来源只替换目标字段并校验旧地址，真正换图才清空语义', async () => {
    const chibiSource = { version: 1 as const, projectRef: 'blobref:project', pose: 'wave', sully: true };
    await DB.putStoreRows('emojis', [{
        name: '阿猫', url: 'https://old.test/a.gif', categoryId: 'cat',
        semanticDescription: '橘猫歪头看过来', contentHash: 'hash-old',
        chibiSource, builtIn: true, backupSourceUrl: 'https://example.test/original.png',
    }]);

    await DB.replaceEmojiSource(
        '阿猫',
        { url: 'https://cdn.test/a.gif', contentHash: 'hash-new' },
        'https://old.test/a.gif'
    );
    expect((await DB.getEmojis())[0]).toMatchObject({
        url: 'https://cdn.test/a.gif', contentHash: 'hash-new', categoryId: 'cat',
        semanticDescription: '橘猫歪头看过来', chibiSource, builtIn: true,
        backupSourceUrl: 'https://example.test/original.png',
    });

    await expect(
        DB.replaceEmojiSource('阿猫', { url: 'https://race.test/a.gif' }, 'https://old.test/a.gif')
    ).rejects.toThrow('原表情已变更');
    expect((await DB.getEmojis())[0].url).toBe('https://cdn.test/a.gif');

    await DB.saveEmoji('阿猫', 'https://replaced.test/b.gif', 'cat2');
    const replaced = (await DB.getEmojis())[0];
    expect(replaced).toEqual({
        name: '阿猫', url: 'https://replaced.test/b.gif', categoryId: 'cat2',
    });
});

it('ZIP 内文件夹成为分组，导入后可分配给指定角色，模型只收到该角色可见的分类', async () => {
    const zip = new JSZip();
    zip.file('小猫/探头.gif', await gif.arrayBuffer());
    const archive = new File(
        [await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })],
        '表情包.zip'
    );
    const opened = await openStickerFiles([archive]);
    try {
        const category = newPersonalGroup(opened.items[0].group);
        await importSticker(opened.items[0], category, true, new Map());
        await DB.saveEmojiCategory(
            setStickerRoleVisibility(category, 'char-a', ['char-a', 'char-b'], true)
        );
    } finally {
        await opened.close();
    }
    const emojis = await DB.getEmojis();
    const categories = await DB.getEmojiCategories();
    const forA = ChatPrompts.filterVisibleEmojis(emojis, categories, 'char-a');
    const forB = ChatPrompts.filterVisibleEmojis(emojis, categories, 'char-b');
    expect(forA.emojis.map(e => e.name)).toEqual(['探头']);
    expect(forA.categories.map(g => g.name)).toEqual(['小猫']);
    expect(forB.emojis).toEqual([]);
    expect(ChatPrompts.buildEmojiContext(forA.emojis, forA.categories)).toContain('小猫: [探头]');
});

it('看图得到画面语义后随表情存入，提示词带上图意；改名不丢语义，清空后不再注入', async () => {
    const group = newPersonalGroup('小猫');
    await DB.saveEmoji('探头', 'https://example.test/probe.gif', group.id);
    await DB.saveEmojiCategory({ ...group, personalOnly: false, allowedCharacterIds: ['char-a'] });
    await DB.saveEmojiDescription('探头', '一只橘猫从门后探出半个脑袋，好奇地看过来', 'https://example.test/probe.gif');

    let visible = ChatPrompts.filterVisibleEmojis(await DB.getEmojis(), await DB.getEmojiCategories(), 'char-a');
    let context = ChatPrompts.buildEmojiContext(visible.emojis, visible.categories);
    expect(context).toContain('图意参考');
    expect(context).toContain('探头：一只橘猫从门后探出半个脑袋，好奇地看过来');
    expect(CHAT_BUBBLE_FORMAT_RULES).toContain('先看图片本身的语义');
    expect(CHAT_BUBBLE_FORMAT_RULES).toContain('从分配给你的表情里挑最贴切的一张');

    const hidden = ChatPrompts.filterVisibleEmojis(await DB.getEmojis(), await DB.getEmojiCategories(), 'char-b');
    expect(ChatPrompts.buildEmojiContext(hidden.emojis, hidden.categories)).not.toContain('探头');

    await DB.renameEmoji('探头', '橘猫探头', 'https://example.test/probe.gif');
    visible = ChatPrompts.filterVisibleEmojis(await DB.getEmojis(), await DB.getEmojiCategories(), 'char-a');
    expect(visible.emojis[0]).toMatchObject({ name: '橘猫探头' });
    expect((visible.emojis[0] as any).semanticDescription).toBe('一只橘猫从门后探出半个脑袋，好奇地看过来');

    await DB.saveEmojiDescription('橘猫探头', '', 'https://example.test/probe.gif');
    visible = ChatPrompts.filterVisibleEmojis(await DB.getEmojis(), await DB.getEmojiCategories(), 'char-a');
    expect(visible.emojis[0]).not.toHaveProperty('semanticDescription');
    context = ChatPrompts.buildEmojiContext(visible.emojis, visible.categories);
    expect(context).not.toContain('图意参考');
    expect(context).toContain('橘猫探头');
});

it('分享包带上画面语义，换机导入后模型仍能按图意参考选表情', async () => {
    const group = newPersonalGroup('小猫');
    await DB.saveEmoji('探头', 'https://example.test/probe.gif', group.id);
    await DB.saveEmojiCategory({ ...group, personalOnly: false, allowedCharacterIds: ['char-a'] });
    await DB.saveEmojiDescription('探头', '一只橘猫从门后探出半个脑袋', 'https://example.test/probe.gif');
    const exported = await prepareEmojiExport(await DB.getEmojis(), '小猫', [group]);
    await DB.deleteScannedEmojis(await DB.getEmojis());
    await DB.deleteEmojiCategory(group.id);
    const imported = await openStickerFiles([
        new File([exported.blob], exported.fileName),
    ]);
    try {
        expect(imported.items[0]).toMatchObject({
            name: '探头',
            group: '小猫',
            description: '一只橘猫从门后探出半个脑袋',
        });
        const fresh = newPersonalGroup('换机分组');
        await importSticker(imported.items[0], fresh, true, new Map());
        await DB.saveEmojiCategory(
            setStickerRoleVisibility(fresh, 'char-a', ['char-a', 'char-b'], true)
        );
    } finally {
        await imported.close();
    }
    const visible = ChatPrompts.filterVisibleEmojis(await DB.getEmojis(), await DB.getEmojiCategories(), 'char-a');
    expect(ChatPrompts.buildEmojiContext(visible.emojis, visible.categories)).toContain(
        '探头：一只橘猫从门后探出半个脑袋'
    );
});

it('角色分配取消后回到仅自己使用，未限定角色的分组取消一人时保留其余角色', () => {
    const privateGroup = { ...newPersonalGroup('新分组') };
    const assigned = setStickerRoleVisibility(privateGroup, 'char-a', ['char-a', 'char-b'], true);
    expect(assigned.allowedCharacterIds).toEqual(['char-a']);
    expect(setStickerRoleVisibility(assigned, 'char-a', ['char-a', 'char-b'], false)).toMatchObject({
        personalOnly: true,
        allowedCharacterIds: [],
    });

    const shared = { id: 'shared', name: '公共', personalOnly: false, allowedCharacterIds: [] };
    const narrowed = setStickerRoleVisibility(shared, 'char-a', ['char-a', 'char-b'], false);
    expect(narrowed).toMatchObject({ personalOnly: false, allowedCharacterIds: ['char-b'] });
});

it('看图起名请求画面语义，并按编号解析；缺名称时报错但保留能对应的描述', async () => {
    const rows = [
        { name: 'a', url: 'https://example.test/a.png' },
        { name: 'b', url: 'https://example.test/b.png' },
    ];
    const request = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
            JSON.stringify({
                choices: [
                    {
                        message: {
                            content: JSON.stringify({
                                items: [
                                    { id: 1, name: '探头', description: '一只橘猫从门后探出半个脑袋' },
                                    { id: 2, description: '两只小熊张开双臂抱在一起' },
                                ],
                            }),
                        },
                    },
                ],
            }),
            { headers: { 'Content-Type': 'application/json' } }
        )
    );
    vi.stubGlobal('fetch', request);
    try {
        const { names, descriptions, errors } = await suggestStickerNames(
            rows,
            { baseUrl: 'https://model.example.test/v1', model: 'demo', apiKey: 'test' },
            new AbortController().signal
        );
        expect(Object.fromEntries(names)).toEqual({ a: '探头' });
        expect(Object.fromEntries(descriptions)).toEqual({
            a: '一只橘猫从门后探出半个脑袋',
            b: '两只小熊张开双臂抱在一起',
        });
        expect([...errors.keys()]).toEqual(['b']);
        const prompt = JSON.parse(String(request.mock.calls[0][1]?.body)).messages[0].content[0].text;
        expect(prompt).toContain('description');
        expect(prompt).toContain('画面语义');
    } finally {
        vi.unstubAllGlobals();
    }
});
