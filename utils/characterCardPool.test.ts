import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  drawCards, emptyCardPoolModelSettings, emptyPool, generateCardVideo, parseCardPoolModelSettings, parsePool, setCardMedia,
  testCardPoolModelConnection,
} from './characterCardPool';

beforeEach(() => vi.restoreAllMocks());
describe('角色卡池', () => {
  it('旧档缺少卡池记录时可直接关闭卡面 AI 单抽和十连', () => {
    const original = parsePool(null);
    expect(original.imageEnabled).toBe(false);
    const one = drawCards(original, [{ id: 'role-a', name: '青', description: '冒险者' }], 1, () => 0);
    const ten = drawCards(one.state, [{ id: 'role-a', name: '青', description: '冒险者' }], 10, () => 0);
    expect(ten.drawn).toHaveLength(10);
    expect(ten.state.cards).toHaveLength(11);
    expect(new Set(ten.state.cards.map(item => item.id)).size).toBe(11);
    expect(ten.state.cards.every(item => !item.image && !item.video)).toBe(true);
  });
  it('脏数据按旧档容错，新视频仅属于选中的一张卡', () => {
    expect(parsePool('{bad')).toEqual(emptyPool());
    const { state, drawn } = drawCards(emptyPool(), [{ id: 'role-a', name: '青', description: '' }, { id: 'role-b', name: '蓝', description: '' }], 10);
    const updated = setCardMedia(state, drawn[3].id, { video: 'https://video.test/card.mp4' });
    expect(updated.cards[3].video).toBe('https://video.test/card.mp4');
    expect(updated.cards.filter(item => !!item.video)).toHaveLength(1);
    expect(parsePool(JSON.stringify(updated)).cards).toHaveLength(10);
  });
  it('模型设置可持久化解析，空档回退为空设置', () => {
    expect(parseCardPoolModelSettings(null)).toEqual(emptyCardPoolModelSettings());
    expect(parseCardPoolModelSettings('{bad')).toEqual(emptyCardPoolModelSettings());
    const parsed = parseCardPoolModelSettings(JSON.stringify({ image: { endpoint: ' https://model.test/v1 ', apiKey: ' k ', model: ' img ' }, video: { endpoint: 'https://video.test/v1', apiKey: 'v-key', model: 'vid' } }));
    expect(parsed.image).toEqual({ endpoint: 'https://model.test/v1', apiKey: 'k', model: 'img' });
    expect(parsed.video.model).toBe('vid');
  });
  it('连接测试只读取 /models，不触发图片或视频生成', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ id: 'img-model' }, { id: 'other' }] }) });
    vi.stubGlobal('fetch', fetchMock);
    const result = await testCardPoolModelConnection({ endpoint: 'https://model.test/v1', apiKey: 'secret', model: 'img-model' });
    expect(result.modelIds).toEqual(['img-model', 'other']);
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://model.test/v1/models');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer secret');
    vi.unstubAllGlobals();
  });
  it('视频任务完成时返回地址，失败时不改变卡池数据', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-1', status: 'queued' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-1', status: 'completed', video_url: 'https://video.test/one.mp4' }) }));
    const { state, drawn } = drawCards(emptyPool(), [{ id: 'a', name: '青', description: '' }], 1);
    expect(await generateCardVideo(drawn[0], { endpoint: 'https://model.test/v1', apiKey: 'secret', model: 'video' }, undefined, async () => {})).toBe('https://video.test/one.mp4');
    expect(state.cards[0].video).toBeUndefined();
    vi.unstubAllGlobals();
  });
});
