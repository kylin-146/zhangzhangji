import { beforeEach, expect, it } from 'vitest';
import { openSpaceDB } from './db';
import { commitSpaceRows } from './userSpaceData';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import { extractSecondhandCommands } from './secondhandCommands';
import { ChatParser } from './chatParser';
import { getSecondhandListing, publishSecondhand } from './xiaoshoujiMarketplace';

const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
const seller = { kind: 'character', characterId: 'seller-cmd' } as const;
const buyer = { kind: 'character', characterId: 'buyer-cmd' } as const;

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, {
        characters: [
            { id: 'seller-cmd', name: '卖家', avatar: '', description: '', memories: [] },
            { id: 'buyer-cmd', name: '买家', avatar: '', description: '', memories: [] },
        ],
        messages: [], assets: [], xiaoshouji_economy: [],
    }, true);
});

it('二手指令解析会剥掉标记并保留正文，坏编号不产生动作', () => {
    const parsed = extractSecondhandCommands('好耶 [[SECONDHAND_BUY: abc12345]] 我买了\n[[SECONDHAND_SHIP: bad id | 顺丰]]');
    expect(parsed.text).toBe('好耶  我买了');
    expect(parsed.commands).toEqual([{ action: 'buy', listingId: 'abc12345' }]);
    const ship = extractSecondhandCommands('发啦 [[SECONDHAND_SHIP: abc12345｜顺丰 123]]');
    expect(ship.commands).toEqual([{ action: 'ship', listingId: 'abc12345', tracking: '顺丰 123' }]);
});

it('私聊角色输出买/打包指令会执行真实订单，正文不泄露标记', async () => {
    const listing = await publishSecondhand({ title: '旧唱片', description: '', amountYuan: '20', seller, payoutChannel: 'alipay' });
    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' },
        amountCents: 3000, commandId: 'cmd-open', at: 1 });
    const boughtText = await ChatParser.parseAndExecuteActions(
        `这张旧唱片我要了 [[SECONDHAND_BUY: ${listing.id}]]`, buyer.characterId, '买家', () => {},
    );
    expect(boughtText).not.toContain('SECONDHAND_BUY');
    expect((await economy.getOrder(listing.id))?.status).toBe('held');
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(1000);

    const packedText = await ChatParser.parseAndExecuteActions(
        `包好了 [[SECONDHAND_PACK: ${listing.id}]]`, seller.characterId, '卖家', () => {},
    );
    expect(packedText).not.toContain('SECONDHAND_PACK');
    expect((await getSecondhandListing(listing.id))?.packedAt).toBeGreaterThan(0);
});

it('余额不足时聊天下单不生成订单，正文照常返回', async () => {
    const listing = await publishSecondhand({ title: '台灯', description: '', amountYuan: '20', seller, payoutChannel: 'alipay' });
    const toasts: Array<{ message: string; type: string }> = [];
    const text = await ChatParser.parseAndExecuteActions(
        `我买了 [[SECONDHAND_BUY: ${listing.id}]]`, buyer.characterId, '买家', (message, type) => toasts.push({ message, type }),
    );
    expect(text).toContain('我买了');
    expect(text).not.toContain('SECONDHAND');
    expect(await economy.getOrder(listing.id)).toBeUndefined();
    expect(toasts.some(toast => toast.message.includes('未完成'))).toBe(true);
});
