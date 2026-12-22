// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateCardVideo, type PoolCard } from './characterCardPool';

afterEach(() => vi.unstubAllGlobals());

describe('单卡视频本地缓存', () => {
  it('成功取得远端视频时保存本机可播放数据且不向媒体地址发送模型密钥', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true, json: async () => ({ id: 'job-a', status: 'completed', video_url: 'https://media.example/card.mp4' }),
    }).mockResolvedValueOnce({
      ok: true, blob: async () => new Blob(['test-video-bytes'], { type: 'video/mp4' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const card: PoolCard = { id: 'card-a', characterId: 'role-a', name: '阿青', description: '', obtainedAt: 1 };
    const video = await generateCardVideo(card, { endpoint: 'https://model.example/v1', model: 'video', apiKey: 'secret' });
    expect(video).toMatch(/^data:video\/mp4;base64,/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('https://media.example/card.mp4');
    expect(fetchMock.mock.calls[1][1]?.headers?.Authorization).toBeUndefined();
  });
});
