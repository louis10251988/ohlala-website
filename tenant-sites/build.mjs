import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderLlms, renderRobots, renderSite, renderSitemap } from "./render.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const only = process.argv[2];
const files = (await readdir(join(root, "tenants"))).filter((name) => name.endsWith(".json"));

for (const file of files) {
  const site = JSON.parse(await readFile(join(root, "tenants", file), "utf8"));
  if (only && site.id !== only) continue;
  const dir = join(root, site.id);
  const page = renderSite(site);
  await writeFile(join(dir, "index.html"), page.html);
  await writeFile(join(dir, "robots.txt"), renderRobots(site));
  await writeFile(join(dir, "sitemap.xml"), renderSitemap(site));
  await writeFile(join(dir, "llms.txt"), renderLlms(site));
  console.log("built", site.id, "→", page.url);
}
