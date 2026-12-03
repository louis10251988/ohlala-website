import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { buildSite } from "./render.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const leasing = /420[\s-]*9965|18434209965/;
const dollar = /\$\s*\d/;

function load(slug) {
  return JSON.parse(readFileSync(join(root, "tenant-sites", "tenants", `${slug}.json`), "utf8"));
}

function htmlOf(site) {
  return Object.entries(site.files)
    .filter(([name]) => name.endsWith(".html"))
    .map(([, text]) => text)
    .join("\n");
}

test("cultural hair care uses the listing and hides prices", () => {
  const config = load("cultural-hair-care");
  assert.equal(config.showPrices, false);
  assert.equal(config.services.find((service) => service.name === "Hair Hydration Treatment").price, null);
  const preview = buildSite(config, "preview");
  const html = htmlOf(preview);
  assert.equal(dollar.test(html), false);
  assert.equal(leasing.test(html), false);
  assert.match(html, /Inside Oh La La Salon &amp; Studios, 4498 Ladson Rd, Suite 12, Summerville SC/);
  assert.match(html, /Suite 12/);
  assert.match(html, /Fer Cevallos/);
  assert.match(html, /Curly Haircut/);
  assert.match(html, /Hair Hydration Treatment/);
  assert.doesNotMatch(html, /Curl Styling Lesson/);
  assert.doesNotMatch(html, /aggregateRating/);
  assert.doesNotMatch(html, /\b85\b/);
  assert.doesNotMatch(html, /\b110\b/);
  assert.doesNotMatch(html, /\b65\b/);
  assert.doesNotMatch(html, /\b55\b/);
  assert.match(preview.files["index.html"], /id="quick-facts"/);
  assert.match(preview.files["index.html"], /noindex/);
  assert.match(preview.files["index.html"], /https:\/\/culturalhaircare-example.com\//);
  assert.match(preview.files["index.html"], /href="\/book\/cultural-hair-care\?service=curly-haircut"/);
  assert.doesNotMatch(preview.files["index.html"], /embed\.js/);
  assert.match(preview.files["gallery/index.html"], /url=\.\.\/#gallery/);
  assert.match(preview.files["services/index.html"], /url=\.\.\/#services/);
  assert.match(preview.files["faq/index.html"], /url=\.\.\/#faq/);
  assert.match(preview.files["location/index.html"], /url=\.\.\/#location/);
  assert.match(preview.files["index.html"], /FAQPage/);
  assert.match(preview.files["index.html"], /<h2>FAQ<\/h2><details><summary>Where do I go\?/);
  assert.match(preview.files["index.html"], /What do you want\?/);
  assert.match(preview.files["index.html"], /class="ba-track"/);
  assert.match(preview.files["services/curly-haircut/index.html"], /Book/);
  assert.match(preview.files["llms.txt"], /Fer Cevallos/);
  assert.doesNotMatch(preview.files["sitemap.xml"], /\/gallery\//);
  assert.doesNotMatch(preview.files["sitemap.xml"], /\/faq\//);
  assert.doesNotMatch(preview.files["sitemap.xml"], /\/location\//);
  assert.match(preview.files["sitemap.xml"], /https:\/\/culturalhaircare-example.com\/services\/curly-haircut\//);
  assert.match(preview.files["_redirects"], /\/gallery\/ \/\#gallery 301/);
  assert.match(preview.files["index.html"], /areaServed/);
  assert.match(preview.files["index.html"], /Example photo/);
  assert.match(preview.files["index.html"], /Private suite at Oh La La/);
  assert.doesNotMatch(preview.files["index.html"], /Licensed pro/);
  assert.match(preview.files["index.html"], /rel="preload" as="image"/);
  assert.match(preview.files["index.html"], /viewport-fit=cover/);
  assert.match(preview.files["index.html"], /class="topbar"/);
  assert.match(preview.files["index.html"], /class="bookbar"/);
  assert.match(preview.files["index.html"], /Directions/);
  assert.match(preview.files["index.html"], /maps\/search/);
  assert.match(preview.files["services/curly-haircut/index.html"], /class="topbar"/);
  assert.match(preview.files["index.html"], /href="#curly-haircut"/);
  assert.match(preview.files["index.html"], /class="note draft" hidden/);
  assert.doesNotMatch(preview.files["index.html"], /<p class="note">Not confirmed/);
  assert.doesNotMatch(preview.files["index.html"], /<p>A short first conversation about your hair\. Fer has not confirmed/);
  assert.match(preview.files["index.html"], /id="about"/);
  assert.match(preview.files["index.html"], /id="gallery"/);
  assert.match(preview.files["index.html"], /aria-controls="site-menu"/);
  assert.match(preview.files["index.html"], />Book Now</);
  assert.doesNotMatch(preview.files["index.html"], /class="topbar-book"/);
  assert.doesNotMatch(preview.files["index.html"], /class="menu-book"/);
  assert.doesNotMatch(preview.files["index.html"], /class="jumps"/);
  assert.doesNotMatch(preview.files["index.html"], /Book Thu/);
  assert.doesNotMatch(preview.files["index.html"], /data-bar-long/);
  assert.doesNotMatch(preview.files["gallery/index.html"], /More examples/);
  assert.doesNotMatch(preview.files["index.html"], /class="hero-cta"/);
  assert.doesNotMatch(preview.files["index.html"], /See all times/);
  assert.doesNotMatch(preview.files["index.html"], /No reviews yet/);
  assert.doesNotMatch(preview.files["index.html"], /aggregateRating/);
  assert.match(html, /HairSalon/);
  assert.match(html, /BeautySalon/);
  assert.match(html, /OfferCatalog/);
  assert.match(preview.files["assets/site.css"], /Palatino/);
  const live = buildSite(config, "standalone");
  assert.doesNotMatch(live.files["index.html"], /noindex/);
  assert.match(live.files["index.html"], /https:\/\/ohlalasalonstudio.com\/book\/cultural-hair-care/);
});

test("petal nail studio is a different demo brand", () => {
  const config = load("petal-nail-studio");
  assert.equal(config.demo, true);
  assert.equal(config.showPrices, false);
  const preview = buildSite(config, "preview");
  const html = htmlOf(preview);
  assert.equal(dollar.test(html), false);
  assert.equal(leasing.test(html), false);
  assert.match(html, /Demo site/);
  assert.match(html, /Licensed pro/);
  assert.match(html, /Private suite at Oh La La/);
  assert.match(html, /Suite 18/);
  assert.match(html, /NailSalon/);
  assert.doesNotMatch(html, /aggregateRating/);
  assert.match(preview.files["assets/site.css"], /Gill Sans/);
  assert.doesNotMatch(preview.files["assets/site.css"], /Palatino/);
  assert.match(preview.files["index.html"], /https:\/\/petalnails-example.com\//);
  assert.match(preview.files["index.html"], /class="topbar-mark"/);
  const quiet = structuredClone(config);
  quiet.socials = { ...config.socials, instagram: "" };
  const bare = buildSite(quiet, "preview").files["index.html"];
  assert.doesNotMatch(bare, />Instagram</);
  assert.match(bare, />Call</);
  assert.match(bare, />Directions</);
});

test("the two sites do not share a palette", () => {
  const cultural = buildSite(load("cultural-hair-care"), "preview");
  const petal = buildSite(load("petal-nail-studio"), "preview");
  assert.match(cultural.files["assets/site.css"], /--accent:#6E2F2A/);
  assert.match(petal.files["assets/site.css"], /--accent:#1C5C40/);
  assert.match(petal.files["assets/favicon.svg"], /ellipse/);
  assert.doesNotMatch(cultural.files["assets/favicon.svg"], /ellipse/);
});
