import { createDemoState } from "../../../booking/lib/seed.js";

export function storeKind(env) {
  if (env && env.BOOKING_DB) return "d1";
  if (env && env.BOOKING_KV) return "kv";
  return "";
}

export async function loadRecord(env, slug) {
  const key = `tenant:${slug}`;
  if (env && env.BOOKING_DB) {
    const row = await env.BOOKING_DB.prepare("SELECT json FROM booking_docs WHERE key = ?").bind(key).first();
    if (row && row.json) return JSON.parse(row.json);
  } else if (env && env.BOOKING_KV) {
    const text = await env.BOOKING_KV.get(key);
    if (text) return JSON.parse(text);
  } else {
    return null;
  }
  if (slug === "demo-stylist") {
    const seeded = createDemoState();
    await saveRecord(env, slug, seeded);
    return seeded;
  }
  return null;
}

export async function saveRecord(env, slug, state) {
  const key = `tenant:${slug}`;
  const json = JSON.stringify(state);
  const updated = new Date().toISOString();
  if (env && env.BOOKING_DB) {
    await env.BOOKING_DB.prepare(
      "INSERT INTO booking_docs (key, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at",
    ).bind(key, json, updated).run();
    return;
  }
  if (env && env.BOOKING_KV) await env.BOOKING_KV.put(key, json);
}
