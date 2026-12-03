import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadLocations, loadTenants, normalizeIntake, readData } from "./load.mjs";
import { buildSite, contrastRatio, LOGO_SLOT } from "./render.mjs";

const hex = /^#[0-9A-Fa-f]{6}$/;
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const schemaTypes = new Set(["HairSalon", "NailSalon", "BeautySalon"]);
const fallbackInk = "#1B1916";
const fallbackBg = "#F4EFE8";
const fallbackAccent = "#6E2F2A";
const fallbackAccentInk = "#FFF8F4";

export function pairError(fieldA, fieldB, a, b, fallbackA, fallbackB) {
  if (!hex.test(String(a || "")) || !hex.test(String(b || ""))) {
    return `${fieldA} needs a color like #1B1916.`;
  }
  if (contrastRatio(a, b) >= 4.5) return "";
  if (hex.test(fallbackA) && hex.test(fallbackB) && contrastRatio(fallbackA, fallbackB) >= 4.5) return "";
  return `${fieldA} on ${fieldB} is still below WCAG AA after the readable fallback.`;
}

function minutes(value) {
  const [hour, minute] = String(value).split(":");
  return Number(hour) * 60 + Number(minute || 0);
}

function reviewList(config) {
  return [...(config.reviews || []), ...(config.testimonials || [])].filter(Boolean);
}

export function exampleLabelErrors(html, config) {
  const photos = [];
  const push = (photo) => {
    if (photo && photo.src) photos.push(photo);
  };
  push(config.hero);
  push(config.beforeAfter && config.beforeAfter.before);
  push(config.beforeAfter && config.beforeAfter.after);
  for (const service of config.services || []) push(service.image);
  let rendered = 0;
  for (const photo of photos) {
    const example = photo.isExample !== false && photo.example !== false;
    if (!example) continue;
    const file = String(photo.src).split("/").pop();
    if (file && html.includes(file)) rendered += 1;
  }
  const badges = (html.match(/class="ex/g) || []).length;
  if (rendered > badges) {
    return [`Example photos need an Example label. ${rendered} example photos are on the page and ${badges} labels were found.`];
  }
  return [];
}

function priceErrors(html, showPrices) {
  const errors = [];
  const dollars = /\$\s*\d/.test(html);
  if (dollars && showPrices !== true) {
    errors.push("A price is on the page. Remove the dollar amount while showPrices is false.");
  }
  if (dollars && /\b(rent|lease|suite fee)\b/i.test(html)) {
    errors.push("A rent price is on the page. Rent prices are never shown.");
  }
  if (/\b\d+\s+dollars\b/i.test(html)) {
    errors.push("A price is on the page. Remove the dollar amount.");
  }
  return errors;
}

function reviewErrors(config, html) {
  const errors = [];
  const reviews = reviewList(config);
  if (reviews.length && config.reviewsReal !== true) {
    errors.push("reviews need a real source. Remove them, or set reviewsReal only when each review has a source.");
  }
  if (config.reviewsReal === true) {
    for (const review of reviews) {
      if (!String(review.source || "").trim()) errors.push("reviews need a source for each review.");
    }
  }
  if (html && /aggregateRating/i.test(html) && config.reviewsReal !== true) {
    errors.push("aggregateRating is on the page without a real source. Remove the rating.");
  }
  return errors;
}

function plainBuildError(message) {
  const text = String(message || "");
  if (/printed a price/.test(text)) return "A price is on the page. Remove the dollar amount while showPrices is false.";
  if (/leasing phone/.test(text)) return "The page uses the salon leasing phone. Put the tenant's own phone in phone.";
  if (/Bad color/.test(text)) return "A color needs a value like #1B1916.";
  if (/Bad domain/.test(text)) return "domain needs a hostname like studio-example.com.";
  if (/Unknown location/.test(text)) return text;
  if (/Missing /.test(text)) return text.replace(/^Missing /, "Missing ").replace(/\.$/, "") + ".";
  return text;
}

export function gateErrors(config, locations) {
  const site = normalizeIntake(config || {});
  const errors = [];
  const need = [
    ["businessName", "business name"],
    ["proName", "stylist name"],
    ["locationId", "location id"],
    ["phone", "phone"],
    ["schemaType", "business type"],
    ["domain", "domain"],
    ["bookingSlug", "booking link"],
  ];
  for (const [key, label] of need) {
    if (!String(site[key] || "").trim()) errors.push(`Missing ${label}.`);
  }
  if (!String(site.tagline || site.specialty || site.line || "").trim()) errors.push("Missing specialty.");
  if (site.slug && !/^[a-z0-9-]+$/.test(site.slug)) errors.push("slug needs lowercase letters, numbers, and dashes.");
  if (site.locationId && locations && !locations.has(site.locationId)) {
    errors.push(`Unknown location ${site.locationId}. Add tenant-sites/locations/${site.locationId}.yaml.`);
  }
  if (site.schemaType && !schemaTypes.has(site.schemaType)) {
    errors.push("business type must be HairSalon, NailSalon, or BeautySalon.");
  }
  const colors = site.colors || {};
  for (const key of ["bg", "ink", "accent", "accentInk"]) {
    if (!hex.test(String(colors[key] || ""))) errors.push(`colors.${key} needs a color like #1B1916.`);
  }
  const inkBg = pairError("colors.ink", "colors.bg", colors.ink, colors.bg, fallbackInk, fallbackBg);
  if (inkBg && !inkBg.includes("needs a color")) errors.push(inkBg);
  const accent = pairError("colors.accentInk", "colors.accent", colors.accentInk, colors.accent, fallbackAccentInk, fallbackAccent);
  if (accent && !accent.includes("needs a color")) errors.push(accent);
  const location = locations && locations.get(site.locationId);
  if (location && location.hasSuites) {
    const suite = String(site.suite ?? "").trim();
    if (!suite) errors.push("suite is empty. Add the suite number, or write suite: none if there is no suite.");
  }
  if (!Array.isArray(site.services) || !site.services.length) errors.push("Missing services. Add at least one service and leave the price empty.");
  for (const service of site.services || []) {
    if (!service.slug || !service.name) errors.push("A service is missing its name or slug.");
    if (!Number(service.durationMin || service.minutes)) errors.push(`Service ${service.name || service.slug || "?"} needs a duration in minutes.`);
  }
  if (!Array.isArray(site.hours) || !site.hours.length) errors.push("Missing hours.");
  const byDay = new Map();
  for (const row of site.hours || []) {
    if (!row || !row.day) {
      errors.push("Each hours row needs a day.");
      continue;
    }
    const open = String(row.opens || "");
    const close = String(row.closes || "");
    if (!open && !close) continue;
    if (!clock.test(open) || !clock.test(close)) {
      errors.push(`${row.day} hours must look like 09:00 to 18:00.`);
      continue;
    }
    if (close <= open) errors.push(`${row.day} closes before it opens.`);
    const list = byDay.get(row.day) || [];
    list.push({ start: minutes(open), end: minutes(close) });
    byDay.set(row.day, list);
  }
  for (const [day, ranges] of byDay) {
    const ordered = [...ranges].sort((a, b) => a.start - b.start);
    for (let index = 1; index < ordered.length; index += 1) {
      if (ordered[index].start < ordered[index - 1].end) {
        errors.push(`${day} hours overlap. Use one open and close time for that day.`);
      }
    }
  }
  const logo = site.logo;
  if (logo && logo.src && logo.fits !== false) {
    const slot = 40 * Number(logo.width) / Number(logo.height);
    if (!Number.isFinite(slot)) errors.push("logo needs a width and height so the top bar does not cut it off.");
    else if (slot > LOGO_SLOT) {
      errors.push(`logo is ${Math.round(slot)}px wide and would be cut off in the top bar. Remove the logo to show the business name, or make the wordmark narrower.`);
    }
  }
  errors.push(...reviewErrors(site, ""));
  let html = "";
  try {
    html = buildSite(site, "preview").files["index.html"];
  } catch (error) {
    const plain = plainBuildError(error.message);
    const alreadyNamed = /^A color needs/.test(plain) && errors.some((item) => item.startsWith("colors."));
    if (!alreadyNamed) errors.push(plain);
  }
  if (html) {
    errors.push(...priceErrors(html, site.showPrices === true));
    errors.push(...reviewErrors(site, html).filter((item) => !errors.includes(item)));
    errors.push(...exampleLabelErrors(html, site));
  }
  return [...new Set(errors)];
}

function printErrors(label, errors) {
  console.error(`${label}:`);
  for (const error of errors) console.error(`- ${error}`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const fileFlag = process.argv.indexOf("--file");
  const file = fileFlag >= 0 ? process.argv[fileFlag + 1] : "";
  const expectFail = process.argv.includes("--expect-fail");
  const locations = loadLocations();
  const configs = file ? [normalizeIntake(readData(file))] : loadTenants();
  let failed = 0;
  for (const config of configs) {
    const errors = gateErrors(config, locations);
    if (errors.length) {
      failed += 1;
      printErrors(config.slug || file || "tenant", errors);
    } else {
      console.log(`${config.slug}: ok`);
    }
  }
  if (expectFail) process.exit(failed ? 0 : 1);
  process.exit(failed ? 1 : 0);
}

export { readFileSync };
