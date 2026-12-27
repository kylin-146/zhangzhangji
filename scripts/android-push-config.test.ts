import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkAndroidPushConfig, checkGoogleServices, formatAndroidPushConfig, parseEnvFile,
  readAndroidApplicationId, resolveAndroidPushConfig,
} from './android-push-config.mjs';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    if (!path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep + 'sully-android-push-')) {
      throw new Error(`Unexpected test directory: ${root}`);
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const google = (packages: string[], projectId = 'demo-project') => ({
  project_info: { project_id: projectId },
  client: packages.map((packageName) => ({
    client_info: { android_client_info: { package_name: packageName } },
  })),
});

function fixture(options: {
  appId?: string;
  googleServices?: string | Record<string, unknown>;
  env?: Record<string, Record<string, string>>;
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sully-android-push-'));
  roots.push(root);
  const android = path.join(root, 'android');
  fs.mkdirSync(path.join(android, 'app'), { recursive: true });
  fs.writeFileSync(
    path.join(android, 'app', 'build.gradle'),
    `android {\n    defaultConfig {\n        applicationId "${options.appId ?? 'com.xiaoshouji.dev'}"\n    }\n}\n`,
  );
  if (options.googleServices !== undefined) {
    fs.writeFileSync(
      path.join(android, 'app', 'google-services.json'),
      typeof options.googleServices === 'string' ? options.googleServices : JSON.stringify(options.googleServices),
    );
  }
  for (const [file, values] of Object.entries(options.env ?? {})) {
    fs.writeFileSync(path.join(root, file), Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n'));
  }
  return { root, android };
}

describe('Android push build flag', () => {
  it('reads quoted, exported and commented env values', () => {
    expect(parseEnvFile([
      '# comment',
      'export VITE_AMSG_ANDROID_FCM="true"',
      "OTHER='value with spaces' # trailing",
      'PLAIN = false',
      'not-an-assignment',
    ].join('\n'))).toEqual({
      VITE_AMSG_ANDROID_FCM: 'true',
      OTHER: 'value with spaces',
      PLAIN: 'false',
    });
  });

  it('uses the applicationId from the Android Gradle config', () => {
    const f = fixture({ appId: 'com.example.custom' });
    expect(readAndroidApplicationId(f.android)).toBe('com.example.custom');
  });
});

describe('google-services validation', () => {
  it('accepts a file containing the requested Android package', () => {
    expect(checkGoogleServices(JSON.stringify(google(['com.xiaoshouji.dev'], 'proj-a')), 'com.xiaoshouji.dev'))
      .toMatchObject({ ok: true, packages: ['com.xiaoshouji.dev'], projectId: 'proj-a' });
  });

  it('rejects mismatched, missing-client and malformed files', () => {
    expect(checkGoogleServices(JSON.stringify(google(['com.aetheros.simulator'])), 'com.xiaoshouji.dev'))
      .toMatchObject({ ok: false, reason: 'package-mismatch', packages: ['com.aetheros.simulator'] });
    expect(checkGoogleServices(JSON.stringify({ project_info: { project_id: 'p' } }), 'com.xiaoshouji.dev'))
      .toMatchObject({ ok: false, reason: 'no-android-client' });
    expect(checkGoogleServices('not-json', 'com.xiaoshouji.dev'))
      .toMatchObject({ ok: false, reason: 'invalid-json' });
  });
});

describe('Android push transport decision', () => {
  it('defaults to UnifiedPush and prints that path when the flag is absent', () => {
    const f = fixture();
    const result = checkAndroidPushConfig({ root: f.root, env: {} });
    expect(result.transport).toBe('unifiedpush');
    expect(result.requestedFcm).toBe(false);
    expect(result.fcmReady).toBe(false);
    expect(formatAndroidPushConfig(result)).toContain('当前 Android 推送路径：UnifiedPush');
  });

  it('keeps UnifiedPush when a matching file exists but the flag is off', () => {
    const f = fixture({ googleServices: google(['com.xiaoshouji.dev']) });
    const result = resolveAndroidPushConfig({ root: f.root, env: {} });
    expect(result.transport).toBe('unifiedpush');
    expect(result.googleServicesExists).toBe(true);
    expect(formatAndroidPushConfig(result)).toContain('未开启变量，仍未启用 FCM');
  });

  it('enables FCM only when the .env.capacitor flag and matching file both exist', () => {
    const f = fixture({
      googleServices: google(['com.xiaoshouji.dev'], 'xiaoshouji-firebase'),
      env: { '.env.capacitor': { VITE_AMSG_ANDROID_FCM: 'true' } },
    });
    const result = checkAndroidPushConfig({ root: f.root, env: {} });
    expect(result).toMatchObject({
      applicationId: 'com.xiaoshouji.dev',
      requestedFcm: true,
      fcmReady: true,
      transport: 'fcm',
      projectId: 'xiaoshouji-firebase',
    });
    expect(formatAndroidPushConfig(result)).toContain('Android 推送路径：同 APK FCM');
  });

  it('lets a process-level flag override the mode file', () => {
    const f = fixture({
      googleServices: google(['com.xiaoshouji.dev']),
      env: { '.env.capacitor': { VITE_AMSG_ANDROID_FCM: 'false' } },
    });
    expect(resolveAndroidPushConfig({
      root: f.root,
      env: { VITE_AMSG_ANDROID_FCM: 'true' },
    }).transport).toBe('fcm');
  });

  it('fails before a build that requests FCM without google-services.json', () => {
    const f = fixture({ env: { '.env.capacitor': { VITE_AMSG_ANDROID_FCM: 'true' } } });
    expect(() => checkAndroidPushConfig({ root: f.root, env: {} })).toThrow(/未找到 google-services\.json/);
    try {
      checkAndroidPushConfig({ root: f.root, env: {} });
    } catch (error) {
      expect((error as Error).message).toContain('当前不会宣称 FCM');
      expect((error as Error).message).toContain('UnifiedPush');
    }
  });

  it('fails before a build when the package does not match', () => {
    const f = fixture({
      googleServices: google(['com.aetheros.simulator']),
      env: { '.env.capacitor': { VITE_AMSG_ANDROID_FCM: 'true' } },
    });
    expect(() => checkAndroidPushConfig({ root: f.root, env: {} }))
      .toThrow(/com\.aetheros\.simulator.*与 applicationId 不匹配/);
  });

  it('fails before a build when the JSON is malformed', () => {
    const f = fixture({
      googleServices: '{broken',
      env: { '.env.capacitor': { VITE_AMSG_ANDROID_FCM: 'true' } },
    });
    expect(() => checkAndroidPushConfig({ root: f.root, env: {} }))
      .toThrow(/不是有效的 Firebase JSON/);
  });
});

describe('Android FCM receiver wiring', () => {
  it('registers one durable UnifiedPush receiver, its plugin and connector dependency', () => {
    const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    const activity = fs.readFileSync('android/app/src/main/java/com/aetheros/simulator/MainActivity.java', 'utf8');
    const gradle = fs.readFileSync('android/app/build.gradle', 'utf8');
    expect(manifest).toContain('android:name=".AmsgUnifiedPushReceiver"');
    expect(manifest).toContain('android:name=".AmsgUnifiedPushService"');
    expect(manifest).toContain('android:name="org.unifiedpush.android.connector.internal.MessagingReceiverImpl"');
    expect(manifest).toContain('tools:node="remove"');
    expect(activity).toMatch(/registerPlugin\(AmsgUnifiedPushPlugin\.class\);[\s\S]*super\.onCreate/);
    expect(gradle).toContain('org.unifiedpush.android:connector:3.3.2');
  });

  it('uses the Capacitor plugin MessagingService and only applies google-services when the file exists', () => {
    const pluginManifest = fs.readFileSync(
      'node_modules/@capacitor/push-notifications/android/src/main/AndroidManifest.xml',
      'utf8',
    );
    expect(pluginManifest).toContain('com.capacitorjs.plugins.pushnotifications.MessagingService');
    expect(pluginManifest).toContain('com.google.firebase.MESSAGING_EVENT');
    expect(pluginManifest).toMatch(/android:exported="false"/);

    const capBuild = fs.readFileSync('android/app/capacitor.build.gradle', 'utf8');
    expect(capBuild).toContain("project(':capacitor-push-notifications')");

    const appGradle = fs.readFileSync('android/app/build.gradle', 'utf8');
    const ifIndex = appGradle.indexOf('if (servicesJSON.text)');
    const applyIndex = appGradle.indexOf("apply plugin: 'com.google.gms.google-services'");
    expect(ifIndex).toBeGreaterThan(-1);
    expect(applyIndex).toBeGreaterThan(ifIndex);
    expect(appGradle.slice(0, ifIndex)).not.toContain("apply plugin: 'com.google.gms.google-services'");
  });
});
