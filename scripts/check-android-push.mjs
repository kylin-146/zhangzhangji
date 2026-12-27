#!/usr/bin/env node
import process from 'node:process';
import { checkAndroidPushConfig, formatAndroidPushConfig } from './android-push-config.mjs';

const args = process.argv.slice(2);
const options = {};
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === '--root') options.root = args[++index];
  else if (arg === '--env-root') options.envRoot = args[++index];
  else if (arg === '--android-root') options.androidRoot = args[++index];
  else if (arg === '--mode') options.mode = args[++index];
  else if (arg === '--help' || arg === '-h') {
    console.log('Usage: node scripts/check-android-push.mjs [--root <repo>] [--env-root <repo>] [--android-root <android>] [--mode capacitor]');
    process.exit(0);
  } else {
    console.error(`[AMSG] 未知参数：${arg}`);
    process.exit(2);
  }
}

try {
  const result = checkAndroidPushConfig(options);
  console.log(formatAndroidPushConfig(result));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
