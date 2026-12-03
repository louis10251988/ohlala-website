import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function readData(file) {
  const text = readFileSync(file, "utf8");
  if (/\.ya?ml$/i.test(file)) return parse(text);
  return JSON.parse(text);
}

export function locationFile(id) {
  const dir = join(root, "locations");
  for (const ext of [".yaml", ".yml", ".json"]) {
    const file = join(dir, `${id}${ext}`);
    if (existsSync(file)) return file;
  }
  return "";
}

export function loadLocation(id) {
  const file = locationFile(id);
  if (!file) throw new Error(`Unknown location ${id}. Add tenant-sites/locations/${id}.yaml.`);
  return readData(file);
}

export function loadLocations() {
  const dir = join(root, "locations");
  const map = new Map();
  for (const name of readdirSync(dir)) {
    if (!/\.(yaml|yml|json)$/.test(name) || name.startsWith("_")) continue;
    const data = readData(join(dir, name));
    if (data && data.id) map.set(data.id, data);
  }
  return map;
}

export function tenantFiles() {
  const dir = join(root, "tenants");
  return readdirSync(dir)
    .filter((name) => /\.(yaml|yml|json)$/.test(name) && !name.startsWith("_"))
    .sort()
    .map((name) => join(dir, name));
}

export function asPhoto(photo) {
  if (!photo || typeof photo !== "object") return photo;
  const next = { ...photo };
  if (!next.src && next.file) next.src = next.file;
  if (next.isExample === false) next.example = false;
  if (next.isExample === true) next.example = true;
  return next;
}

export function normalizeIntake(config) {
  const next = { ...(config || {}) };
  const specialty = String(next.specialty || "").trim();
  if (!String(next.tagline || "").trim() && specialty) next.tagline = specialty;
  if (!String(next.line || "").trim() && specialty) next.line = specialty;
  if (!next.spokenLanguages) next.spokenLanguages = next.languagesSpoken || next.languages || [];
  if (!next.languages && next.languagesSpoken) next.languages = next.languagesSpoken;
  if (!next.bookingSlug && next.booking) {
    next.bookingSlug = String(next.booking).split("/").filter(Boolean).pop();
  }
  if (!next.phoneTel && next.phone) {
    const digits = String(next.phone).replace(/\D/g, "");
    if (digits.length === 10) next.phoneTel = `+1${digits}`;
    else if (digits.length === 11 && digits.startsWith("1")) next.phoneTel = `+${digits}`;
  }
  if (next.showPrices == null) next.showPrices = false;
  if (Array.isArray(next.services)) {
    next.services = next.services.map((service) => ({
      ...service,
      durationMin: service.durationMin || service.minutes,
      image: service.image ? asPhoto(service.image) : service.image,
    }));
  }
  const photos = next.photos && typeof next.photos === "object" ? next.photos : null;
  if (photos && photos.hero && !next.hero) next.hero = asPhoto(photos.hero);
  if (photos && (photos.before || photos.after)) {
    const pair = { ...(next.beforeAfter || {}) };
    if (photos.before && !pair.before) pair.before = asPhoto(photos.before);
    if (photos.after && !pair.after) pair.after = asPhoto(photos.after);
    next.beforeAfter = pair;
  }
  if (typeof next.logo === "string" && next.logo) next.logo = { type: "image", src: next.logo };
  if (next.suite == null) next.suite = "";
  return next;
}

export function loadTenants() {
  return tenantFiles().map((file) => normalizeIntake(readData(file)));
}

export function isFile(path) {
  return existsSync(path) && statSync(path).isFile();
}
