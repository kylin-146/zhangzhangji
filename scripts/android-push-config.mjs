import fs from 'node:fs';
import path from 'node:path';

/** Build flag that selects the same-APK FCM receiver on Android. */
export const ANDROID_FCM_BUILD_FLAG = 'VITE_AMSG_ANDROID_FCM';

/** Minimal .env reader matching the subset this check needs (quotes, export, comments). */
export function parseEnvFile(text) {
  const values = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') || value.startsWith("'")) {
      const quote = value[0];
      const end = value.indexOf(quote, 1);
      if (end > 0) value = value.slice(1, end);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    values[match[1]] = value;
  }
  return values;
}

/** Vite's file precedence: .env, .env.local, .env.[mode], .env.[mode].local. */
export function readModeEnv(envRoot, mode = 'capacitor') {
  const values = {};
  for (const file of ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]) {
    const full = path.join(envRoot, file);
    if (!fs.existsSync(full)) continue;
    Object.assign(values, parseEnvFile(fs.readFileSync(full, 'utf8')));
  }
  return values;
}

export function androidAppGradlePath(androidRoot) {
  return path.join(androidRoot, 'app', 'build.gradle');
}

export function readAndroidApplicationId(androidRoot) {
  const gradlePath = androidAppGradlePath(androidRoot);
  if (!fs.existsSync(gradlePath)) {
    throw new Error(`找不到 Android app/build.gradle：${gradlePath}`);
  }
  const gradle = fs.readFileSync(gradlePath, 'utf8');
  const match = gradle.match(/applicationId\s+["']([^"']+)["']/);
  if (!match) throw new Error(`无法从 ${gradlePath} 读取 applicationId`);
  return match[1];
}

export function googleServicesPath(androidRoot) {
  return path.join(androidRoot, 'app', 'google-services.json');
}

/** Verify the Firebase Android app package matches the Gradle applicationId. */
export function checkGoogleServices(jsonText, applicationId) {
  let parsed;
  try {
    parsed = JSON.parse(String(jsonText || '').replace(/^\uFEFF/, ''));
  } catch (error) {
    return { ok: false, reason: 'invalid-json', packages: [], error: error.message };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'invalid-json', packages: [] };
  }
  const clients = Array.isArray(parsed.client) ? parsed.client : [];
  const packages = [...new Set(clients
    .map((client) => client?.client_info?.android_client_info?.package_name)
    .filter((name) => typeof name === 'string' && name.trim()))];
  if (packages.length === 0) {
    return {
      ok: false,
      reason: 'no-android-client',
      packages: [],
      projectId: parsed.project_info?.project_id,
    };
  }
  if (!packages.includes(applicationId)) {
    return {
      ok: false,
      reason: 'package-mismatch',
      packages,
      projectId: parsed.project_info?.project_id,
    };
  }
  return {
    ok: true,
    packages,
    projectId: parsed.project_info?.project_id,
  };
}

export function resolveAndroidPushConfig(options = {}) {
  const root = options.root ? path.resolve(options.root) : process.cwd();
  const envRoot = options.envRoot ? path.resolve(options.envRoot) : root;
  const androidRoot = options.androidRoot
    ? path.resolve(root, options.androidRoot)
    : path.join(root, 'android');
  const mode = options.mode || 'capacitor';
  const fileEnv = readModeEnv(envRoot, mode);
  const environment = { ...fileEnv, ...(options.env || process.env) };
  const flagValue = environment[ANDROID_FCM_BUILD_FLAG];
  const requestedFcm = String(flagValue ?? '').trim() === 'true';
  const applicationId = readAndroidApplicationId(androidRoot);
  const servicesPath = googleServicesPath(androidRoot);
  const servicesExists = fs.existsSync(servicesPath);
  let google = null;
  if (servicesExists) {
    google = checkGoogleServices(fs.readFileSync(servicesPath, 'utf8'), applicationId);
  }
  const fcmReady = requestedFcm && servicesExists && google?.ok === true;
  return {
    root,
    androidRoot,
    applicationId,
    flagValue,
    requestedFcm,
    fcmReady,
    transport: fcmReady ? 'fcm' : 'unifiedpush',
    googleServicesPath: servicesPath,
    googleServicesExists: servicesExists,
    googleServices: google,
    packages: google?.packages ?? [],
    projectId: google?.projectId,
    reason: !requestedFcm ? 'flag-disabled'
      : !servicesExists ? 'google-services-missing'
        : google?.ok === false ? google.reason
          : undefined,
  };
}

export function formatAndroidPushConfig(result) {
  const lines = [];
  if (result.transport === 'fcm') {
    lines.push(`[AMSG] Android 推送路径：同 APK FCM（applicationId=${result.applicationId}，Firebase 项目=${result.projectId || '未知'}）`);
    return lines.join('\n');
  }
  if (!result.requestedFcm) {
    lines.push('[AMSG] 当前 Android 推送路径：UnifiedPush（未开启 VITE_AMSG_ANDROID_FCM=true；需另装分发器）');
    if (result.googleServicesExists && result.googleServices?.ok) {
      lines.push(`[AMSG] 已发现匹配的 google-services.json（applicationId=${result.applicationId}），但未开启变量，仍未启用 FCM。`);
    }
    return lines.join('\n');
  }
  lines.push('[AMSG] 无法启用同 APK FCM：VITE_AMSG_ANDROID_FCM=true，但 Firebase 配置不满足条件。');
  lines.push(`[AMSG] applicationId=${result.applicationId}`);
  lines.push(`[AMSG] google-services.json=${result.googleServicesPath}`);
  if (!result.googleServicesExists) {
    lines.push('[AMSG] 原因：未找到 google-services.json。');
  } else if (result.reason === 'invalid-json') {
    lines.push('[AMSG] 原因：google-services.json 不是有效的 Firebase JSON。');
  } else if (result.reason === 'no-android-client') {
    lines.push('[AMSG] 原因：文件里没有 Android client 包名。');
  } else if (result.reason === 'package-mismatch') {
    lines.push(`[AMSG] 原因：文件里的包名（${result.packages.join(', ')}）与 applicationId 不匹配。`);
  } else {
    lines.push('[AMSG] 原因：Firebase 配置未通过校验。');
  }
  lines.push('[AMSG] 当前不会宣称 FCM。请放入匹配包名的 google-services.json 后重试；或取消 VITE_AMSG_ANDROID_FCM=true，让 Android 构建改走 UnifiedPush（依赖另装分发器）。');
  return lines.join('\n');
}

/** Throws when the build requests FCM without a matching google-services.json. */
export function checkAndroidPushConfig(options = {}) {
  const result = resolveAndroidPushConfig(options);
  if (result.requestedFcm && !result.fcmReady) {
    throw new Error(formatAndroidPushConfig(result));
  }
  return result;
}
