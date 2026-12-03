import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { isFile, loadLocations, normalizeIntake } from "./load.mjs";
import { gateErrors } from "./validate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const sites = join(here, "..");
const repo = join(sites, "..");
const fileArg = process.argv.slice(2).find((arg) => !arg.startsWith("--"));

if (!fileArg) {
  console.error("Usage: npm run new-tenant -- tenant-sites/tenants/your-studio.yaml");
  process.exit(1);
}

const sourcePath = resolve(fileArg);
if (!isFile(sourcePath)) {
  console.error(`File not found: ${sourcePath}`);
  process.exit(1);
}

const doc = parseDocument(readFileSync(sourcePath, "utf8"));
const config = normalizeIntake(doc.toJS());
if (!config.slug || !/^[a-z0-9-]+$/.test(config.slug)) {
  console.error("slug needs lowercase letters, numbers, and dashes.");
  process.exit(1);
}

const tenantPath = join(sites, "tenants", `${config.slug}.yaml`);
if (resolve(sourcePath) !== resolve(tenantPath)) {
  writeFileSync(tenantPath, readFileSync(sourcePath, "utf8"));
}

const logo = config.logo && typeof config.logo === "object" ? config.logo : {};
const logoSource = logo.source || logo.file || "";
const logoSlot = 260;
if (logo.wordmark === true || (!logoSource && config.businessName)) {
  const outDir = join(sites, "assets", config.slug);
  mkdirSync(outDir, { recursive: true });
  const ink = (config.colors && config.colors.ink) || "#241816";
  const accent = (config.colors && config.colors.accent) || "#7A3044";
  const wordmark = spawnSync("python3", [
    join(here, "logo.py"),
    "--wordmark",
    String(config.businessName || ""),
    outDir,
    "80",
    String(logoSlot),
    "--ink",
    ink,
    "--accent",
    accent,
  ], { encoding: "utf8" });
  if (wordmark.status !== 0) {
    console.error(wordmark.stderr || wordmark.stdout || "Could not draw the wordmark.");
    process.exit(wordmark.status || 1);
  }
  const saved = parseDocument(readFileSync(tenantPath, "utf8"));
  if (wordmark.stdout.trim() === "FALLBACK") {
    saved.setIn(["logo", "wordmark"], true);
    saved.setIn(["logo", "fits"], false);
    saved.setIn(["logo", "src"], "");
    console.log("Wordmark does not fit the top bar. The business name will be text.");
  } else {
    const [width, height] = wordmark.stdout.trim().split(/\s+/).map(Number);
    if (!width || !height) {
      console.error("Wordmark did not report a size.");
      process.exit(1);
    }
    saved.setIn(["logo", "type"], "image");
    saved.setIn(["logo", "wordmark"], true);
    saved.setIn(["logo", "fits"], true);
    saved.setIn(["logo", "src"], `${config.slug}/logo.png`);
    saved.setIn(["logo", "webp"], `${config.slug}/logo.webp`);
    saved.setIn(["logo", "avif"], `${config.slug}/logo.avif`);
    saved.setIn(["logo", "width"], width);
    saved.setIn(["logo", "height"], height);
    console.log(`Wordmark ${width}x${height} -> tenant-sites/assets/${config.slug}/logo.png`);
  }
  writeFileSync(tenantPath, String(saved));
} else if (logoSource) {
  const absolute = [logoSource, join(dirname(sourcePath), logoSource), join(sites, "assets", logoSource), join(sites, logoSource)]
    .map((path) => resolve(path))
    .find((path) => isFile(path));
  if (!absolute) {
    console.error(`Logo file not found: ${logoSource}`);
    process.exit(1);
  }
  const outDir = join(sites, "assets", config.slug);
  mkdirSync(outDir, { recursive: true });
  const optimized = spawnSync("python3", [join(here, "logo.py"), absolute, outDir, "80"], { encoding: "utf8" });
  if (optimized.status !== 0) {
    console.error(optimized.stderr || optimized.stdout || "Could not optimize the logo.");
    process.exit(optimized.status || 1);
  }
  const saved = parseDocument(readFileSync(tenantPath, "utf8"));
  if (optimized.stdout.trim() === "FALLBACK") {
    saved.setIn(["logo", "fits"], false);
    saved.setIn(["logo", "src"], "");
    writeFileSync(tenantPath, String(saved));
    console.log("Logo does not fit the top bar. The business name will be text.");
  } else {
  const [width, height] = optimized.stdout.trim().split(/\s+/).map(Number);
  if (!width || !height) {
    console.error("Logo optimize did not report a size.");
    process.exit(1);
  }
  saved.setIn(["logo", "type"], "image");
  saved.setIn(["logo", "fits"], true);
  saved.setIn(["logo", "source"], logo.source || logoSource);
  saved.setIn(["logo", "src"], `${config.slug}/logo.png`);
  saved.setIn(["logo", "webp"], `${config.slug}/logo.webp`);
  saved.setIn(["logo", "avif"], `${config.slug}/logo.avif`);
  saved.setIn(["logo", "width"], width);
  saved.setIn(["logo", "height"], height);
  writeFileSync(tenantPath, String(saved));
  console.log(`Logo ${width}x${height} -> tenant-sites/assets/${config.slug}/logo.png`);
  }
}

const accent = String((config.colors && config.colors.accent) || "");
if (/^#[0-9A-Fa-f]{6}$/.test(accent) && !config.icon) {
  const iconPath = join(sites, "assets", config.slug, "apple-touch-icon.png");
  mkdirSync(dirname(iconPath), { recursive: true });
  const icon = spawnSync("python3", [join(here, "logo.py"), "--icon", accent, iconPath], { encoding: "utf8" });
  if (icon.status !== 0) {
    console.error(icon.stderr || "Could not write the icon.");
    process.exit(icon.status || 1);
  }
  const saved = parseDocument(readFileSync(tenantPath, "utf8"));
  saved.setIn(["icon"], `${config.slug}/apple-touch-icon.png`);
  writeFileSync(tenantPath, String(saved));
}

const ready = normalizeIntake(parseDocument(readFileSync(tenantPath, "utf8")).toJS());
const errors = gateErrors(ready, loadLocations());
if (errors.length) {
  console.error(`${ready.slug} is not ready:`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

const built = spawnSync(process.execPath, [join(here, "build.mjs"), "--slug", ready.slug], {
  cwd: repo,
  stdio: "inherit",
});
if (built.status !== 0) process.exit(built.status || 1);
console.log(`Built ${ready.slug} from ${tenantPath}`);
