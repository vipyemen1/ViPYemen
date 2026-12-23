#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(appRoot, "..", "..");
const appGradle = resolve(appRoot, "android/app/build.gradle");
const gradleProps = resolve(appRoot, "android/gradle.properties");
const keystoreDir = resolve(appRoot, "android/keystore");
const keystorePath = resolve(keystoreDir, "release.p12");
const sourceKeystore = resolve(repoRoot, "android/keystore/vipyemen-release.p12");

if (!existsSync(appGradle)) {
  console.error("[admin] android/app/build.gradle is missing — run expo prebuild first.");
  process.exit(1);
}

if (process.env.VIP_KEYSTORE_B64) {
  mkdirSync(keystoreDir, { recursive: true });
  writeFileSync(keystorePath, Buffer.from(process.env.VIP_KEYSTORE_B64, "base64"));
  console.log("[admin] release keystore restored from VIP_KEYSTORE_B64");
} else if (!existsSync(keystorePath) && existsSync(sourceKeystore)) {
  mkdirSync(keystoreDir, { recursive: true });
  copyFileSync(sourceKeystore, keystorePath);
  console.log("[admin] release keystore copied from the repository");
}

if (!existsSync(keystorePath)) {
  console.error("[admin] no release keystore found.");
  process.exit(1);
}

const missingSigningInputs = [
  "VIP_KEYSTORE_FILE",
  "VIP_KEYSTORE_PASSWORD",
  "VIP_KEY_ALIAS",
  "VIP_KEY_PASSWORD",
].filter((name) => !process.env[name]?.trim());
if (missingSigningInputs.length) {
  console.error(`[admin] missing required release signing inputs: ${missingSigningInputs.join(", ")}`);
  process.exit(1);
}

const versionName = process.env.VIP_VERSION_NAME?.replace(/^v/, "") || "6.31.4";
const versionCode = process.env.VIP_VERSION_CODE || "6310400";

let gradle = readFileSync(appGradle, "utf8");

// Add a real release signing config after the generated debug config.
if (!gradle.includes("vipRelease")) {
  gradle = gradle.replace(
    /signingConfigs\s*\{/,
    `signingConfigs {
        vipRelease {
            storeFile file(System.getenv("VIP_KEYSTORE_FILE") ?: "../keystore/release.p12")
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

writeFileSync(appGradle, gradle);

let props = existsSync(gradleProps) ? readFileSync(gradleProps, "utf8") : "";
const required = {
  // Phones only: x86/x86_64 emulator libraries are not needed and bloat the APK.
  reactNativeArchitectures: "armeabi-v7a,arm64-v8a",
  // Java/Kotlin only: do not force legacy packaging of native libraries.
  "expo.useLegacyPackaging": "false",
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

console.log(`[admin] release signing configured · ${versionName} (${versionCode}) · arm64-v8a,armeabi-v7a`);
