import archiveCode from '../assets/bundledApps/archive-of-ours/app.js?raw';
import archiveIconBase64 from '../assets/bundledApps/archive-of-ours/icon.base64.txt?raw';
import archiveManifest from '../assets/bundledApps/archive-of-ours/manifest.json';
import { DB } from './db';
import { installCustomApp } from './customApps/installed';
import { validateManifest } from './customApps/manifest';
import { validateCustomAppCode } from './customApps/package';

export const ARCHIVE_OF_OURS_ID = 'me.archive-of-ours';
export const ARCHIVE_OF_OURS_NAME = 'Archive of Ours';
export const ARCHIVE_OF_OURS_ICON = `data:image/png;base64,${archiveIconBase64.trim()}`;

/** Install the bundled package when absent, and replace an older bundled copy with this build. */
export async function ensureArchiveOfOursInstalled(): Promise<void> {
  const checked = validateManifest(archiveManifest);
  if (!checked.ok) throw new Error(`Archive of Ours 安装清单无效：${checked.error}`);
  if (checked.manifest.id !== ARCHIVE_OF_OURS_ID || checked.manifest.name !== ARCHIVE_OF_OURS_NAME) {
    throw new Error('Archive of Ours 的应用标识或名称与入口不一致。');
  }
  const codeError = validateCustomAppCode(archiveCode);
  if (codeError) throw new Error(codeError);

  const existing = await DB.getCustomApp(ARCHIVE_OF_OURS_ID);
  if (existing) {
    if (existing.disabled) throw new Error('Archive of Ours 已停用，请在应用管理中启用后再打开。');
    const packageIcon = existing.packageIcon ?? existing.icon;
    const current = existing.code === archiveCode && existing.manifest.version === checked.manifest.version && packageIcon === ARCHIVE_OF_OURS_ICON;
    if (current) return;
  }
  await installCustomApp({ manifest: checked.manifest, code: archiveCode, icon: ARCHIVE_OF_OURS_ICON });
}
