import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSite } from "./render.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const tenantsDir = join(root, "tenant-sites", "tenants");
const assetRoot = join(root, "tenant-sites", "assets");

const args = process.argv.slice(2);
function flag(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : "";
}

const only = flag("--slug");
const modeFlag = flag("--mode");
const modes = modeFlag ? [modeFlag] : ["preview", "standalone"];
const configs = readdirSync(tenantsDir)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => JSON.parse(readFileSync(join(tenantsDir, name), "utf8")))
  .filter((config) => !only || config.slug === only);

if (!configs.length) {
  console.error("No tenant config matched.");
  process.exit(1);
}

for (const config of configs) {
  for (const mode of modes) {
    const site = buildSite(config, mode);
    const out = join(root, mode === "preview" ? "tenant-preview" : "dist-tenants", config.slug);
    rmSync(out, { recursive: true, force: true });
    for (const [rel, text] of Object.entries(site.files)) {
      const dest = join(out, rel);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, text);
    }
    for (const [rel, from] of Object.entries(site.copies)) {
      const dest = join(out, rel);
      mkdirSync(dirname(dest), { recursive: true });
      cpSync(join(assetRoot, from), dest);
    }
    console.log(`${mode} ${config.slug} -> ${out}`);
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"]/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  }[char]));
}

if (!only && modes.includes("preview")) {
  const links = configs.map((config) => {
    const note = config.demo ? "Demo brand" : "Real listing";
    return `<li><a href="${esc(config.slug)}/">${esc(config.businessName)}</a> — ${note}. <a href="/book/${esc(config.bookingSlug)}">Book</a></li>`;
  }).join("");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tenant site previews</title>
<meta name="robots" content="noindex, nofollow">
<style>
  body { font-family: Georgia, serif; margin: 2rem auto; max-width: 40rem; line-height: 1.5; color: #1b1916; background: #f4efe8; }
  a { color: #6e2f2a; }
</style>
</head>
<body>
  <h1>Tenant site previews</h1>
  <p>Each link is a standalone site template for one suite pro. It is not a page of the Oh La La marketing site.</p>
  <ul>${links}</ul>
</body>
</html>
`;
  mkdirSync(join(root, "tenant-preview"), { recursive: true });
  writeFileSync(join(root, "tenant-preview", "index.html"), html);
}
