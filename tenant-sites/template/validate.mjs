import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contrastRatio } from "./render.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const hex = /^#[0-9A-Fa-f]{6}$/;
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const schemaTypes = new Set(["HairSalon", "NailSalon", "BeautySalon"]);

export function validateTenant(config, locations) {
  const errors = [];
  const need = ["slug", "businessName", "proName", "suite", "locationId", "schemaType", "phone", "phoneTel"];
  for (const key of need) {
    if (!String(config[key] || "").trim()) errors.push(`Missing ${key}`);
  }
  if (config.slug && !/^[a-z0-9-]+$/.test(config.slug)) errors.push("Bad slug");
  if (config.locationId && !locations.has(config.locationId)) errors.push(`Unknown location ${config.locationId}`);
  if (config.schemaType && !schemaTypes.has(config.schemaType)) errors.push("Bad schemaType");
  const colors = config.colors || {};
  for (const key of ["bg", "ink", "accent", "accentInk"]) {
    if (!hex.test(String(colors[key] || ""))) errors.push(`Bad hex colors.${key}`);
  }
  if (hex.test(String(colors.ink || "")) && hex.test(String(colors.bg || "")) && contrastRatio(colors.ink, colors.bg) < 4.5) {
    errors.push("Ink on background is below WCAG AA");
  }
  if (hex.test(String(colors.accent || "")) && hex.test(String(colors.accentInk || "")) && contrastRatio(colors.accent, colors.accentInk) < 4.5) {
    errors.push("Accent ink on accent is below WCAG AA");
  }
  if (!Array.isArray(config.services) || !config.services.length) errors.push("Missing services");
  for (const service of config.services || []) {
    if (!service.slug || !service.name) errors.push("Service missing name or slug");
    if (!Number(service.durationMin)) errors.push(`Service ${service.slug || service.name || "?"} needs durationMin`);
  }
  for (const row of config.hours || []) {
    const open = String(row.opens || "");
    const close = String(row.closes || "");
    if (!row.day) errors.push("Hours row missing day");
    if (!open && !close) continue;
    if (!clock.test(open) || !clock.test(close)) {
      errors.push(`${row.day || "Hours"} needs opens and closes as HH:MM`);
      continue;
    }
    if (close <= open) errors.push(`${row.day} closes before it opens`);
  }
  const es = config.i18n && config.i18n.es;
  if (es && !["draft", "reviewed"].includes(es.status)) errors.push("i18n.es.status must be draft or reviewed");
  return errors;
}

function locations() {
  const dir = join(root, "locations");
  const names = readdirSync(dir).filter((name) => name.endsWith(".json"));
  return new Map(names.map((name) => {
    const data = JSON.parse(readFileSync(join(dir, name), "utf8"));
    return [data.id, data];
  }));
}

function tenants(file) {
  if (file) return [JSON.parse(readFileSync(file, "utf8"))];
  const dir = join(root, "tenants");
  return readdirSync(dir).filter((name) => name.endsWith(".json") && !name.startsWith("_")).map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (!isMain) {
  /* imported */
} else {
const fileFlag = process.argv.indexOf("--file");
const file = fileFlag >= 0 ? process.argv[fileFlag + 1] : "";
const expectFail = process.argv.includes("--expect-fail");
const found = locations();
let failed = 0;
for (const config of tenants(file)) {
  const errors = validateTenant(config, found);
  if (errors.length) {
    failed += 1;
    console.error(`${config.slug || file || "tenant"}:`);
    for (const error of errors) console.error(`- ${error}`);
  } else {
    console.log(`${config.slug}: ok`);
  }
}
if (expectFail) process.exit(failed ? 0 : 1);
process.exit(failed ? 1 : 0);
}
