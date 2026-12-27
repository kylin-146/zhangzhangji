import { afterEach, describe, expect, it } from 'vitest';
import { ARCHIVE_OF_OURS_ICON, ARCHIVE_OF_OURS_ID, ensureArchiveOfOursInstalled } from './bundledArchiveOfOurs';
import { DB } from './db';
import { setCustomAppDisabled, setCustomAppGrants, uninstallCustomApp } from './customApps/installed';

const cleanup = async () => {
  if (await DB.getCustomApp(ARCHIVE_OF_OURS_ID)) await uninstallCustomApp(ARCHIVE_OF_OURS_ID);
};
afterEach(cleanup);

describe('内置 Archive of Ours 入口', () => {
  it('首次打开安装用户给出的完整包与原图标；再次打开保留授权和数据', async () => {
    await cleanup();
    await ensureArchiveOfOursInstalled();
    const first = await DB.getCustomApp(ARCHIVE_OF_OURS_ID);
    expect(first?.manifest).toMatchObject({ id: ARCHIVE_OF_OURS_ID, name: 'Archive of Ours', version: '1.4.7', api: 2 });
    expect(first?.code).toContain('sully.model.generate');
    expect(first?.code).toContain('sully.worldbook.list');
    expect(first?.code).toContain('角色挂载的世界书设定');
    expect(first?.code).toContain('不淡出、不留白、不省略、不打码');
    expect(first?.code).not.toContain('最露骨的瞬间可以用淡出或留白处理');
    expect(first?.icon).toBe(ARCHIVE_OF_OURS_ICON);
    expect(first?.icon).toMatch(/^data:image\/png;base64,/);
    await setCustomAppGrants(ARCHIVE_OF_OURS_ID, { characters: ['test-character'] });
    await DB.putCustomAppData({ appId: ARCHIVE_OF_OURS_ID, key: 'test-entry', value: '"keep"', size: 16, updatedAt: Date.now() });
    await ensureArchiveOfOursInstalled();
    expect((await DB.getCustomApp(ARCHIVE_OF_OURS_ID))?.grants).toEqual({ characters: ['test-character'] });
    expect((await DB.getCustomAppData(ARCHIVE_OF_OURS_ID, 'test-entry'))?.value).toBe('"keep"');
  });

  it('已安装旧版内置包时，打开入口会升级为当前内置版本并保留作品数据', async () => {
    await cleanup();
    await ensureArchiveOfOursInstalled();
    const installed = await DB.getCustomApp(ARCHIVE_OF_OURS_ID);
    if (!installed) throw new Error('installed row missing');
    await DB.putCustomAppData({ appId: ARCHIVE_OF_OURS_ID, key: 'work-data', value: '"kept"', size: 21, updatedAt: Date.now() });
    await DB.saveCustomApp({ ...installed, code: 'old code', manifest: { ...installed.manifest, version: '1.4.5' } });
    await ensureArchiveOfOursInstalled();
    const upgraded = await DB.getCustomApp(ARCHIVE_OF_OURS_ID);
    expect(upgraded?.manifest.version).toBe('1.4.7');
    expect(upgraded?.manifest.api).toBe(2);
    expect(upgraded?.code).toContain('sully.worldbook.list');
    expect(upgraded?.code).toContain('不淡出、不留白、不省略、不打码');
    expect((await DB.getCustomAppData(ARCHIVE_OF_OURS_ID, 'work-data'))?.value).toBe('"kept"');
  });

  it('尊重用户在应用管理中的停用状态', async () => {
    await cleanup();
    await ensureArchiveOfOursInstalled();
    await setCustomAppDisabled(ARCHIVE_OF_OURS_ID, true);
    await expect(ensureArchiveOfOursInstalled()).rejects.toThrow('已停用');
  });
});
