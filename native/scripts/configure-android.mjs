#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const nativeRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(nativeRoot, "..");
const androidApp = resolve(nativeRoot, "android/app/build.gradle");
const gradleProps = resolve(nativeRoot, "android/gradle.properties");
const keystoreDir = resolve(nativeRoot, "android/keystore");
const keystorePath = resolve(keystoreDir, "vipyemen-release.p12");

if (!existsSync(androidApp)) {
  console.error("[native] android/app/build.gradle is missing — run expo prebuild first.");
  process.exit(1);
}

if (process.env.ANDROID_KEYSTORE_B64) {
  mkdirSync(keystoreDir, { recursive: true });
  writeFileSync(keystorePath, Buffer.from(process.env.ANDROID_KEYSTORE_B64, "base64"));
  console.log("[native] release keystore restored from ANDROID_KEYSTORE_B64");
} else if (!existsSync(keystorePath)) {
  console.error("[native] ANDROID_KEYSTORE_B64 secret is required; the repository never supplies the keystore.");
  process.exit(1);
}

if (!existsSync(keystorePath)) {
  console.error("[native] no release keystore found.");
  process.exit(1);
}

const missingSigningInputs = [
  "ANDROID_KEYSTORE_FILE",
  "ANDROID_STORE_PASSWORD",
  "ANDROID_KEY_ALIAS",
  "ANDROID_KEY_PASSWORD",
].filter((name) => !process.env[name]?.trim());
if (missingSigningInputs.length) {
  console.error(`[native] missing required release signing inputs: ${missingSigningInputs.join(", ")}`);
  process.exit(1);
}

const versionName = process.env.VIP_VERSION_NAME?.replace(/^v/, "") || "6.20.5";
const versionCode = process.env.VIP_VERSION_CODE || "6200005";

let gradle = readFileSync(androidApp, "utf8");

// Add a real release signing config after the generated debug config.
if (!gradle.includes("vipRelease")) {
  gradle = gradle.replace(
    /signingConfigs\s*\{/,
    `signingConfigs {
        vipRelease {
            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE") ?: "../keystore/vipyemen-release.p12")
            storePassword System.getenv("ANDROID_STORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            enableV1Signing true
            enableV2Signing true
            enableV3Signing true
        }`
  );
}

// Replace the generated debug signing in the release build type only.
gradle = gradle.replace(
  /(release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
  "$1signingConfig signingConfigs.vipRelease"
);
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);


writeFileSync(androidApp, gradle);

let props = existsSync(gradleProps) ? readFileSync(gradleProps, "utf8") : "";
const required = {
  "android.enableMinifyInReleaseBuilds": "true",
  "android.enableShrinkResourcesInReleaseBuilds": "true",
  // هواتف حقيقية فقط: مكتبات x86/x86_64 للمحاكيات وحدها وتضخّم الحزمة بنحو
  // 30MB، فتنقطع التنزيلات على شبكات الجوال ويرفض أندرويد تحليل الملف.
  reactNativeArchitectures: "armeabi-v7a,arm64-v8a",
};
for (const [key, value] of Object.entries(required)) {
  const line = `${key}=${value}`;
  if (new RegExp(`^${key}=.*$`, "m").test(props)) {
    props = props.replace(new RegExp(`^${key}=.*$`, "m"), line);
  } else {
    props += `${props.endsWith("\n") ? "" : "\n"}${line}\n`;
  }
}
writeFileSync(gradleProps, props);

console.log(`[native] release signing configured · ${versionName} (${versionCode}) · R8 enabled`);
