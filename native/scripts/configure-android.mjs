#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const nativeRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const androidApp = resolve(nativeRoot, "android/app/build.gradle");
const gradleProps = resolve(nativeRoot, "android/gradle.properties");
const keystoreDir = resolve(nativeRoot, "android/keystore");
const keystorePath = resolve(keystoreDir, "vipyemen-release.p12");

if (!existsSync(androidApp)) {
  console.error("[native] android/app/build.gradle is missing — run expo prebuild first.");
  process.exit(1);
}

const signingEnv = [
  "VIP_KEYSTORE_B64",
  "VIP_KEYSTORE_PASSWORD",
  "VIP_KEY_ALIAS",
  "VIP_KEY_PASSWORD",
];
const missingSigningEnv = signingEnv.filter((name) => !process.env[name]);
if (missingSigningEnv.length) {
  console.error(`[native] missing required signing environment variables: ${missingSigningEnv.join(", ")}`);
  process.exit(1);
}

mkdirSync(keystoreDir, { recursive: true });
writeFileSync(keystorePath, Buffer.from(process.env.VIP_KEYSTORE_B64, "base64"), { mode: 0o600 });
if (!existsSync(keystorePath) || readFileSync(keystorePath).length === 0) {
  console.error("[native] release keystore from VIP_KEYSTORE_B64 is empty or invalid.");
  process.exit(1);
}
console.log("[native] release keystore restored from VIP_KEYSTORE_B64");

const versionName = process.env.VIP_VERSION_NAME?.replace(/^v/, "") || "6.20.5";
const versionCode = process.env.VIP_VERSION_CODE || "6200005";

let gradle = readFileSync(androidApp, "utf8");

// Add a real release signing config after the generated debug config.
if (!gradle.includes("vipRelease")) {
  gradle = gradle.replace(
    /signingConfigs\s*\{/,
    `signingConfigs {
        vipRelease {
            storeFile file(System.getenv("VIP_KEYSTORE_FILE") ?: "../keystore/vipyemen-release.p12")
            storePassword System.getenv("VIP_KEYSTORE_PASSWORD")
            keyAlias System.getenv("VIP_KEY_ALIAS")
            keyPassword System.getenv("VIP_KEY_PASSWORD")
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
