import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocation, normalizeIntake } from "./load.mjs";

export { loadLocation };

export const LOGO_SLOT = 260;

const CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "site.css"), "utf8");

const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY_SHORT = { Monday: "Mon", Tuesday: "Tue", Wednesday: "Wed", Thursday: "Thu", Friday: "Fri", Saturday: "Sat", Sunday: "Sun" };

export function suiteText(site) {
  const suite = String(site && site.suite != null ? site.suite : "").trim();
  if (!suite || /^none$/i.test(suite)) return "";
  return `Suite ${suite}`;
}

export function addressLine(site) {
  const loc = site && site.location;
  if (!loc || !loc.street) throw new Error("Missing location");
  const suite = suiteText(site);
  const street = suite ? `${loc.street}, ${suite}` : loc.street;
  return `${street}, ${loc.city}, ${loc.region} ${loc.postal}`;
}

export function locationLine(site) {
  const loc = site && site.location;
  if (!loc || !loc.name) throw new Error("Missing location");
  return `Inside ${loc.name}, ${addressLine(site)}`;
}

export function groupHours(hours) {
  const by = new Map((hours || []).filter((row) => row && row.day).map((row) => [row.day, row]));
  const groups = [];
  for (const day of DAY_ORDER) {
    const row = by.get(day);
    if (!row) continue;
    const opens = String(row.opens || "");
    const closes = String(row.closes || "");
    const key = opens && closes ? `${opens}|${closes}` : "closed";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.days.push(day);
    else groups.push({ key, days: [day], opens, closes });
  }
  return groups.map((group) => {
    const start = DAY_SHORT[group.days[0]] || group.days[0];
    const end = DAY_SHORT[group.days[group.days.length - 1]] || group.days[group.days.length - 1];
    const label = group.days.length > 1 ? `${start}\u2013${end}` : start;
    const span = group.opens && group.closes ? `${shortClock(group.opens)}\u2013${shortClock(group.closes)}` : "Closed";
    return { days: group.days, label, hours: span };
  });
}

function ogImage(site, depth) {
  const path = `${depth}assets/og.png`;
  return site.mode === "standalone" ? `${site.origin}/assets/og.png` : path;
}

function placeQuery(site) {
  const loc = site.location || {};
  return [loc.name, loc.street, loc.city, loc.region, loc.postal].filter(Boolean).join(", ");
}

function mapsLink(site) {
  const loc = site.location || {};
  if (loc.map) return String(loc.map);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery(site))}`;
}

function directionsLink(site) {
  const loc = site.location || {};
  const place = loc.googlePlaceId ? `&destination_place_id=${encodeURIComponent(loc.googlePlaceId)}` : "";
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(placeQuery(site))}${place}`;
}

function embedLink(site) {
  return `https://www.google.com/maps?q=${encodeURIComponent(placeQuery(site))}&output=embed`;
}

function pinLabel(site) {
  const loc = site.location || {};
  const short = String(loc.shortName || loc.name || "").trim();
  const suite = suiteText(site);
  if (short && suite) return `${short} · ${suite}`;
  return short || suite;
}

function channel(hex, index) {
  const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function contrastRatio(a, b) {
  const lum = (hex) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  const left = lum(a);
  const right = lum(b);
  const [hi, lo] = left > right ? [left, right] : [right, left];
  return (hi + 0.05) / (lo + 0.05);
}

function safeColors(colors) {
  const next = { ...colors };
  if (!next || contrastRatio(next.ink, next.bg) < 4.5) {
    next.ink = "#1B1916";
    next.bg = "#F4EFE8";
  }
  if (!next.accent || contrastRatio(next.accent, next.accentInk) < 4.5) {
    next.accent = "#6E2F2A";
    next.accentInk = "#FFF8F4";
  }
  return next;
}

export function buildSite(config, mode) {
  const site = normalize(normalizeIntake(config), mode);
  const files = {
    "assets/site.css": cssFor(site),
    "assets/favicon.svg": favicon(site),
    "manifest.webmanifest": manifest(site),
    "robots.txt": robots(site),
    "sitemap.xml": sitemap(site),
    "llms.txt": llms(site),
    "index.html": page(site, { kind: "home" }),
  };
  const redirects = [];
  for (const kind of ["gallery", "services", "faq", "location"]) {
    if (!sectionReady(site, kind)) continue;
    files[`${kind}/index.html`] = redirectPage(site, kind);
    const anchor = sectionAnchor(kind);
    redirects.push(`/${kind} /#${anchor} 301`, `/${kind}/ /#${anchor} 301`);
  }
  if (redirects.length) files["_redirects"] = `${redirects.join("\n")}\n`;
  for (const service of site.services) {
    if (service.placeholder) continue;
    files[`services/${service.slug}/index.html`] = page(site, { kind: "service", service });
  }
  const copies = {};
  if (site.icon) copies["assets/apple-touch-icon.png"] = site.icon;
  if (site.logo && site.logo.src) {
    for (const key of ["src", "webp", "avif"]) {
      if (site.logo[key]) copies[`assets/${site.logo[key]}`] = site.logo[key];
    }
  }
  for (const photo of site.slides || []) remember(copies, photo);
  for (const photo of [site.hero, site.beforeAfter.before, site.beforeAfter.after, ...site.services.map((service) => service.image)]) {
    remember(copies, photo);
  }
  const packed = { files, copies };
  assertClean(site, packed);
  return packed;
}

function normalize(config, mode) {
  if (mode !== "preview" && mode !== "standalone") throw new Error("Unknown build mode");
  const slug = mustSlug(config.slug, "slug");
  const bookingSlug = mustSlug(config.bookingSlug, "bookingSlug");
  const domain = String(config.domain || "");
  if (!/^[a-z0-9.-]+$/.test(domain)) throw new Error("Bad domain");
  const services = (config.services || []).map((service) => ({
    slug: mustSlug(service.slug, "service"),
    name: required(service.name, "service name"),
    durationMin: Number(service.durationMin),
    price: service.price == null || service.price === "" ? null : Number(service.price),
    includes: String(service.includes || service.description || ""),
    placeholder: service.placeholder === true,
    image: imageOf(service.image),
  }));
  const bookPath = `/book/${bookingSlug}`;
  const location = config.location && config.location.street
    ? config.location
    : loadLocation(required(config.locationId, "location id"));
  const bookingOrigin = String(location.site || "").replace(/\/$/, "");
  return {
    ...config,
    slug,
    bookingSlug,
    domain,
    origin: `https://${domain}`,
    showPrices: config.showPrices === true,
    services,
    mode,
    noindex: mode === "preview" || config.demo === true,
    bookBase: mode === "standalone" ? `${bookingOrigin}${bookPath}` : bookPath,
    apiOrigin: mode === "standalone" ? bookingOrigin : "",
    hours: config.hours || [],
    languages: config.languages || [],
    spokenLanguages: config.spokenLanguages || config.languages || [],
    location,
    payments: config.payments || [],
    socials: config.socials || {},
    reviews: config.reviewsReal ? (config.reviews || []) : [],
    goals: (config.goals || []).filter((goal) => goal && goal.service && goal.label).map((goal) => ({
      label: String(goal.label),
      service: mustSlug(goal.service, "goal"),
    })),
    instagramPosts: (config.instagramPosts || []).filter((post) => post && safeHttp(post.src)).slice(0, 6).map((post) => ({
      src: safeHttp(post.src),
      href: safeHttp(post.href) || safeHttp(config.socials && config.socials.instagram) || "",
      alt: String(post.alt || config.businessName || "Photo"),
    })),
    firstVisit: String(config.firstVisit || "").trim(),
    firstVisitConfirmed: config.firstVisitConfirmed === true,
    privateSuite: config.privateSuite === true,
    licensed: config.licensed === true,
    heroService: mustSlug(config.heroService || (services[0] && services[0].slug) || "visit", "hero service"),
    hero: imageOf(config.hero),
    beforeAfter: {
      before: imageOf(config.beforeAfter && config.beforeAfter.before),
      after: imageOf(config.beforeAfter && config.beforeAfter.after),
    },
    slides: (config.slides || []).map(imageOf).filter(Boolean),
    gallery: (config.gallery || []).map(imageOf).filter(Boolean),
    faq: config.faq || [],
    beforeFirstVisit: String(config.beforeFirstVisit || "").trim(),
    changeCancel: String(config.changeCancel || "").trim(),
    photos: config.photos || {},
    colors: safeColors(config.colors),
    fonts: config.fonts,
    logo: config.logo,
    layout: config.layout === "studio" ? "studio" : "editorial",
    line: String(config.line || ""),
    parking: String(config.parking || "").trim(),
    reviewUrl: safeHttp(config.reviewUrl),
  };
}

function sectionReady(site, kind) {
  if (kind === "gallery") return hasGallery(site);
  if (kind === "work") return hasGallery(site) || Boolean(visitorText(site.bio) || visitorText(site.line));
  if (kind === "services") return site.services.length > 0;
  if (kind === "faq") return realFaq(site).length > 0;
  if (kind === "location") return true;
  if (kind === "about") return Boolean(about(site));
  return false;
}

function hasGallery(site) {
  const pair = site.beforeAfter || {};
  return Boolean(site.hero || (pair.before && pair.after));
}

function page(site, view) {
  const kind = view.kind;
  const service = view.service;
  const depth = kind === "home" ? "" : kind === "service" ? "../../" : "../";
  const path = kind === "home" ? "" : kind === "service" ? `services/${service.slug}/` : `${kind}/`;
  const place = `${site.location.city}, ${site.location.region}`;
  const title = kind === "home"
    ? `${site.proName} | ${site.businessName} | ${place}`
    : kind === "service"
      ? `${service.name} | ${site.businessName} | ${place}`
      : `${labelFor(kind)} | ${site.businessName} | ${place}`;
  const description = metaDescription(site, kind, service);
  const canonical = site.origin + "/" + path;
  const body = kind === "home" ? homeBody(site) : serviceBody(site, service);
  const ld = kind === "service" ? serviceLd(site, service, canonical) : pageLd(site, kind, canonical, title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${site.noindex ? '<meta name="robots" content="noindex, nofollow">' : '<meta name="robots" content="index, follow">'}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.businessName)}">
${kind === "home" ? `<meta property="og:image" content="${esc(ogImage(site, depth))}">\n<meta name="twitter:image" content="${esc(ogImage(site, depth))}">\n` : ""}${kind === "home" ? heroPreload(site, depth) : ""}<meta name="twitter:card" content="${kind === "home" ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="theme-color" content="${esc(site.colors.accent)}">
<link rel="icon" href="${depth}assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${depth}assets/apple-touch-icon.png">
<link rel="manifest" href="${depth}manifest.webmanifest">
<style>${cssFor(site).replace(/<\/style/gi, "<\\/style")}</style>
<script>document.documentElement.classList.add("js")</script>
</head>
<body class="layout-${site.layout}" data-book="${esc(site.bookingSlug)}"${hoursAttr(site)}>
${site.demo ? `<p class="demo-flag">Demo site. ${esc(site.businessName)} is made up.</p>` : ""}
<a class="skip" href="#main">Skip to content</a>
${topBar(site, depth)}
<main id="main">
<div class="wrap">
${body}
<p class="sr-only">${esc(locationLine(site))}.</p>
</div>
</main>
${bookBar(site)}
${slotsScript(site)}
<script type="application/ld+json">
${JSON.stringify(ld).replace(/</g, "\\u003c")}
</script>
</body>
</html>
`;
}

function labelFor(kind) {
  return { work: "Portfolio", gallery: "Portfolio", portfolio: "Portfolio", services: "Services", faq: "FAQ", location: "Location", about: "About" }[kind] || kind;
}

function sectionAnchor(kind) {
  if (kind === "gallery" || kind === "work") return "portfolio";
  return kind;
}

function metaDescription(site, kind, service) {
  const where = locationLine(site);
  if (kind === "home") return `${site.line} ${where}.`;
  if (kind === "service") return `${service.name} with ${site.proName} takes ${service.durationMin} minutes. ${service.includes} ${where}.`;
  if (kind === "gallery") return `Photos for ${site.businessName}. ${where}.`;
  if (kind === "services") return `Services with ${site.proName} at ${site.businessName}. ${where}.`;
  if (kind === "faq") return `Questions before you book with ${site.proName}. ${where}.`;
  return `${where}.`;
}

function menuItems(site) {
  return ["work", "services", "location", "faq"]
    .filter((id) => sectionReady(site, id))
    .map((id) => (id === "work" ? { id: "portfolio", label: "Portfolio" } : { id, label: labelFor(id) }));
}

function menuHref(depth, item) {
  return `${depth || "./"}#${item.id}`;
}

function redirectPage(site, kind) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(site.origin)}/#${sectionAnchor(kind)}">
<meta http-equiv="refresh" content="0; url=../#${sectionAnchor(kind)}">
<title>${esc(labelFor(kind))} | ${esc(site.businessName)}</title>
</head>
<body>
<p class="sr-only">${esc(locationLine(site))}.</p>
<p><a href="../#${kind}">${esc(labelFor(kind))}</a></p>
</body>
</html>
`;
}

function menuIcon() {
  return `<span class="burger" aria-hidden="true"></span>`;
}

function statusSlot() {
  return `<p class="status-slot"><span data-open-status></span></p>`;
}

function confirmedHours(site) {
  return (site.hours || []).some((row) => row && row.day && row.opens && row.closes);
}

function hoursAttr(site) {
  if (!confirmedHours(site)) return "";
  const rows = site.hours.map((row) => ({
    day: String(row.day || ""),
    opens: String(row.opens || ""),
    closes: String(row.closes || ""),
  }));
  return ` data-hours="${esc(JSON.stringify(rows))}"`;
}

function logoDensity(pixels, cssPx) {
  const value = Number(pixels) / cssPx;
  if (!Number.isFinite(value) || value <= 0) return "1x";
  const nearest = Math.round(value);
  if (Math.abs(value - nearest) < 0.06) return `${nearest}x`;
  return `${Math.round(value * 100) / 100}x`;
}

function logoSource(file, depth, type, mobile, desktop) {
  if (!file) return "";
  const url = `${depth}assets/${esc(file)}`;
  return `<source media="(min-width: 1024px)" type="${type}" srcset="${url} ${desktop}"><source type="${type}" srcset="${url} ${mobile}">`;
}

function logoPicture(site, depth) {
  const logo = site.logo;
  if (!logo || !logo.src || logo.fits === false) return "";
  const height = 40;
  const width = Math.round(height * Number(logo.width) / Number(logo.height));
  if (!Number.isFinite(width) || width > LOGO_SLOT) return "";
  const mobile = logoDensity(logo.height, 40);
  const desktop = logoDensity(logo.height, 48);
  const avif = logoSource(logo.avif, depth, "image/avif", mobile, desktop);
  const webp = logoSource(logo.webp, depth, "image/webp", mobile, desktop);
  const png = `${depth}assets/${esc(logo.src)}`;
  return `<picture class="topbar-logo">${avif}${webp}<img src="${png}" srcset="${png} ${mobile}" width="${width}" height="${height}" alt="${esc(site.businessName)}" decoding="async"></picture>`;
}

function topBar(site, depth) {
  const logo = logoPicture(site, depth);
  const links = menuItems(site).map((item) => `<a href="${esc(menuHref(depth, item))}">${esc(item.label)}</a>`).join("");
  const status = confirmedHours(site) ? statusSlot() : "";
  const service = site.services.find((item) => item.slug === site.heroService) || site.services[0];
  const book = service ? bookTag(site, service, "topbar", "btn btn-solid topbar-book") : "";
  return `<header class="topbar">
  <div class="topbar-inner">
    <a class="topbar-brand" href="${depth || "./"}">${logo || `<span class="topbar-name">${esc(site.businessName)}</span>`}</a>
    <nav class="topnav" aria-label="Pages">${links}</nav>
    <div class="topbar-tools">
      ${book}
      <div class="sitemenu">
        <button type="button" class="menu-btn" aria-label="Menu" aria-expanded="false" aria-controls="site-menu">${menuIcon()}</button>
        <details class="menu-fallback">
          <summary class="menu-summary" aria-label="Menu">${menuIcon()}</summary>
          <nav id="site-menu" class="menu-panel" aria-label="Pages">${status}${links}</nav>
        </details>
      </div>
    </div>
  </div>
</header>
<div class="scrollmark" aria-hidden="true"></div>`;
}

function homeBody(site) {
  return `<div id="portfolio"><span id="gallery" class="anchor-alias"></span><span id="work" class="anchor-alias"></span>${hero(site)}
${about(site)}</div>
${servicesBody(site, "")}
${location(site)}
${faqBlock(site)}
<p class="sr-only" id="quick-facts">${esc(quickFacts(site))}</p>`;
}

function serviceBody(site, service) {
  return `<header>
  <h1>${esc(service.name)}</h1>
  <p>${esc(service.includes)}</p>
  <p>${esc(String(service.durationMin))} minutes. ${esc(locationLine(site))}.</p>
  ${service.placeholder ? `<p class="note">Placeholder. ${esc(site.proName)} has not confirmed this visit yet.</p>` : ""}
  <p>${bookTag(site, service, "card", "btn btn-solid")}</p>
</header>`;
}

function heroPreload(site, depth) {
  if (!site.hero) return "";
  const sizes = "(min-width: 1024px) 680px, 92vw";
  const avif = (site.hero.sources || []).filter((item) => item.type === "image/avif");
  if (avif.length) {
    const set = avif.map((item) => `${depth}assets/${item.src} ${item.w}w`).join(", ");
    return `<link rel="preload" as="image" type="image/avif" imagesrcset="${esc(set)}" imagesizes="${sizes}" fetchpriority="high">\n`;
  }
  const href = String(site.hero.src).replace(/\.webp$/, ".avif");
  return `<link rel="preload" as="image" href="${depth}assets/${esc(href)}" type="image/avif" fetchpriority="high">\n`;
}

function hero(site) {
  const trust = [
    site.privateSuite ? `Private suite at ${site.location.name}.` : "",
    site.licensed ? "Licensed pro." : "",
  ].filter(Boolean).join(" ");
  const intro = String(site.tagline || "").trim() || site.line || site.bio;
  const listed = site.slides && site.slides.length ? site.slides : null;
  const slides = [];
  if (listed) {
    listed.forEach((photo, index) => slides.push({ photo, id: index === 0 ? "ba-hero" : `ba-slide-${index}`, caption: "", label: "Photo" }));
  } else {
    if (site.hero) slides.push({ photo: site.hero, id: "ba-hero", caption: "", label: "Photo" });
    const pair = site.beforeAfter || {};
    if (pair.before) slides.push({ photo: pair.before, id: "ba-before", caption: pair.before.example ? "" : "Before", label: pair.before.example ? "Photo" : "Before" });
    if (pair.after) slides.push({ photo: pair.after, id: "ba-after", caption: pair.after.example ? "" : "After", label: pair.after.example ? "Photo" : "After" });
  }
  const sizes = "(min-width: 1024px) 680px, 92vw";
  const figures = slides.map((slide, index) => `<figure class="ba-slide shot" id="${slide.id}">${frame(slide.photo, "", index === 0, false, sizes, site)}${slide.caption ? `<figcaption class="slide-cap">${esc(slide.caption)}</figcaption>` : ""}</figure>`).join("");
  const dots = slides.map((slide, index) => `<a href="#${slide.id}" aria-label="${esc(slide.label)}"${index === 0 ? ' aria-current="true"' : ""}></a>`).join("");
  const toggle = slides.length > 1
    ? `<button type="button" class="slide-toggle" aria-pressed="true" aria-label="Pause slides"><span aria-hidden="true">❚❚</span></button>`
    : "";
  const track = figures
    ? `<div class="ba-viewport"><div class="ba-track" tabindex="0" aria-label="Portfolio">${figures}</div></div><div class="ba-dots">${dots}${toggle}</div>`
    : "";
  const status = confirmedHours(site) ? `<p class="status-slot hero-status"><span data-open-status></span></p>` : "";
  const service = site.services.find((item) => item.slug === site.heroService) || site.services[0];
  const book = service ? `<p class="hero-book">${bookTag(site, service, "other", "btn btn-solid")}</p>` : "";
  return `<section class="hero">
  <div class="hero-media">${track}</div>
  <div class="hero-copy">
  <h1>${esc(site.proName)}</h1>
  <p class="hero-line">${esc(intro)}</p>
  ${status}
  ${trust ? `<p class="trust">${esc(trust)}</p>` : ""}
  ${book}
  </div>
</section>`;
}

function factsCard(site) {
  const service = site.services.find((item) => item.slug === site.heroService) || site.services[0];
  const languages = (site.spokenLanguages || []).map((lang) => String(lang || "").trim()).filter(Boolean);
  const suite = suiteText(site);
  const bits = [];
  if (confirmedHours(site)) {
    bits.push(`<p class="facts-status"><span class="dot" aria-hidden="true"></span><span data-place-status></span></p>`);
  }
  if (suite && site.location && site.location.name) {
    bits.push(`<p class="facts-suite">${esc(`Inside ${site.location.name}, ${suite}`)}</p>`);
  }
  if (languages.length) bits.push(`<p class="facts-lang">${esc(languages.join(" and "))}.</p>`);
  if (service) {
    bits.push(`<p class="facts-book">${bookTag(site, service, "other", "btn btn-solid")}</p>`);
  }
  if (!bits.length) return "";
  return `<aside class="facts-card">${bits.join("")}</aside>`;
}

function about(site) {
  const bio = visitorText(site.bio) || visitorText(site.line);
  if (!bio) return "";
  const parts = [`<p>${esc(bio)}</p>`];
  const languages = (site.spokenLanguages || []).map((lang) => String(lang || "").trim()).filter(Boolean);
  const already = languages.length && languages.every((lang) => bio.toLowerCase().includes(lang.toLowerCase()));
  if (languages.length && !already) parts.push(`<p>${esc(languages.join(" and "))}.</p>`);
  return `<section id="about"><h2>${esc("About")}</h2><div class="about-layout"><div class="about-copy">${parts.join("")}</div>${factsCard(site)}</div></section>`;
}

function servicesBody(site, depth) {
  const rows = menu(site, Boolean(site.apiOrigin), depth);
  if (!rows) return "";
  return `<section id="services"><h2>${esc("Services")}</h2>${picker(site)}${rows}</section>`;
}

function work(site) {
  if (site.instagramPosts.length) {
    const shots = site.instagramPosts.map((post) => `<a href="${esc(post.href || site.socials.instagram || "#")}">
      <img src="${esc(post.src)}" alt="${esc(post.alt)}" width="160" height="160" loading="lazy" decoding="async">
    </a>`).join("");
    return `<section><h2>Portfolio</h2><div class="iggrid">${shots}</div></section>`;
  }
  const caption = site.demo ? "Demo placeholder. Not a client photo." : "Photos coming soon";
  const pairs = [0, 1].map(() => `<figure class="pair">
    <div class="pair-row"><div class="slot">Before<br>${esc(caption)}</div><div class="slot">After<br>${esc(caption)}</div></div>
    <figcaption>${esc(caption)}</figcaption>
  </figure>`).join("");
  return `<section><h2>Portfolio</h2><div class="pairs">${pairs}</div></section>`;
}

function reviews(site) {
  if (!site.reviews.length) return "";
  const total = site.reviews.reduce((sum, review) => sum + Number(review.stars || 0), 0);
  const average = (total / site.reviews.length).toFixed(1);
  const cards = site.reviews.map((review) => `<article><h3>${esc(review.name)}</h3><p>${esc(review.text)}</p></article>`).join("");
  const link = site.reviewUrl ? `<p><a href="${esc(site.reviewUrl)}">Leave a review</a></p>` : "";
  return `<section class="reviews"><h2>Reviews</h2><p class="stars">${esc(average)} out of 5</p>${cards}${link}</section>`;
}

function picker(site) {
  const goals = site.goals.filter((goal) => site.services.some((service) => service.slug === goal.service));
  if (!goals.length) return "";
  const links = goals.map((goal) => `<a href="#${esc(goal.service)}">${esc(goal.label)}</a>`).join("");
  return `<p class="ask">${esc("What do you want?")}</p><nav class="picker" aria-label="Choose a service">${links}</nav>`;
}

function who(site) {
  const photo = site.photos.face
    ? `<img src="assets/face.webp" width="${Number(site.photos.faceWidth) || 100}" height="${Number(site.photos.faceHeight) || 128}" alt="${esc(site.photos.alt || site.proName)}" decoding="async" fetchpriority="high">`
    : flower(site.colors);
  return `<section class="who">
    <div class="face">${photo}</div>
    <p>${esc(site.line || site.bio)}</p>
  </section>`;
}

function menu(site, withNext, depth) {
  const rows = site.services.map((service) => {
    const price = site.showPrices && service.price != null ? ` · ${money(service.price)}` : "";
    const next = withNext ? `<div class="slots" data-next="${esc(service.slug)}"></div>` : "";
    const includes = visitorText(service.includes);
    const draft = draftCopy(site, service);
    const visit = service.slug === "new-client-consult" && site.firstVisitConfirmed && site.firstVisit
      ? `<p class="note">${esc(site.firstVisit)}</p>`
      : "";
    return `<article class="svc" id="${esc(service.slug)}">
      ${service.image ? `<div class="svc-photo">${frame(service.image, depth || "", false, true)}</div>` : ""}
      <h3>${esc(service.name)}</h3>
      <p class="meta">${esc(String(service.durationMin))} min${price}</p>
      ${includes ? `<p>${esc(includes)}</p>` : ""}
      ${visit}
      ${draft ? `<p class="note draft" hidden>${esc(draft)}</p>` : ""}
      ${bookTag(site, service, "card", "btn btn-solid book")}
      ${next}
    </article>`;
  }).join("");
  return rows ? `<div class="menu">${rows}</div>` : "";
}

function visitorText(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part && !unconfirmed(part))
    .join(" ");
}

function unconfirmed(text) {
  return /not confirmed|has not confirmed|not written yet/i.test(text);
}

function draftCopy(site, service) {
  const parts = [];
  if (service.placeholder) parts.push("Not confirmed yet.");
  String(service.includes || "")
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part && unconfirmed(part))
    .forEach((part) => parts.push(part));
  if (service.slug === "new-client-consult" && !site.firstVisitConfirmed) {
    parts.push(site.firstVisit || "First visit note is not written yet.");
  }
  return parts.join(" ");
}

function section(heading, inner) {
  if (!String(inner || "").trim()) return "";
  return `<section>${heading ? `<h2>${esc(heading)}</h2>` : ""}${inner}</section>`;
}

function hoursTable(site) {
  const rows = groupHours(site.hours).map((group) => {
    return `<tr data-days="${esc(group.days.join(" "))}"><th scope="row">${esc(group.label)}</th><td>${esc(group.hours)}</td></tr>`;
  }).join("");
  return `<table class="hours" id="hours"><caption class="sr-only">Hours</caption><tbody>${rows}</tbody></table>`;
}

let bookingSlugSet;
function bookingCanChange(site) {
  if (!bookingSlugSet) {
    const text = readFileSync(new URL("../../booking/lib/tenant-seeds.js", import.meta.url), "utf8");
    bookingSlugSet = new Set([...text.matchAll(/^\s*slug:\s*"([^"]+)"/gm)].map((match) => match[1]));
  }
  return bookingSlugSet.has(site.bookingSlug || site.slug);
}

function speaksSpanish(site) {
  return (site.spokenLanguages || []).some((lang) => /spanish|español|espanol/i.test(String(lang || "")));
}

function durationAnswer(site) {
  const rows = (site.services || []).filter((item) => item && item.durationMin > 0 && !item.placeholder);
  if (!rows.length) return "";
  return `Each service lists its time. ${rows.map((item) => `${item.name} is ${item.durationMin} minutes`).join(". ")}.`;
}

export function visitorFaq(site) {
  const items = [];
  const used = new Set();
  const parking = String((site.location && (site.location.parking || site.location.entryTip)) || site.parking || "").trim();
  function take(needle) {
    const hit = (site.faq || []).find((item) => item && !used.has(item) && String(item.q || "").toLowerCase().includes(needle));
    if (!hit) return "";
    const answer = String(hit.a || "").trim();
    if (!answer || unconfirmed(answer) || unconfirmed(hit.q)) return "";
    used.add(hit);
    return answer;
  }
  items.push({ q: "How do I book?", a: take("how do i book") || bookAnswer(site) });
  const plan = take("how long") || durationAnswer(site);
  if (plan) items.push({ q: "How long should I plan?", a: plan });
  if (speaksSpanish(site)) {
    const langs = (site.spokenLanguages || []).map((lang) => String(lang || "").trim()).filter(Boolean);
    items.push({ q: "Do you speak Spanish?", a: take("spanish") || `Yes. ${site.proName} speaks ${langs.join(" and ")}.` });
  }
  const prep = String(site.beforeFirstVisit || "").trim();
  if (prep && !unconfirmed(prep)) items.push({ q: "What should I do before my first visit?", a: prep });
  if (bookingCanChange(site)) {
    const custom = String(site.changeCancel || "").trim();
    const answer = custom && !unconfirmed(custom) ? custom : (take("change or cancel") || take("cancel") || "Use the link in your confirmation. The booking page shows the cutoff for that visit.");
    items.push({ q: "How do I change or cancel?", a: answer });
  }
  const suite = suiteText(site);
  if (items.length < 5 && site.privateSuite && suite && site.location && site.location.name) {
    items.push({ q: "Is it a private suite?", a: `Yes. Inside ${site.location.name}, ${suite}.` });
  }
  if (items.length < 5 && parking && !unconfirmed(parking)) items.push({ q: "Where do I park?", a: parking });
  for (const item of site.faq || []) {
    if (items.length >= 5) break;
    if (!item || used.has(item)) continue;
    const q = String(item.q || "").trim();
    const a = String(item.a || "").trim();
    if (!q || !a || unconfirmed(q) || unconfirmed(a)) continue;
    if (/where do i go/i.test(q)) continue;
    if (/where do i park/i.test(q) && !parking) continue;
    used.add(item);
    items.push({ q, a });
  }
  return items.slice(0, 5);
}

function realFaq(site) {
  return visitorFaq(site);
}

function faqBlock(site) {
  const items = realFaq(site)
    .filter((item) => String(item.q).trim().toLowerCase() !== "where do i go?")
    .map((item) => `<div class="faq-item"><h3 class="faq-q">${esc(item.q)}</h3><p>${esc(item.a)}</p></div>`)
    .join("");
  if (!items) return "";
  return `<section id="faq"><h2>${esc("FAQ")}</h2><div class="faq-list">${items}</div></section>`;
}

function addressParts(site) {
  const loc = site.location;
  const suite = suiteText(site);
  return {
    street: suite ? `${loc.street}, ${suite}` : loc.street,
    city: `${loc.city}, ${loc.region} ${loc.postal}`,
  };
}

function mapCard(site) {
  const label = pinLabel(site);
  const title = `Map of ${site.location.name}`;
  const src = embedLink(site);
  return `<div class="map-card">
  ${label ? `<p class="map-label">${esc(label)}</p>` : ""}
  <div class="map-slot" data-map-embed="${esc(src)}" data-map-title="${esc(title)}">
    <noscript><iframe src="${esc(src)}" title="${esc(title)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></noscript>
  </div>
  <div class="map-actions">
    <a class="btn btn-solid" data-track="directions" href="${directionsLink(site)}">${esc("Directions")}</a>
    <a class="btn btn-ghost" data-track="call" href="tel:${esc(site.phoneTel)}">${esc("Call")}</a>
  </div>
</div>`;
}

function location(site) {
  const tip = String(site.entryTip || (site.location && site.location.entryTip) || "").trim();
  const loc = site.location;
  const lines = addressParts(site);
  const service = site.services.find((item) => item.slug === site.heroService) || site.services[0];
  const book = service
    ? bookTag(site, service, "next", "book-next", " data-book-next hidden")
    : "";
  const status = confirmedHours(site)
    ? `<p class="loc-status"><span class="dot" aria-hidden="true"></span><span data-place-status></span>${book}</p>`
    : "";
  return `<section id="location" class="where">
  <h2>${esc("Location")}</h2>
  <div class="where-layout">
    <div class="where-main">
      ${status}
      <p class="trust-mark">${esc(`Inside ${loc.name}`)}</p>
      <a class="addr" data-track="directions" href="${mapsLink(site)}">
        <span>${esc(lines.street)}</span>
        <span>${esc(lines.city)}</span>
      </a>
      ${tip ? `<p class="entry-tip">${esc(tip)}</p>` : ""}
      ${hoursTable(site)}
      <div class="loc-actions" id="directions">
        <a class="btn btn-solid" data-track="directions" href="${directionsLink(site)}">${esc("Directions")}</a>
        <a class="btn btn-ghost" data-track="call" href="tel:${esc(site.phoneTel)}">${esc("Call")}</a>
      </div>
    </div>
    ${mapCard(site)}
  </div>
</section>`;
}

function icon(path) {
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
}

function bookBar(site) {
  const service = site.services.find((item) => item.slug === site.heroService) || site.services[0];
  const handle = String(site.socials.instagram || "").split("/").filter(Boolean).pop() || "";
  const ig = site.socials.instagram
    ? `<a class="dock-link" data-track="instagram" data-ig="${esc(handle.replace(/^@/, ""))}" href="${esc(site.socials.instagram)}">${icon('<path fill="currentColor" d="M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5zm8 1.8H8A2.7 2.7 0 0 0 5.3 8v8A2.7 2.7 0 0 0 8 18.7h8A2.7 2.7 0 0 0 18.7 16V8A2.7 2.7 0 0 0 16 5.3zM12 8.2A3.8 3.8 0 1 1 8.2 12 3.8 3.8 0 0 1 12 8.2zm0 1.7a2.1 2.1 0 1 0 2.1 2.1A2.1 2.1 0 0 0 12 9.9zm4.4-2.6a1 1 0 1 1-1 1 1 1 0 0 1 1-1z"/>')}<span>${esc("Instagram")}</span></a>`
    : "";
  return `<nav class="bookbar" aria-label="Contact and booking">
  <a class="dock-link" data-track="call" href="tel:${esc(site.phoneTel)}">${icon('<path fill="currentColor" d="M6.6 3.8c.3-.3.8-.4 1.2-.2l2.1.9c.4.2.7.6.7 1.1l-.1 2.2c0 .4-.2.7-.6.9L8.7 10a12 12 0 0 0 5.3 5.3l.7-1.2c.2-.4.5-.6.9-.6l2.2-.1c.5 0 .9.3 1.1.7l.9 2.1c.2.4.1.9-.2 1.2l-1.3 1.3c-.3.3-.8.5-1.3.4C9.8 18.4 5.6 14.2 4.9 7.1c-.1-.5.1-1 .4-1.3z"/>')}<span>${esc("Call")}</span></a>
  <a class="dock-link" data-track="directions" href="${directionsLink(site)}">${icon('<path fill="currentColor" d="M12 2.8a6.2 6.2 0 0 0-6.2 6.2c0 4.6 6.2 12.2 6.2 12.2s6.2-7.6 6.2-12.2A6.2 6.2 0 0 0 12 2.8zm0 8.4a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z"/>')}<span>${esc("Directions")}</span></a>
  ${ig}
  ${bookTag(site, service, "bar", "btn btn-solid bar-book")}
</nav>`;
}

function bookLink(site, service) {
  const join = site.bookBase.includes("?") ? "&" : "?";
  return `${site.bookBase}${join}service=${service.slug}`;
}

// Tenant pages stay on the phone while Suite Book is hidden in production.
// Flip this and rebuild to point the buttons at /book/<slug> again.
const SUITE_BOOK_PUBLIC_LINKS = false;

function externalBookingUrl(site) {
  const raw = String(site.bookingUrl || site.booking_url || "").trim();
  return /^https?:\/\//i.test(raw) ? raw : "";
}

function callHref(site) {
  const tel = String(site.phoneTel || "").trim();
  if (!/^\+\d{11,15}$/.test(tel)) throw new Error(`Missing phone for ${site.slug || "tenant"}`);
  return `tel:${tel}`;
}

function bookControl(site, service, role) {
  const external = externalBookingUrl(site);
  if (external) {
    return { href: external, label: role === "card" ? "Book" : "Book Now", track: "book" };
  }
  if (SUITE_BOOK_PUBLIC_LINKS) {
    return { href: bookLink(site, service), label: role === "card" ? "Book" : "Book Now", track: "book" };
  }
  if (role === "topbar") return { href: callHref(site), label: "Book Now", track: "book" };
  return { href: callHref(site), label: "Call to book", track: "call" };
}

function bookAnswer(site) {
  if (externalBookingUrl(site) || SUITE_BOOK_PUBLIC_LINKS) return "Tap Book Now, pick a service, and choose a time.";
  return "Call to book. The phone number is on this page.";
}

function bookTag(site, service, role, className, extra = "") {
  const action = bookControl(site, service, role);
  return `<a class="${className}" data-track="${action.track}" href="${esc(action.href)}"${extra}>${esc(action.label)}</a>`;
}

export function placeStatus(date, hours) {
  const order = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const short = { Sunday: "Sun", Monday: "Mon", Tuesday: "Tue", Wednesday: "Wed", Thursday: "Thu", Friday: "Fri", Saturday: "Sat" };
  const by = {};
  for (const row of hours || []) if (row && row.day) by[row.day] = row;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type).value;
  const today = part("weekday");
  const now = Number(part("hour")) * 60 + Number(part("minute"));
  const mins = (value) => {
    if (!value) return null;
    const bits = String(value).split(":");
    return Number(bits[0]) * 60 + Number(bits[1] || 0);
  };
  const label = (value) => {
    const bits = String(value).split(":");
    const hour = Number(bits[0]);
    const minute = Number(bits[1] || 0);
    const suffix = hour >= 12 ? "PM" : "AM";
    const h12 = hour % 12 || 12;
    return minute ? `${h12}:${String(minute).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
  };
  const todayRow = by[today];
  const open = todayRow ? mins(todayRow.opens) : null;
  const close = todayRow ? mins(todayRow.closes) : null;
  if (open != null && close != null && now >= open && now < close) {
    return { short: "Open now", place: `Open now · until ${label(todayRow.closes)}`, state: "open", nextDay: "" };
  }
  const start = order.indexOf(today);
  if (start < 0) return null;
  for (let step = 0; step < 7; step += 1) {
    const name = order[(start + step) % 7];
    const row = by[name];
    const at = row ? mins(row.opens) : null;
    if (at == null) continue;
    if (step === 0 && now >= at) continue;
    const when = `${short[name]} ${label(row.opens)}`;
    return { short: `Opens ${when}`, place: `Closed · opens ${when}`, state: "closed", nextDay: short[name] };
  }
  return null;
}

function slotsScript(site) {
  const api = JSON.stringify(site.apiOrigin);
  return `<script>
(function(){
  var placeStatus = ${placeStatus.toString()};
  function openStatus(rows){ return placeStatus(new Date(), rows); }
  if (/[?&]draft=1(?:&|$)/.test(location.search)) {
    document.querySelectorAll(".draft").forEach(function(node){ node.hidden = false; });
  }
  var bar=document.querySelector(".topbar");
  var mark=document.querySelector(".scrollmark");
  document.documentElement.classList.add("js");
  var hoursRaw=document.body.getAttribute("data-hours");
  if(hoursRaw){
    var rows=JSON.parse(hoursRaw);
    var statusText=openStatus(rows);
    var parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"long"}).formatToParts(new Date());
    var today=(parts.find(function(item){ return item.type==="weekday"; })||{}).value||"";
    document.querySelectorAll(".hours tr[data-days]").forEach(function(row){
      var days=(row.getAttribute("data-days")||"").split(" ");
      if(days.indexOf(today)<0) return;
      row.classList.add("is-today");
      row.setAttribute("aria-current", "date");
    });
    if(statusText){
      document.querySelectorAll("[data-open-status]").forEach(function(node){
        node.setAttribute("data-en", statusText.short);
        node.textContent=statusText.short;
      });
      document.querySelectorAll("[data-place-status]").forEach(function(node){
        node.textContent=statusText.place;
        var line=node.parentElement;
        if(line) line.classList.add(statusText.state==="open"?"is-open":"is-closed");
      });
      document.querySelectorAll("[data-book-next]").forEach(function(link){
        if(statusText.state==="closed" && statusText.nextDay){
          link.hidden=false;
          link.textContent=${SUITE_BOOK_PUBLIC_LINKS ? '"Book for "+statusText.nextDay' : '"Call to book"'};
        }
      });
    }
  }
  function paintStatus(){
    document.querySelectorAll("[data-open-status]").forEach(function(node){
      var en=node.getAttribute("data-en");
      if(en) node.textContent=en;
    });
  }
  var menu=document.querySelector(".sitemenu");
  var menuBtn=menu&&menu.querySelector(".menu-btn");
  var menuNav=document.getElementById("site-menu");
  var menuDetails=menu&&menu.querySelector(".menu-fallback");
  function setMenu(open){
    if(!menuBtn) return;
    menu.classList.toggle("is-open", open);
    if(menuDetails) menuDetails.open=open;
    menuBtn.setAttribute("aria-expanded", open?"true":"false");
  }
  if(menu&&menuBtn){
    menuBtn.addEventListener("click", function(){
      setMenu(menuBtn.getAttribute("aria-expanded")!=="true");
    });
    document.addEventListener("click", function(event){
      if(!menu.contains(event.target)) setMenu(false);
    });
    document.addEventListener("keydown", function(event){
      if(event.key==="Escape" && menuBtn.getAttribute("aria-expanded")==="true"){
        setMenu(false);
        menuBtn.focus();
      }
    });
    if(menuNav) menuNav.addEventListener("click", function(event){
      if(event.target.closest("a")) setMenu(false);
    });
  }
  var mapSlot=document.querySelector(".map-slot");
  if(mapSlot){
    function mountMap(){
      if(mapSlot.querySelector("iframe")) return;
      var frame=document.createElement("iframe");
      frame.src=mapSlot.getAttribute("data-map-embed");
      frame.title=mapSlot.getAttribute("data-map-title")||"Map";
      frame.loading="lazy";
      frame.referrerPolicy="no-referrer-when-downgrade";
      frame.setAttribute("referrerpolicy","no-referrer-when-downgrade");
      mapSlot.replaceChildren(frame);
    }
    var mapSection=document.getElementById("location")||mapSlot;
    if("IntersectionObserver" in window){
      var mapWatch=new IntersectionObserver(function(entries){
        entries.forEach(function(entry){
          if(!entry.isIntersecting) return;
          mapWatch.disconnect();
          mountMap();
        });
      },{rootMargin:"300px 0px"});
      mapWatch.observe(mapSection);
    }else mountMap();
  }
  if((menuNav || document.querySelector(".topnav")) && "IntersectionObserver" in window){
    var sectionLinks=[].slice.call(document.querySelectorAll(".menu-panel a[href*='#'], .topnav a[href*='#']"));
    var sectionNodes=sectionLinks.map(function(link){
      var href=link.getAttribute("href")||"";
      var id=href.slice(href.indexOf("#")+1);
      return document.getElementById(id);
    }).filter(Boolean);
    var seenSections=new Set();
    if(sectionNodes.length){
      var spot=new IntersectionObserver(function(entries){
        entries.forEach(function(entry){
          if(entry.isIntersecting) seenSections.add(entry.target.id);
          else seenSections.delete(entry.target.id);
        });
        var active=sectionNodes.find(function(node){ return seenSections.has(node.id); })||null;
        sectionLinks.forEach(function(link){
          var href=link.getAttribute("href")||"";
          var id=href.slice(href.indexOf("#")+1);
          if(active && id===active.id) link.setAttribute("aria-current","page");
          else link.removeAttribute("aria-current");
        });
      }, {rootMargin:"-20% 0px -60% 0px", threshold:0});
      sectionNodes.forEach(function(node){ spot.observe(node); });
    }
  }
  var track=document.querySelector(".ba-track");
  if(track && "IntersectionObserver" in window){
    var slides=[].slice.call(track.querySelectorAll(".ba-slide"));
    var dots=[].slice.call(document.querySelectorAll(".ba-dots a"));
    var watch=new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if(!entry.isIntersecting) return;
        var index=slides.indexOf(entry.target);
        dots.forEach(function(dot, n){
          if(n===index) dot.setAttribute("aria-current","true");
          else dot.removeAttribute("aria-current");
        });
      });
    }, {root:track, threshold:0.6});
    slides.forEach(function(slide){ watch.observe(slide); });
    var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var toggle=document.querySelector(".slide-toggle");
    var hold={pointer:false,hover:false,focus:false,hidden:false,user:reduce};
    var timer=null;
    var idle=null;
    function blocked(){ return hold.pointer||hold.hover||hold.focus||hold.hidden||hold.user; }
    function warm(){
      var imgs=[].slice.call(track.querySelectorAll("img"));
      if(!imgs.length) return;
      var index=Math.round(track.scrollLeft/Math.max(track.clientWidth,1));
      var next=imgs[(index+1)%imgs.length];
      if(next){ var pre=new Image(); pre.src=next.currentSrc||next.src; }
    }
    function advance(){
      var width=track.clientWidth;
      var next=track.scrollLeft+width;
      if(next>=track.scrollWidth-4) track.scrollTo({left:0,behavior:"smooth"});
      else track.scrollTo({left:next,behavior:"smooth"});
      warm();
    }
    function arm(){
      clearInterval(timer);
      if(blocked()||slides.length<2) return;
      timer=setInterval(advance, 4000);
    }
    function resume(){
      clearTimeout(idle);
      idle=setTimeout(arm, 5000);
    }
    function setUser(on){
      hold.user=on;
      clearInterval(timer);
      if(toggle){
        toggle.setAttribute("aria-pressed", on?"false":"true");
        toggle.setAttribute("aria-label", on?"Play slides":"Pause slides");
        var mark=toggle.querySelector("span");
        if(mark) mark.textContent=on?"▶":"❚❚";
      }
      if(!on) arm();
    }
    if(toggle){
      if(reduce) setUser(true);
      toggle.addEventListener("click", function(){ setUser(!hold.user); });
    }
    track.addEventListener("pointerdown", function(){ hold.pointer=true; clearInterval(timer); });
    track.addEventListener("pointerup", function(){ hold.pointer=false; resume(); });
    track.addEventListener("pointercancel", function(){ hold.pointer=false; resume(); });
    if(window.matchMedia("(hover: hover)").matches){
      track.addEventListener("mouseenter", function(){ hold.hover=true; clearInterval(timer); });
      track.addEventListener("mouseleave", function(){ hold.hover=false; resume(); });
    }
    track.addEventListener("focusin", function(){ hold.focus=true; clearInterval(timer); });
    track.addEventListener("focusout", function(){ hold.focus=false; resume(); });
    document.addEventListener("visibilitychange", function(){
      hold.hidden=document.hidden;
      if(document.hidden) clearInterval(timer);
      else resume();
    });
    warm();
    if(!reduce) arm();
  }
  if(bar && mark && "IntersectionObserver" in window){
    new IntersectionObserver(function(entries){
      bar.classList.toggle("is-scrolled", !entries[0].isIntersecting);
    }).observe(mark);
  }
  document.addEventListener("click", function(event){
    var el=event.target.closest("[data-track]");
    if(!el) return;
    var detail={type:el.getAttribute("data-track"), path:location.pathname};
    window.dispatchEvent(new CustomEvent("tenant-event", {detail:detail}));
  });
  document.querySelectorAll("[data-ig]").forEach(function(link){
    link.addEventListener("click", function(event){
      if(!window.matchMedia("(pointer: coarse)").matches) return;
      var handle=link.getAttribute("data-ig");
      if(!handle) return;
      event.preventDefault();
      var web=link.href;
      var started=Date.now();
      window.location.href="instagram://user?username="+encodeURIComponent(handle);
      setTimeout(function(){ if(Date.now()-started<1500) window.location.href=web; }, 800);
    });
  });
  var slug=document.body.getAttribute("data-book");
  var api=${api};
  if(slug && api){
  var seen={};
  var now=Date.now();
  document.querySelectorAll("[data-next]").forEach(function(node){
    var id=node.getAttribute("data-next");
    if(!id || seen[id]) return;
    seen[id]=1;
    fetch(api+"/api/booking/t/"+encodeURIComponent(slug)+"/next?service="+encodeURIComponent(id))
      .then(function(r){return r.ok?r.json():null;})
      .then(function(data){
        var slots=((data&&data.slots)||[]).filter(function(slot){
          var start=Number(slot&&slot.start);
          return start>now && slot.label;
        });
        if(!slots.length) return;
        document.querySelectorAll("[data-next]").forEach(function(target){
          if(target.getAttribute("data-next")!==id) return;
          target.textContent="";
          slots.slice(0, 3).forEach(function(slot){
            var chip=document.createElement("span");
            chip.className="chip";
            chip.textContent=slot.label;
            target.appendChild(chip);
          });
        });
      }).catch(function(){});
  });
  }
})();
</script>`;
}

function pageLd(site, kind, canonical, title) {
  const graph = [];
  if (kind === "home") graph.push(businessNode(site));
  if (kind === "home") {
    graph.push({ "@type": "Person", name: site.proName, url: site.origin + "/", worksFor: { "@id": site.origin + "/#business" } });
  }
  graph.push({ "@type": "WebPage", url: canonical, name: title, isPartOf: site.origin + "/", about: { "@id": site.origin + "/#business" } });
  if (kind === "home" && realFaq(site).length) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: realFaq(site).map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

function serviceLd(site, service, canonical) {
  const offer = {
    "@type": "Offer",
    itemOffered: {
      "@type": "Service",
      name: service.name,
      description: service.includes,
      duration: `PT${service.durationMin}M`,
      provider: { "@id": site.origin + "/#business" },
    },
  };
  if (site.showPrices && service.price != null) {
    offer.price = String(service.price);
    offer.priceCurrency = "USD";
  }
  return {
    "@context": "https://schema.org",
    "@graph": [
      businessNode(site),
      {
        "@type": "WebPage",
        url: canonical,
        name: service.name,
        description: service.includes,
        about: offer.itemOffered,
      },
      offer,
    ],
  };
}

function postalAddress(site) {
  const loc = site.location;
  const suite = suiteText(site);
  const address = {
    "@type": "PostalAddress",
    streetAddress: suite ? `${loc.street}, ${suite}` : loc.street,
    addressLocality: loc.city,
    addressRegion: loc.region,
    postalCode: loc.postal,
    addressCountry: loc.country || "US",
  };
  if (suite) address.address2 = suite;
  return address;
}

function businessNode(site) {
  const sameAs = ["instagram", "tiktok", "facebook"].map((key) => site.socials[key]).filter(Boolean);
  const hours = site.hours.filter((row) => row.opens && row.closes).map((row) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: row.day,
    opens: row.opens,
    closes: row.closes,
  }));
  const node = {
    "@type": [site.schemaType, "BeautySalon", "LocalBusiness"],
    "@id": site.origin + "/#business",
    name: site.businessName,
    url: site.origin + "/",
    description: site.line || site.bio,
    telephone: site.phoneTel,
    email: site.email,
    address: postalAddress(site),
    geo: { "@type": "GeoCoordinates", latitude: site.location.lat, longitude: site.location.lng },
    openingHoursSpecification: hours,
    areaServed: (site.location.areas || []).map((name) => ({ "@type": "City", name })),
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Services",
      itemListElement: site.services.filter((service) => !service.placeholder).map((service) => {
        const offer = {
          "@type": "Offer",
          itemOffered: { "@type": "Service", name: service.name, description: service.includes },
        };
        if (site.showPrices && service.price != null) {
          offer.price = String(service.price);
          offer.priceCurrency = "USD";
        }
        return offer;
      }),
    },
    containedInPlace: {
      "@type": "HealthAndBeautyBusiness",
      name: site.location.name,
      url: site.location.site + "/",
      address: {
        "@type": "PostalAddress",
        streetAddress: site.location.street,
        addressLocality: site.location.city,
        addressRegion: site.location.region,
        postalCode: site.location.postal,
        addressCountry: "US",
      },
    },
  };
  if (sameAs.length) node.sameAs = sameAs;
  if (site.reviews.length && site.reviewsReal) {
    const total = site.reviews.reduce((sum, review) => sum + Number(review.stars || 0), 0);
    node.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: (total / site.reviews.length).toFixed(1),
      reviewCount: site.reviews.length,
    };
  }
  return node;
}

function quickFacts(site) {
  const services = site.services.filter((service) => !service.placeholder).map((service) => `${service.name} (${service.durationMin} min)`).join(", ");
  const how = SUITE_BOOK_PUBLIC_LINKS ? `Book at ${site.bookBase}` : `Call ${site.phone} to book`;
  return `${site.proName} runs ${site.businessName}. ${site.line} ${locationLine(site)}. Services: ${services}. Hours: ${hoursSentence(site.hours)}. ${how}. Phone ${site.phone}. Clients come from ${(site.location.areas || []).join(", ")}. The suite is in ${site.location.city}.`;
}

function hoursSentence(hours) {
  return hours.map((row) => (row.opens ? `${row.day} ${clock(row.opens)}–${clock(row.closes)}` : `${row.day} closed`)).join(", ");
}

function llms(site) {
  const services = site.services.map((service) => `- ${service.name} (${service.durationMin} min): ${site.origin}/services/${service.slug}/ — ${bookControl(site, service, "card").label} ${bookControl(site, service, "card").href}`).join("\n");
  const faqs = realFaq(site).map((item) => `Q: ${item.q}\nA: ${item.a}`).join("\n\n");
  return `# ${site.businessName}

> ${quickFacts(site)}

## Services
${services}

## Questions
${faqs}

## Contact
Phone: ${site.phone}
Instagram: ${site.socials.instagram || ""}
`;
}

function sitemap(site) {
  const urls = [`  <url><loc>${site.origin}/</loc></url>`]
    .concat(site.services.filter((service) => !service.placeholder).map((service) => `  <url><loc>${site.origin}/services/${service.slug}/</loc></url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

function robots(site) {
  return `User-agent: *\nAllow: /\nSitemap: ${site.origin}/sitemap.xml\n`;
}

function manifest(site) {
  return JSON.stringify({
    name: site.businessName,
    short_name: site.logo.lines?.[0] || site.businessName,
    start_url: "./",
    display: "standalone",
    background_color: site.colors.bg,
    theme_color: site.colors.accent,
    icons: [
      { src: "assets/favicon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "assets/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  }, null, 2);
}

function cssFor(site) {
  const color = site.colors;
  return `:root{
  --bg:${hex(color.bg)};--ink:${hex(color.ink)};--muted:${hex(color.muted)};
  --line:${hex(color.line)};--card:${hex(color.card)};--soft:${hex(color.soft)};
  --accent:${hex(color.accent)};--accent-ink:${hex(color.accentInk)};
  --bar:${hex(color.bar)};--bar-ink:${hex(color.barInk)};
  --display:${stack(site.fonts.display)};--body:${stack(site.fonts.body)};
  --space-1:0.25rem;--space-2:0.5rem;--space-3:0.75rem;--space-4:1rem;--space-5:1.5rem;
  --text-sm:0.85rem;--text-md:1.05rem;--text-lg:1.35rem;--tap:44px;
}
${CSS}`;
}

function favicon(site) {
  if (site.logo.type === "mark") return flower(site.colors);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${hex(site.colors.accent)}"/><path d="M22 8.2a9 9 0 1 0 .2 15.6" fill="none" stroke="${hex(site.colors.accentInk)}" stroke-width="3" stroke-linecap="round"/></svg>`;
}

function flower(colors) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Petal mark"><rect width="64" height="64" rx="8" fill="${hex(colors.accent)}"/><g fill="${hex(colors.accentInk)}"><ellipse cx="32" cy="16" rx="7" ry="10"/><ellipse cx="46" cy="28" rx="7" ry="10" transform="rotate(72 46 28)"/><ellipse cx="40" cy="46" rx="7" ry="10" transform="rotate(144 40 46)"/><ellipse cx="24" cy="46" rx="7" ry="10" transform="rotate(216 24 46)"/><ellipse cx="18" cy="28" rx="7" ry="10" transform="rotate(288 18 28)"/></g><circle cx="32" cy="33" r="5" fill="#E4C27A"/></svg>`;
}

function imageOf(photo) {
  if (!photo || !photo.src) return null;
  const listed = Array.isArray(photo.sources) ? photo.sources.filter((item) => item && item.src && item.w) : [];
  const base = listed.length ? listed : [{ src: photo.src, w: photo.width || 800 }];
  const sources = [];
  for (const item of base) {
    if (item.type) {
      sources.push({ src: String(item.src), w: Number(item.w), type: String(item.type) });
      continue;
    }
    if (String(item.src).endsWith(".webp")) {
      sources.push({ src: String(item.src).replace(/\.webp$/, ".avif"), w: Number(item.w), type: "image/avif" });
    }
    const type = String(item.src).endsWith(".avif")
      ? "image/avif"
      : (String(item.src).endsWith(".jpg") || String(item.src).endsWith(".jpeg") ? "image/jpeg" : "image/webp");
    sources.push({ src: String(item.src), w: Number(item.w), type });
  }
  return {
    src: String(photo.src),
    width: Number(photo.width) || 0,
    height: Number(photo.height) || 0,
    alt: String(photo.alt || "Example photo"),
    example: photo.example !== false,
    sources,
  };
}

function remember(copies, photo) {
  if (!photo) return;
  copies[`assets/${photo.src}`] = photo.src;
  for (const source of photo.sources) copies[`assets/${source.src}`] = source.src;
}

function srcsetAttr(photo, depth) {
  const items = photo.sources.length
    ? photo.sources
    : [{ src: photo.src, w: photo.width || 800 }];
  return items.map((item) => `${depth}assets/${item.src} ${item.w}w`).join(", ");
}

function frame(photo, depth, eager, compact, sizesOverride, site) {
  if (!photo) return "";
  const sizes = sizesOverride || (eager ? "(min-width: 800px) 420px, 92vw" : (compact ? "(min-width: 800px) 240px, 46vw" : "46vw"));
  const avif = photo.sources.filter((item) => item.type === "image/avif");
  const webp = photo.sources.filter((item) => item.type === "image/webp");
  const jpeg = photo.sources.filter((item) => item.type === "image/jpeg");
  const imgSet = jpeg.length ? jpeg : (webp.length ? webp : photo.sources.filter((item) => item.type !== "image/avif"));
  const imgSrc = jpeg.length ? jpeg[jpeg.length - 1].src : photo.src;
  const loading = eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"';
  const label = photo.example ? `<span class="ex${compact ? " ex-sm" : ""}">${site ? esc("Example photo") : esc("Example photo")}</span>` : "";
  const avifSource = avif.length ? `<source type="image/avif" srcset="${esc(srcsetAttr({ sources: avif, src: photo.src, width: photo.width }, depth))}" sizes="${sizes}">` : "";
  const webpSource = webp.length ? `<source type="image/webp" srcset="${esc(srcsetAttr({ sources: webp, src: photo.src, width: photo.width }, depth))}" sizes="${sizes}">` : "";
  return `<span class="frame">${label}<picture>${avifSource}${webpSource}<img src="${depth}assets/${esc(imgSrc)}" srcset="${esc(srcsetAttr({ sources: imgSet, src: photo.src, width: photo.width }, depth))}" sizes="${sizes}" width="${photo.width}" height="${photo.height}" alt="${esc(photo.alt)}"${loading}></picture></span>`;
}

function shortClock(value) {
  const [hourText, minuteText] = String(value).split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText || 0);
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 || 12;
  return minute ? `${h12}:${String(minute).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}

function clock(value) {
  const [hourText, minuteText] = String(value).split(":");
  const hour = Number(hourText);
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 || 12}:${minuteText} ${suffix}`;
}

function money(amount) {
  return String.fromCharCode(36) + String(amount);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
}

function hex(value) {
  const color = String(value || "");
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new Error("Bad color");
  return color;
}

function stack(value) {
  const text = String(value || "");
  if (!/^[A-Za-z0-9 ,"-]+$/.test(text)) throw new Error("Bad font stack");
  return text;
}

function mustSlug(value, label) {
  const slug = String(value || "");
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error("Bad " + label);
  return slug;
}

function required(value, label) {
  const text = String(value || "").trim();
  if (!text) throw new Error("Missing " + label);
  return text;
}

function safeHttp(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
  } catch { /* empty */ }
  return "";
}

function blockedPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length < 7) return null;
  const local = digits.slice(-7).split("").join("[\\s\\-().]*");
  return new RegExp(`${local}|${digits}`);
}

function assertClean(site, packed) {
  const text = Object.values(packed.files).join("\n");
  const blocked = blockedPhone(site.location && site.location.leasingPhone);
  if (blocked && blocked.test(text)) throw new Error(site.slug + " mentions the studio leasing phone");
  if (!site.showPrices && /\$\s*\d/.test(text)) throw new Error(site.slug + " printed a price while showPrices is off");
  const line = locationLine(site);
  for (const [name, file] of Object.entries(packed.files)) {
    if (!name.endsWith(".html")) continue;
    const escaped = line.replace(/ & /g, " &amp; ");
    if (!file.includes(escaped)) throw new Error(name + " is missing the location line");
  }
}
