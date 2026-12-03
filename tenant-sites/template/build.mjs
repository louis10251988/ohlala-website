import { spawnSync } from "node:child_process";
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

await Promise.all(configs.map((config) => attachInstagram(config)));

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
    if (config.hero && config.hero.src) {
      const og = spawnSync("python3", [
        join(root, "tenant-sites", "template", "og.py"),
        join(assetRoot, config.hero.src),
        join(out, "assets", "og.png"),
        config.businessName,
        config.colors.bg,
        config.colors.ink,
        config.hero.example === false ? "0" : "1",
        config.logo && config.logo.src ? join(assetRoot, config.logo.src) : "",
      ], { encoding: "utf8" });
      if (og.status !== 0) {
        console.error(og.stderr || og.stdout);
        process.exit(og.status || 1);
      }
    }
    console.log(`${mode} ${config.slug} -> ${out}`);
  }
}

async function attachInstagram(config) {
  const listed = Array.isArray(config.instagramPosts) ? config.instagramPosts : [];
  const token = process.env.INSTAGRAM_TOKEN || "";
  const user = process.env.INSTAGRAM_USER_ID || config.instagramUserId || "";
  if (!token || !user) {
    config.instagramPosts = listed;
    return;
  }
  try {
    const endpoint = new URL(`https://graph.instagram.com/${encodeURIComponent(user)}/media`);
    endpoint.searchParams.set("fields", "caption,media_url,permalink,media_type");
    endpoint.searchParams.set("limit", "6");
    endpoint.searchParams.set("access_token", token);
    const response = await fetch(endpoint);
    if (!response.ok) {
      config.instagramPosts = listed;
      return;
    }
    const data = await response.json();
    const posts = (data.data || [])
      .filter((item) => item.media_type !== "VIDEO" && item.media_url)
      .map((item) => ({
        src: item.media_url,
        href: item.permalink || (config.socials && config.socials.instagram) || "",
        alt: String(item.caption || config.businessName || "Photo").slice(0, 140),
      }));
    config.instagramPosts = posts.length ? posts : listed;
  } catch {
    config.instagramPosts = listed;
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
