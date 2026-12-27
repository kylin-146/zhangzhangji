import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveMsgClient } from './activeMsgClient';
import { DB } from './db';
import type { APIConfig, CharacterProfile } from '../types';
import {
  A10_PENDING_SYNC_KEY,
  A10_SETTINGS_KEY,
  defaultA10Settings,
  getA10SyncPending,
  readA10Settings,
  resumePendingA10ActivitySync,
  saveA10Settings,
  syncA10Settings,
  type A10Settings,
} from './a10Activity';

const CHAR_ID = 'char-a10-sync';
const char = (): CharacterProfile => ({
  id: CHAR_ID,
  name: '小满',
  systemPrompt: '说话温柔而简短。',
  activeMsg2Config: { enabled: true, tasks: [] },
} as unknown as CharacterProfile);
const API = {
  baseUrl: 'https://llm.example/v1', apiKey: 'sk-test', model: 'test-model', temperature: 0.7, maxTokens: 4096,
} as APIConfig;
const enabled = (): A10Settings => {
  const settings = defaultA10Settings(char());
  settings.roles.forum_post = { enabled: true, intervalMinutes: 240 };
  return settings;
};
const disabled = (): A10Settings => defaultA10Settings(char());

beforeEach(async () => {
  await DB.saveAsset(A10_SETTINGS_KEY, '{}');
  await DB.saveAsset(A10_PENDING_SYNC_KEY, '{}');
  await DB.saveCharacter(char());
  vi.spyOn(ActiveMsgClient, 'writeClientStateValue').mockResolvedValue(undefined);
  vi.spyOn(ActiveMsgClient, 'probeA10ActivitySupport').mockResolvedValue(true);
  vi.spyOn(ActiveMsgClient, 'getRemotePushSubscription').mockResolvedValue({ exists: true, endpoint: null, updatedAt: null });
  vi.spyOn(ActiveMsgClient, 'putLlmCredentials').mockResolvedValue(1);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('A10 设置同步的持久化重试', () => {
  it('同步成功后清除待同步底账', async () => {
    await saveA10Settings(char(), enabled());
    expect(await getA10SyncPending(CHAR_ID)).not.toBeNull();

    await syncA10Settings(char(), API);

    expect(await getA10SyncPending(CHAR_ID)).toBeNull();
    expect(ActiveMsgClient.putLlmCredentials).toHaveBeenCalledTimes(1);
    expect(ActiveMsgClient.writeClientStateValue).toHaveBeenCalledWith(
      'a10_activity', CHAR_ID, expect.stringContaining('"forum_post":{"enabled":true'),
    );
  });

  it('同步失败保留错误与待同步状态，重启后重放成功再清除', async () => {
    vi.mocked(ActiveMsgClient.writeClientStateValue).mockRejectedValueOnce(new Error('network down'));
    await saveA10Settings(char(), enabled());
    await expect(syncA10Settings(char(), API)).rejects.toThrow('network down');

    const failed = await getA10SyncPending(CHAR_ID);
    expect(failed?.error).toContain('network down');
    expect(vi.mocked(ActiveMsgClient.writeClientStateValue)).toHaveBeenCalledTimes(1);

    // 模拟重启后只依赖持久化的设置与底账：写云端这次成功。
    const replayed = await resumePendingA10ActivitySync({ characters: [char()], apiConfig: API });
    expect(replayed).toMatchObject({ attempted: 1, synced: 1, failed: 0 });
    expect(await getA10SyncPending(CHAR_ID)).toBeNull();
    expect(vi.mocked(ActiveMsgClient.writeClientStateValue)).toHaveBeenCalledTimes(2);
  });

  it('关闭活动的远端写入失败时不报同步成功，重放成功后写入全关闭配置并销账', async () => {
    vi.mocked(ActiveMsgClient.writeClientStateValue).mockRejectedValueOnce(new Error('network down'));
    await saveA10Settings(char(), disabled());
    await expect(syncA10Settings(char(), API)).rejects.toThrow('network down');

    expect(await getA10SyncPending(CHAR_ID)).not.toBeNull();
    const firstPayload = JSON.parse(vi.mocked(ActiveMsgClient.writeClientStateValue).mock.calls[0][2]);
    expect(Object.values(firstPayload.roles).every((role: any) => role.enabled === false)).toBe(true);
    expect(ActiveMsgClient.putLlmCredentials).not.toHaveBeenCalled();

    const replayed = await resumePendingA10ActivitySync({ characters: [char()], apiConfig: API });
    expect(replayed).toMatchObject({ attempted: 1, synced: 1, failed: 0 });
    expect(await getA10SyncPending(CHAR_ID)).toBeNull();
    const lastPayload = JSON.parse(vi.mocked(ActiveMsgClient.writeClientStateValue).mock.calls.at(-1)![2]);
    expect(Object.values(lastPayload.roles).every((role: any) => role.enabled === false)).toBe(true);
  });

  it('开启活动前校验模型、Worker 能力与推送订阅，未通过时不写启用配置', async () => {
    await saveA10Settings(char(), enabled());

    await expect(syncA10Settings(char(), { ...API, baseUrl: '', apiKey: '', model: '' }))
      .rejects.toThrow('请先配置角色对话模型');
    expect(ActiveMsgClient.probeA10ActivitySupport).not.toHaveBeenCalled();
    expect(vi.mocked(ActiveMsgClient.writeClientStateValue).mock.calls.every(([, , payload]) =>
      Object.values(JSON.parse(payload).roles).every((role: any) => role.enabled === false))).toBe(true);
    expect(ActiveMsgClient.putLlmCredentials).not.toHaveBeenCalled();

    vi.mocked(ActiveMsgClient.probeA10ActivitySupport).mockResolvedValueOnce(false);
    await expect(syncA10Settings(char(), API)).rejects.toThrow('尚无角色后台活动能力');
    expect(ActiveMsgClient.putLlmCredentials).not.toHaveBeenCalled();

    vi.mocked(ActiveMsgClient.getRemotePushSubscription).mockResolvedValueOnce({ exists: false, endpoint: null, updatedAt: null });
    await expect(syncA10Settings(char(), API)).rejects.toThrow('推送订阅');
    expect(ActiveMsgClient.putLlmCredentials).not.toHaveBeenCalled();
    expect(await getA10SyncPending(CHAR_ID)).not.toBeNull();
  });

  it('关闭活动时即使本机模型配置缺失也尽力把远端关掉', async () => {
    await saveA10Settings(char(), disabled());

    await syncA10Settings(char(), { ...API, baseUrl: '', apiKey: '', model: '' });

    expect(ActiveMsgClient.putLlmCredentials).not.toHaveBeenCalled();
    expect(ActiveMsgClient.writeClientStateValue).toHaveBeenCalledWith(
      'a10_activity', CHAR_ID, expect.stringContaining('"forum_post":{"enabled":false'),
    );
    expect(await getA10SyncPending(CHAR_ID)).toBeNull();
  });

  it('删除角色后本机设置条目消失并按默认值读取', async () => {
    await saveA10Settings(char(), enabled());
    const { removeA10ActivityLocalState } = await import('./a10Activity');
    await removeA10ActivityLocalState(CHAR_ID);

    const raw = JSON.parse((await DB.getAsset(A10_SETTINGS_KEY)) || '{}');
    expect(raw).not.toHaveProperty(CHAR_ID);
    expect((await readA10Settings(char())).roles.forum_post.enabled).toBe(false);
    expect(await getA10SyncPending(CHAR_ID)).toBeNull();
  });
});
