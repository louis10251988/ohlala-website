import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { loadLocations, loadTenants, readData } from "./load.mjs";
import { buildSite } from "./render.mjs";
import { exampleLabelErrors, gateErrors, pairError } from "./validate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const locations = loadLocations();

function load(slug) {
  return JSON.parse(readFileSync(join(root, "tenant-sites", "tenants", `${slug}.json`), "utf8"));
}

function apply(base, patch) {
  const next = structuredClone(base);
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === "object" && !Array.isArray(value) && next[key] && typeof next[key] === "object") {
      next[key] = { ...next[key], ...value };
    } else {
      next[key] = value;
    }
  }
  return next;
}

function fixture(name) {
  return readData(join(root, "tenant-sites", "template", "fixtures", name));
}

function errorsFor(name) {
  return gateErrors(apply(load("petal-nail-studio"), fixture(name)), locations);
}

test("Fer and Petal pass the publish gate", () => {
  assert.deepEqual(gateErrors(load("cultural-hair-care"), locations), []);
  assert.deepEqual(gateErrors(load("petal-nail-studio"), locations), []);
  const accents = loadTenants().map((config) => String(config.colors.accent).toLowerCase());
  assert.equal(new Set(accents).size, accents.length);
  assert.ok(accents.length >= 3);
});

test("missing specialty is named", () => {
  assert.match(errorsFor("missing-specialty.yaml").join("\n"), /Missing specialty/);
});

test("a color that is not hex is named and blocks", () => {
  assert.match(errorsFor("bad-color.yaml").join("\n"), /colors\.bg/);
});

test("WCAG AA still blocks when the fallback is also too faint", () => {
  const error = pairError("colors.ink", "colors.bg", "#FFFFFF", "#FFFFFF", "#FFFFFF", "#F7F7F7");
  assert.match(error, /colors\.ink on colors\.bg is still below WCAG AA/);
});

test("a readable fallback does not block a faint pair", () => {
  assert.equal(pairError("colors.ink", "colors.bg", "#FFFFFF", "#FFFFFF", "#1B1916", "#F4EFE8"), "");
  const config = apply(load("petal-nail-studio"), {
    colors: { ink: "#FFFFFF", bg: "#FFFFFF", accent: "#FFFFFF", accentInk: "#FFFFFF" },
  });
  assert.equal(gateErrors(config, locations).some((error) => /WCAG/.test(error)), false);
  assert.match(buildSite(config, "preview").files["assets/site.css"], /--ink:#1B1916/);
});

test("bad hour text is named", () => {
  assert.match(errorsFor("bad-hours.yaml").join("\n"), /Monday hours must look like 09:00/);
});

test("overlapping hours are named", () => {
  assert.match(errorsFor("overlap-hours.yaml").join("\n"), /Monday hours overlap/);
});

test("a location with suites requires a suite or none", () => {
  assert.match(errorsFor("missing-suite.yaml").join("\n"), /suite is empty/);
  const config = apply(load("petal-nail-studio"), { suite: "none" });
  assert.deepEqual(gateErrors(config, locations), []);
  const html = buildSite(config, "preview").files["index.html"];
  assert.match(html, /class="trust-address">4498 Ladson Rd, Summerville, SC 29485</);
  assert.doesNotMatch(html, /Suite none/);
  assert.doesNotMatch(html, /"address2"/);
});

test("a dollar amount blocks while prices are off", () => {
  assert.match(errorsFor("price-on-page.yaml").join("\n"), /price is on the page/i);
});

test("a rent price blocks even when service prices are allowed", () => {
  assert.match(errorsFor("rent-price.yaml").join("\n"), /Rent prices are never shown/);
});

test("a review without a real source blocks", () => {
  assert.match(errorsFor("fake-review.yaml").join("\n"), /reviews need a real source/);
});

test("an example photo without an Example label blocks", () => {
  const config = load("petal-nail-studio");
  const html = buildSite(config, "preview").files["index.html"].replaceAll('class="ex', 'class="hidden-label');
  assert.match(exampleLabelErrors(html, config).join("\n"), /Example label/);
  assert.deepEqual(exampleLabelErrors(buildSite(config, "preview").files["index.html"], config), []);
});

test("a logo wider than the top bar is rejected", () => {
  const config = apply(load("cultural-hair-care"), { logo: { type: "image", src: "cultural-hair-care/logo.png", width: 900, height: 80 } });
  assert.match(gateErrors(config, locations).join("\n"), /cut off in the top bar/);
  const html = buildSite(config, "preview").files["index.html"];
  assert.match(html, /class="topbar-name"/);
  assert.doesNotMatch(html, /class="topbar-logo"/);
});

test("the wordmark generator fits the name and does not clip it", () => {
  const dir = mkdtempSync(join(tmpdir(), "wordmark-"));
  const script = join(root, "tenant-sites", "template", "logo.py");
  const fitted = spawnSync("python3", [script, "--wordmark", "Marigold Lash Room", dir, "80", "260"], { encoding: "utf8" });
  assert.equal(fitted.status, 0, fitted.stderr);
  const [width, height] = fitted.stdout.trim().split(/\s+/).map(Number);
  assert.equal(height, 80);
  assert.ok(width <= 260 * 80 / 40);
  const margins = spawnSync("python3", ["-c", `
import sys
sys.path.insert(0, ${JSON.stringify(dirname(script))})
from logo import ink_margins
from PIL import Image
print(min(ink_margins(Image.open(${JSON.stringify(join(dir, "logo.png"))}))))
`], { encoding: "utf8" });
  assert.equal(margins.status, 0, margins.stderr);
  assert.ok(Number(margins.stdout.trim()) >= 2);
  const fallback = spawnSync("python3", [script, "--wordmark", "Supercalifragilisticexpialidocious Salon And Studio Name", dir, "80", "70"], { encoding: "utf8" });
  assert.equal(fallback.status, 0, fallback.stderr);
  assert.equal(fallback.stdout.trim(), "FALLBACK");
  rmSync(dir, { recursive: true, force: true });
});

test("the old bad sample still fails in plain English", () => {
  const errors = gateErrors(readData(join(root, "tenant-sites", "template", "fixtures", "bad-tenant.json")), locations);
  assert.ok(errors.length > 0);
  assert.match(errors.join("\n"), /business name|color|hours|location/i);
});
