#!/usr/bin/env node
/**
 * Build dispatcher for the two signed apps.
 *
 *   npm run build:user    -> release.yml (native User APK + AAB, official keystore)
 *   npm run build:admin   -> build-admin-apk.yml (Admin APK + AAB, same keystore family)
 *   npm run release       -> release.yml for the current commit, then docs-pages.yml
 *
 * The build itself runs in GitHub Actions, because the official keystore and the
 * Supabase keys live in repository secrets. This script never reads a keystore.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = (process.argv[2] || "").toLowerCase();

function readJson(path) {
  return JSON.parse(readFileSync(resolve(root, path), "utf8"));
}

function run(command, args) {
  console.log(`$ ${command} ${args.join(" ")}`);
  execFileSync(command, args, { stdio: "inherit", cwd: root });
}

function requireGh() {
  try {
    execFileSync("gh", ["--version"], { stdio: "ignore" });
  } catch {
    console.error("GitHub CLI (gh) is required. Install it and run: gh auth login");
    process.exit(1);
  }
}

function currentSha() {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
}

function dispatch(workflow, fields) {
  const args = ["workflow", "run", workflow, "--ref", "main"];
  for (const [key, value] of Object.entries(fields)) args.push("--field", `${key}=${value}`);
  run("gh", args);
}

const repoVersion = readJson("package.json").version;
const adminVersion = readJson("apps/admin-app/app.json").expo.version;
const userVersion = readJson("native/app.json").expo.version;

requireGh();

if (target === "user") {
  if (userVersion !== repoVersion) {
    console.error(`Version mismatch: native/app.json ${userVersion} != package.json ${repoVersion}`);
    process.exit(1);
  }
  dispatch("release.yml", { expected_sha: currentSha() });
  console.log(`User build dispatched: v${userVersion}`);
} else if (target === "admin") {
  if (adminVersion !== repoVersion) {
    console.error(`Version mismatch: apps/admin-app/app.json ${adminVersion} != package.json ${repoVersion}`);
    process.exit(1);
  }
  dispatch("build-admin-apk.yml", { tag: adminVersion });
  console.log(`Admin build dispatched: v${adminVersion}`);
} else if (target === "release") {
  dispatch("release.yml", { expected_sha: currentSha() });
  console.log(`Release dispatched: v${repoVersion}`);
} else {
  console.error("usage: node scripts/build-app.mjs <user|admin|release>");
  process.exit(2);
}
