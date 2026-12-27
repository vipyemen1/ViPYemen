#!/usr/bin/env node
/**
 * Single source of truth for version numbers.
 *
 *   node scripts/sync-version.mjs           # write VERSION into every manifest
 *   node scripts/sync-version.mjs --check   # fail if any manifest is out of sync
 *
 * VERSION holds the full version (for example 6.36.0-rc.13). The Android
 * versionCode and iOS buildNumber are derived from the core MAJOR.MINOR.PATCH
 * with the same formula used by release.yml and android/app/build.gradle:
 *     MAJOR * 1_000_000 + MINOR * 10_000 + PATCH
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");

const version = readFileSync(resolve(root, "VERSION"), "utf8").trim().replace(/^v/, "");
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`✘ VERSION is not a valid version: '${version}'`);
  process.exit(1);
}
const core = version.split("-")[0];
const [major, minor, patch] = core.split(".").map(Number);
const code = major * 1_000_000 + minor * 10_000 + patch;

const jsonTargets = [
  ["package.json", (j) => { j.version = version; }],
  ["native/app.json", (j) => {
    j.expo.version = version;
    j.expo.android = { ...(j.expo.android || {}), versionCode: code };
    j.expo.ios = { ...(j.expo.ios || {}), buildNumber: String(code) };
  }],
  ["apps/admin-app/app.json", (j) => {
    j.expo.version = version;
    j.expo.android = { ...(j.expo.android || {}), versionCode: code };
    j.expo.ios = { ...(j.expo.ios || {}), buildNumber: String(code) };
  }],
  ["apps/admin-app/package.json", (j) => { j.version = version; }],
  ["apps/windows-app/package.json", (j) => { j.version = version; }],
];

let failed = false;
for (const [rel, apply] of jsonTargets) {
  const path = resolve(root, rel);
  if (!existsSync(path)) {
    console.log(`- ${rel}: missing (skipped)`);
    continue;
  }
  const data = JSON.parse(readFileSync(path, "utf8"));
  apply(data);
  const next = `${JSON.stringify(data, null, 2)}\n`;
  const current = readFileSync(path, "utf8");
  if (current === next) {
    console.log(`✔ ${rel}: ${version} (versionCode ${code})`);
  } else if (check) {
    console.error(`✘ ${rel}: out of sync with VERSION (${version})`);
    failed = true;
  } else {
    writeFileSync(path, next);
    console.log(`✎ ${rel}: updated to ${version} (versionCode ${code})`);
  }
}

if (check && failed) {
  console.error("Run `npm run version:sync` to align every manifest with VERSION.");
  process.exit(1);
}
