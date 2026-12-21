import { beforeEach, expect, it } from 'vitest';
import { openSpaceDB } from './db';
import { commitSpaceRows } from './userSpaceData';
import { createEconomy, createIndexedDbEconomyStore } from './xiaoshoujiEconomy';
import { addCustomProperty, buyProperty, listProperties, removeCustomProperty } from './xiaoshoujiProperties';

const player = { kind: 'player' } as const;

beforeEach(async () => {
    const db = await openSpaceDB('default');
    await commitSpaceRows(db, { assets: [], xiaoshouji_economy: [] }, true);
});

it('可添加自定义城市、地点和楼盘名称，并随房源目录保存', async () => {
    const property = await addCustomProperty({
        city: ' 杭州 ', area: ' 西湖区湖边路 ', name: ' 云栖公寓 ', amountYuan: '5200', description: ' 湖边两居室 ',
    });
    expect(property).toMatchObject({ city: '杭州', area: '西湖区湖边路', name: '云栖公寓', priceCents: 520000, custom: true });
    const row = (await listProperties()).find(item => item.property.id === property.id);
    expect(row?.property).toMatchObject({ city: '杭州', area: '西湖区湖边路', name: '云栖公寓' });
    expect(row?.ownership).toBeUndefined();
});

it('自定义房源可以购买，成交后不能删除产权房源', async () => {
    const property = await addCustomProperty({ city: '杭州', area: '湖边路', name: '云栖公寓', amountYuan: '100', description: '' });
    const economy = createEconomy(createIndexedDbEconomyStore(() => openSpaceDB('default')));
    await economy.execute({ type: 'open-balance', account: { owner: player, channel: 'wechat' }, amountCents: 20000, commandId: 'property-opening', at: 1 });
    const ownership = await buyProperty(property.id, player, 'wechat');
    expect(ownership.owner).toEqual(player);
    expect((await listProperties()).find(item => item.property.id === property.id)?.ownership?.owner).toEqual(player);
    await expect(removeCustomProperty(property.id)).rejects.toThrow('已有产权');
});

it('未成交的自定义房源可以删除，非法信息不会写入', async () => {
    await expect(addCustomProperty({ city: '', area: '湖边路', name: '云栖公寓', amountYuan: '100', description: '' })).rejects.toThrow('请填写');
    await expect(addCustomProperty({ city: '杭州', area: '湖边路', name: '云栖公寓', amountYuan: '0', description: '' })).rejects.toThrow('请填写');
    const property = await addCustomProperty({ city: '杭州', area: '湖边路', name: '云栖公寓', amountYuan: '100', description: '' });
    await removeCustomProperty(property.id);
    expect((await listProperties()).some(item => item.property.id === property.id)).toBe(false);
});
