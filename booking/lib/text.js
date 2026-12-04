export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

export function clip(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

export function digits(value) {
  return String(value || "").replace(/\D/g, "");
}

export function isUsCaPhone(value) {
  const d = digits(value);
  return d.length === 10 || (d.length === 11 && d.startsWith("1"));
}

export function e164Us(value) {
  const d = digits(value);
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d.startsWith("1")) return "+" + d;
  return "";
}

export function slugify(value) {
  const slug = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "service";
}

export function safeEqual(a, b) {
  const left = String(a ?? "");
  const right = String(b ?? "");
  const len = Math.max(left.length, right.length);
  let out = left.length === right.length ? 0 : 1;
  for (let i = 0; i < len; i++) {
    out |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return out === 0;
}

export function uid(prefix) {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return `${prefix}_${hex}`;
}

export function stableBucket(text, n) {
  let hash = 2166136261;
  const str = String(text);
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const mod = Math.max(1, n | 0);
  return (hash >>> 0) % mod;
}

const RESERVED = new Set(["confirm", "manage", "poll", "review", "embed"]);

export function cleanSlug(value, fallback) {
  const slug = slugify(value || fallback || "service");
  if (RESERVED.has(slug)) return `${slug}-visit`;
  return slug;
}
