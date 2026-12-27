import { beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { GroupProfile, Message } from '../types';
import { DB, openSpaceDB } from './db';
import { commitSpaceRows } from './userSpaceData';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import {
    buySecondhandForCharacter,
    executeCharacterSecondhandAction,
    getSecondhandListing,
    publishSecondhand,
} from './xiaoshoujiMarketplace';
import { shareSecondhandCard } from './xiaoshoujiSecondhandShare';

const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
const player = { kind: 'player' } as const;
const seller = { kind: 'character', characterId: 'seller-a05' } as const;
const buyer = { kind: 'character', characterId: 'buyer-a05' } as const;
const group = { id: 'group-a05', name: 'A05 测试群', members: ['buyer-a05'], createdAt: 1 } as GroupProfile;

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, {
        characters: [
            { id: 'seller-a05', name: '卖家小夏', avatar: '', description: '', memories: [] },
            { id: 'buyer-a05', name: '买家小冬', avatar: '', description: '', memories: [] },
        ],
        groups: [group], messages: [], assets: [], xiaoshouji_economy: [],
    }, true);
});

it('A05 商品卡可分享到私聊和群聊，带具体商品、价格和编号', async () => {
    const listing = await publishSecondhand({ title: '旧相机', description: '九成新', amountYuan: '30', seller: player, payoutChannel: 'alipay', category: 'camera' });
    const privateId = await shareSecondhandCard({ listingId: listing.id, target: { kind: 'character', characterId: buyer.characterId }, sellerName: '我' });
    const groupId = await shareSecondhandCard({ listingId: listing.id, target: { kind: 'group', groupId: group.id }, sellerName: '我' });
    const [privateMessage] = (await DB.getMessagesByCharId(buyer.characterId)).filter(message => message.id === privateId);
    expect(privateMessage.type).toBe('text');
    expect(privateMessage.content).toContain('旧相机');
    expect(privateMessage.content).toContain('¥30.00');
    expect(privateMessage.metadata.source).toBe('xiaoshouji-secondhand');
    expect(privateMessage.metadata.listingId).toBe(listing.id);
    expect(privateMessage.metadata.secondhandCard).toMatchObject({ title: '旧相机', priceCents: 3000, sellerName: '我', category: 'camera' });
    const groupMessage = (await DB.getGroupMessages(group.id)).find(message => message.id === groupId) as Message;
    expect(groupMessage.role).toBe('user');
    expect(groupMessage.charId).toBe('user');
    expect(groupMessage.metadata.secondhandCard.listingId).toBe(listing.id);
});

it('A05 角色可按自己的余额自主下单，卖家打包发货，买家确认收货只结算一次', async () => {
    const listing = await publishSecondhand({ title: '手账', description: '', amountYuan: '30', seller, payoutChannel: 'alipay' });
    await expect(executeCharacterSecondhandAction({ listingId: listing.id, characterId: buyer.characterId, action: 'buy' }))
        .rejects.toMatchObject({ code: 'insufficient_funds' });
    expect(await economy.getOrder(listing.id)).toBeUndefined();

    await economy.execute({ type: 'open-balance', account: { owner: buyer, channel: 'wechat' },
        amountCents: 5000, commandId: 'a05-open', at: 1 });
    const bought = await executeCharacterSecondhandAction({ listingId: listing.id, characterId: buyer.characterId, action: 'buy' });
    expect(bought.order?.status).toBe('held');
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(2000);
    expect(await economy.getBalance({ owner: seller, channel: 'alipay' })).toBe(0);

    await expect(executeCharacterSecondhandAction({ listingId: listing.id, characterId: buyer.characterId, action: 'pack' }))
        .rejects.toThrow('只有卖家');
    const packed = await executeCharacterSecondhandAction({ listingId: listing.id, characterId: seller.characterId, action: 'pack' });
    expect(packed.listing?.packedAt).toBeGreaterThan(0);
    // A retried chat command must not fail or rewrite the packing timestamp.
    const packedAgain = await executeCharacterSecondhandAction({ listingId: listing.id, characterId: seller.characterId, action: 'pack' });
    expect(packedAgain.listing?.packedAt).toBe(packed.listing?.packedAt);

    await executeCharacterSecondhandAction({ listingId: listing.id, characterId: seller.characterId, action: 'ship', tracking: 'SF-A05' });
    expect((await getSecondhandListing(listing.id))?.shipment?.tracking).toBe('SF-A05');
    await expect(executeCharacterSecondhandAction({ listingId: listing.id, characterId: seller.characterId, action: 'receive' }))
        .rejects.toThrow('只有买方');
    expect((await executeCharacterSecondhandAction({ listingId: listing.id, characterId: buyer.characterId, action: 'receive' })).order?.status)
        .toBe('settled');
    expect((await executeCharacterSecondhandAction({ listingId: listing.id, characterId: buyer.characterId, action: 'receive' })).order?.status)
        .toBe('settled');
    expect((await buySecondhandForCharacter(listing.id, buyer.characterId)).status).toBe('settled');

    expect(await economy.getBalance({ owner: seller, channel: 'alipay' })).toBe(3000);
    const sellerLedger = await economy.listLedger({ owner: seller, channel: 'alipay' });
    expect(sellerLedger).toHaveLength(1);
    expect(sellerLedger[0]).toMatchObject({ deltaCents: 3000, eventType: 'order-settled' });
    const events = await economy.listEvents();
    expect(events.filter(event => event.type === 'order-funded')).toHaveLength(1);
    expect(events.filter(event => event.type === 'order-settled')).toHaveLength(1);
    expect(await economy.getBalance({ owner: buyer, channel: 'wechat' })).toBe(2000);
});

it('二手商店前端提供私聊/群聊分享与打包入口', () => {
    const source = readFileSync(path.resolve(__dirname, '../apps/SecondhandApp.tsx'), 'utf8');
    expect(source).toContain('shareSecondhandCard');
    expect(source).toContain("target: kind === 'group' ? { kind: 'group', groupId: id } : { kind: 'character', characterId: id }");
    expect(source).toContain('packSecondhand(listing.id, owner(actorId))');
    expect(source).toContain('群聊');
});
