import { reduce } from "./actions.js";
import { createDemoState } from "./seed.js";
import { publicToState } from "./public.js";
import { readLocal, writeLocal } from "./browser-state.js";

let healthPromise;

export function health() {
  if (!healthPromise) {
    healthPromise = fetch("/api/booking/health")
      .then((response) => (response.ok ? response.json() : { persisted: false, mode: "demo" }))
      .catch(() => ({ persisted: false, mode: "demo" }));
  }
  return healthPromise;
}

export async function loadWorkspace(slug, accessCode) {
  const status = await health();
  if (status.persisted) {
    const headers = accessCode ? { "x-access-code": accessCode } : {};
    const path = accessCode ? `/api/booking/t/${slug}/state` : `/api/booking/t/${slug}/public`;
    const response = await fetch(path, { headers });
    if (!response.ok) return { status, state: null };
    const data = await response.json();
    if (data.state) return { status, state: data.state };
    if (data.public) return { status, state: publicToState(data.public), readonly: true };
    return { status, state: null };
  }
  const local = readLocal(slug);
  if (local && local.tenant) return { status, state: local };
  if (slug === "demo-stylist") return { status, state: createDemoState() };
  return { status, state: null };
}

export async function commit(slug, op, payload, opts = {}) {
  const status = await health();
  const role = opts.role || "guest";
  const headers = { "content-type": "application/json" };
  if (opts.accessCode) headers["x-access-code"] = opts.accessCode;
  if (status.persisted) {
    const response = await fetch("/api/booking/op", {
      method: "POST",
      headers,
      body: JSON.stringify({ slug, op, payload, role }),
    });
    return response.json();
  }
  const current = opts.state || readLocal(slug) || (slug === "demo-stylist" ? createDemoState() : null);
  if (!current) return { ok: false, message: "That studio page was not found." };
  let data = null;
  try {
    const response = await fetch("/api/booking/op", {
      method: "POST",
      headers,
      body: JSON.stringify({ slug, op, payload, role, state: current }),
    });
    if ((response.headers.get("content-type") || "").includes("json")) data = await response.json();
  } catch {
    data = null;
  }
  if (!data || data.ok == null) {
    data = reduce(current, op, payload, Date.now(), { role });
    data.persisted = false;
    data.offline = true;
  }
  if (data.ok && data.state) writeLocal(slug, data.state);
  return data;
}
