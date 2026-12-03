import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocation } from "./render.mjs";
import { validateTenant } from "./validate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function flag(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : "";
}

const slug = flag("--slug");
const name = flag("--name");
const pro = flag("--pro");
const locationId = flag("--location") || "summerville";
if (!slug || !name || !pro) {
  console.error("Usage: npm run new-tenant -- --slug salon-name --name \"Salon Name\" --pro \"Pro Name\" [--location summerville]");
  process.exit(1);
}
if (!/^[a-z0-9-]+$/.test(slug)) {
  console.error("Slug must be lowercase letters, numbers, and dashes.");
  process.exit(1);
}
const dest = join(root, "tenants", `${slug}.json`);
if (existsSync(dest)) {
  console.error(`${dest} already exists.`);
  process.exit(1);
}
loadLocation(locationId);
const sample = JSON.parse(readFileSync(join(root, "tenants", "petal-nail-studio.json"), "utf8"));
const next = {
  ...sample,
  slug,
  locationId,
  demo: true,
  businessName: name,
  proName: pro,
  tagline: "",
  bio: "",
  line: "",
  showPrices: false,
  languages: ["English"],
  spokenLanguages: ["English"],
  socials: {},
  services: [],
  hours: sample.hours,
  logo: { type: "wordmark", lines: [name] },
};
writeFileSync(dest, `${JSON.stringify(next, null, 2)}\n`);
const locations = new Map([[locationId, loadLocation(locationId)]]);
const errors = validateTenant(next, locations);
console.log(`Wrote ${dest}`);
if (errors.length) {
  console.error("Fill the empty fields, then run npm run check-tenants.");
  for (const error of errors) console.error(`- ${error}`);
}
