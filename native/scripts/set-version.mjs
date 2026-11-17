#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = resolve(root, "app.json");

const raw = (process.env.VIP_VERSION_NAME || "").trim().replace(/^v/, "");
const fallback = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version;
const version = raw || fallback;
const core = version.split("-")[0];
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(core);
if (!match) {
  console.error(`[native] unsupported version "${version}" — expected MAJOR.MINOR.PATCH`);
  process.exit(1);
}
const [, major, minor, patch] = match.map(Number);
const code = Number(process.env.VIP_VERSION_CODE || major * 1_000_000 + minor * 10_000 + patch);

const config = JSON.parse(readFileSync(configPath, "utf8"));
config.expo.version = core;
config.expo.android = { ...(config.expo.android || {}), versionCode: code };
config.expo.ios = { ...(config.expo.ios || {}), buildNumber: String(code) };
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
console.log(`[native] version ${core} · versionCode/buildNumber ${code}`);
