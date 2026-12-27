export const ANDROID_FCM_BUILD_FLAG: string;

export interface GoogleServicesCheck {
  ok: boolean;
  reason?: 'invalid-json' | 'no-android-client' | 'package-mismatch';
  packages: string[];
  projectId?: string;
  error?: string;
}

export interface AndroidPushConfigResult {
  root: string;
  androidRoot: string;
  applicationId: string;
  flagValue?: string;
  requestedFcm: boolean;
  fcmReady: boolean;
  transport: 'fcm' | 'unifiedpush';
  googleServicesPath: string;
  googleServicesExists: boolean;
  googleServices: GoogleServicesCheck | null;
  packages: string[];
  projectId?: string;
  reason?: string;
}

export interface AndroidPushConfigOptions {
  root?: string;
  envRoot?: string;
  androidRoot?: string;
  env?: Record<string, string | undefined>;
  mode?: string;
}

export function parseEnvFile(text: string): Record<string, string>;
export function readModeEnv(envRoot: string, mode?: string): Record<string, string>;
export function androidAppGradlePath(androidRoot: string): string;
export function readAndroidApplicationId(androidRoot: string): string;
export function googleServicesPath(androidRoot: string): string;
export function checkGoogleServices(jsonText: string, applicationId: string): GoogleServicesCheck;
export function resolveAndroidPushConfig(options?: AndroidPushConfigOptions): AndroidPushConfigResult;
export function formatAndroidPushConfig(result: AndroidPushConfigResult): string;
export function checkAndroidPushConfig(options?: AndroidPushConfigOptions): AndroidPushConfigResult;
