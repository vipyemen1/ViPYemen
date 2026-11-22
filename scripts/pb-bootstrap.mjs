/**
 * PocketBase bootstrap — creates every collection declared in
 * `pocketbase_schema.json` on the local and/or Render instance.
 *
 * Safe to re-run: existing collections are kept, only missing fields are added.
 * It never deletes a collection, a field or a record.
 *
 * Usage: npm run pb:bootstrap
 */

import { readFile } from "node:fs/promises";
import {
  logEvent,
  pocketBaseRequest,
  pocketBaseTargets,
  pocketBaseToken,
} from "../lib/db-client.js";

const schemaPath = new URL("../pocketbase_schema.json", import.meta.url);
const schema = JSON.parse(await readFile(schemaPath, "utf8"));

function toField(field) {
  const base = {
    name: field.name,
    type: field.type,
    required: Boolean(field.required),
    hidden: false,
    presentable: false,
    system: false,
  };
  switch (field.type) {
    case "text":
      return { ...base, min: 0, max: field.max ?? 0, pattern: "", autogeneratePattern: "", primary: false };
    case "email":
    case "url":
    case "date":
    case "bool":
      return base;
    case "number":
      return { ...base, min: null, max: null, noDecimal: Boolean(field.noDecimal) };
    case "json":
      return { ...base, maxSize: field.maxSize ?? 0 };
    case "select":
      return { ...base, maxSelect: field.maxSelect ?? 1, values: field.values ?? [] };
    default:
      return base;
  }
}

function toRules(rules = {}) {
  return {
    listRule: rules.list ?? null,
    viewRule: rules.view ?? null,
    createRule: rules.create ?? null,
    updateRule: rules.update ?? null,
    deleteRule: rules.delete ?? null,
  };
}

async function bootstrapTarget(target) {
  const token = await pocketBaseToken(target.url, 6000);
  if (!token) {
    logEvent("pb-bootstrap", "skipped — no admin credentials", { target: target.name });
    return { target: target.name, created: 0, updated: 0, skipped: schema.collections.length };
  }

  const existing = await pocketBaseRequest(target.url, "/api/collections?perPage=200", {
    timeoutMs: 8000,
    auth: true,
  });
  const byName = new Map((existing?.items ?? []).map((item) => [item.name, item]));

  let created = 0;
  let updated = 0;

  for (const collection of schema.collections) {
    const current = byName.get(collection.name);
    const fields = collection.fields.map(toField);

    if (!current) {
      try {
        await pocketBaseRequest(target.url, "/api/collections", {
          method: "POST",
          body: {
            name: collection.name,
            type: collection.type ?? "base",
            fields,
            indexes: collection.indexes ?? [],
            ...toRules(collection.rules),
          },
          timeoutMs: 10_000,
          auth: true,
        });
        created += 1;
        logEvent("pb-bootstrap", "collection created", { target: target.name, collection: collection.name });
      } catch (error) {
        logEvent("pb-bootstrap", "create failed", {
          target: target.name,
          collection: collection.name,
          reason: String(error?.message ?? error).slice(0, 160),
        });
      }
      continue;
    }

    const existingFields = Array.isArray(current.fields) ? current.fields : [];
    const known = new Set(existingFields.map((field) => field.name));
    const missing = fields.filter((field) => !known.has(field.name));
    if (missing.length === 0) continue;

    try {
      await pocketBaseRequest(target.url, `/api/collections/${current.id}`, {
        method: "PATCH",
        body: { fields: [...existingFields, ...missing] },
        timeoutMs: 10_000,
        auth: true,
      });
      updated += 1;
      logEvent("pb-bootstrap", "fields added", {
        target: target.name,
        collection: collection.name,
        added: missing.map((field) => field.name),
      });
    } catch (error) {
      logEvent("pb-bootstrap", "patch failed", {
        target: target.name,
        collection: collection.name,
        reason: String(error?.message ?? error).slice(0, 160),
      });
    }
  }

  return { target: target.name, created, updated, skipped: 0 };
}

const targets = pocketBaseTargets();
if (targets.length === 0) {
  logEvent("pb-bootstrap", "no PocketBase target configured", {
    hint: "set POCKETBASE_LOCAL_URL or POCKETBASE_RENDER_URL",
  });
}

const results = [];
for (const target of targets) {
  results.push(await bootstrapTarget(target));
}

console.log(JSON.stringify({ ok: true, results }, null, 2));
