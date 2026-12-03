import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const STUDIO = "Oh La La Salon & Studios";
const STREET = "4498 Ladson Rd";
const CITY = "Summerville";
const REGION = "SC";
const POSTAL = "29485";
const LAT = 32.958014;
const LNG = -80.15923;
const STUDIO_SITE = "https://ohlalasalonstudio.com";
const DIRECTIONS = "https://www.google.com/maps/search/?api=1&query=Oh+La+La+Salon+%26+Studios+4498+Ladson+Rd+Summerville+SC+29485";
const AREAS = ["Summerville", "Ladson", "North Charleston"];

const CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "site.css"), "utf8");

const UI_ES = {
  about: "Acerca de",
  gallery: "Galería",
  services: "Servicios",
  location: "Ubicación",
  faq: "Preguntas",
  book: "Reservar",
  bookNow: "Reservar ahora",
  call: "Llamar",
  directions: "Cómo llegar",
  instagram: "Instagram",
  map: "Mapa",
  example: "Foto de ejemplo",
  before: "Antes",
  after: "Después",
  photo: "Foto",
  ask: "¿Qué quieres?",
  open: "Abierto ahora",
  pause: "Pausar diapositivas",
  play: "Reproducir diapositivas",
  draft: "Traducción en revisión",
  closed: "Cerrado",
  Monday: "Lunes",
  Tuesday: "Martes",
  Wednesday: "Miércoles",
  Thursday: "Jueves",
  Friday: "Viernes",
  Saturday: "Sábado",
  Sunday: "Domingo",
};

export function loadLocation(id) {
  const file = join(HERE, "..", "locations", `${id}.json`);
  return JSON.parse(readFileSync(file, "utf8"));
}

export function locationLine(site) {
  const loc = site.location;
  if (!loc) return `Inside ${STUDIO}, ${STREET}, Suite ${site.suite || site}, ${CITY} ${REGION}`;
  return `Inside ${loc.name}, ${loc.street}, Suite ${site.suite}, ${loc.city} ${loc.region}`;
}

function ogImage(site, depth) {
  const path = `${depth}assets/og.png`;
  return site.mode === "standalone" ? `${site.origin}/assets/og.png` : path;
}

function mapsLink(site) {
  const loc = site.location;
  const query = `${loc.name} ${loc.street} ${loc.city} ${loc.region} ${loc.postal}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function translationOn(config, mode) {
  const langs = (config.languages || []).map((item) => String(item).toLowerCase());
  const es = config.i18n && config.i18n.es;
  if (!es || !langs.includes("english") || !langs.includes("spanish")) return false;
  if (es.status === "reviewed") return true;
  return es.status === "draft" && mode === "preview";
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

function tx(site, key, text) {
  if (!site.showEs) return esc(text);
  const es = site.esStrings[key];
  if (!es) return esc(text);
  return `<span data-i18n="${esc(key)}" data-en="${esc(text)}">${esc(text)}</span>`;
}

export function buildSite(config, mode) {
  const site = normalize(config, mode);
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
    redirects.push(`/${kind} /#${kind} 301`, `/${kind}/ /#${kind} 301`);
  }
  if (redirects.length) files["_redirects"] = `${redirects.join("\n")}\n`;
  for (const service of site.services) {
    if (service.placeholder) continue;
    files[`services/${service.slug}/index.html`] = page(site, { kind: "service", service });
  }
  const copies = {};
  if (site.icon) copies["assets/apple-touch-icon.png"] = site.icon;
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
  return {
    ...config,
    slug,
    bookingSlug,
    domain,
    origin: `https://${domain}`,
    showPrices: config.showPrices === true,
    services,
    mode,
    noindex: mode === "preview",
    bookBase: mode === "standalone" ? `${STUDIO_SITE}${bookPath}` : bookPath,
    apiOrigin: mode === "standalone" ? STUDIO_SITE : "",
    hours: config.hours || [],
    languages: config.languages || [],
    location: loadLocation(required(config.locationId, "location id")),
    showEs: translationOn(config, mode),
    esStrings: Object.assign({}, UI_ES, (config.i18n && config.i18n.es && config.i18n.es.strings) || {}),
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
    gallery: (config.gallery || []).map(imageOf).filter(Boolean),
    faq: (config.faq || []).slice(0, 4),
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
  const title = kind === "home"
    ? `${site.proName} | ${site.businessName} | ${CITY}, ${REGION}`
    : kind === "service"
      ? `${service.name} | ${site.businessName} | ${CITY}, ${REGION}`
      : `${labelFor(kind)} | ${site.businessName} | ${CITY}, ${REGION}`;
  const description = metaDescription(site, kind, service);
  const canonical = site.origin + "/" + path;
  const body = kind === "home" ? homeBody(site) : serviceBody(site, service);
  const ld = kind === "service" ? serviceLd(site, service, canonical) : pageLd(site, kind, canonical, title);
  return `<!DOCTYPE html>
<html lang="en"${site.showEs ? ' data-bilingual="1"' : ""}>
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
${kind === "home" ? `<meta property="og:image" content="${esc(ogImage(site, depth))}">\n<meta name="twitter:image" content="${esc(ogImage(site, depth))}">\n` : ""}${site.showEs ? `<link rel="alternate" hreflang="en" href="${esc(canonical)}">\n<link rel="alternate" hreflang="es" href="${esc(canonical)}">\n<link rel="alternate" hreflang="x-default" href="${esc(canonical)}">\n` : ""}${kind === "home" && site.hero ? `<link rel="preload" as="image" href="${depth}assets/${esc(site.hero.src.replace(/\.webp$/, ".avif"))}" type="image/avif" fetchpriority="high">\n` : ""}<meta name="twitter:card" content="${kind === "home" ? "summary_large_image" : "summary"}">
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
${site.showEs ? `<script type="application/json" id="i18n-es">${JSON.stringify(site.esStrings).replace(/</g, "\\u003c")}</script>` : ""}
${slotsScript(site)}
<script type="application/ld+json">
${JSON.stringify(ld).replace(/</g, "\\u003c")}
</script>
</body>
</html>
`;
}

function labelFor(kind) {
  return { gallery: "Gallery", services: "Services", faq: "FAQ", location: "Location", about: "About" }[kind] || kind;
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
  return ["gallery", "about", "services", "location", "faq"]
    .filter((id) => sectionReady(site, id))
    .map((id) => ({ id, label: labelFor(id) }));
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
<link rel="canonical" href="${esc(site.origin)}/#${kind}">
<meta http-equiv="refresh" content="0; url=../#${kind}">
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

function topBar(site, depth) {
  const mark = site.logo && site.logo.type === "mark" ? `<span class="topbar-mark">${flower(site.colors)}</span>` : "";
  const links = menuItems(site).map((item) => `<a href="${esc(menuHref(depth, item))}">${tx(site, item.id, item.label)}</a>`).join("");
  const lang = site.showEs ? `<div class="lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="true">EN</button><button type="button" data-lang="es" aria-pressed="false">ES</button></div>` : "";
  const status = confirmedHours(site) ? statusSlot() : "";
  return `<header class="topbar">
  <div class="topbar-inner">
    <a class="topbar-brand" href="${depth || "./"}">${mark}<span class="topbar-name">${esc(site.businessName)}</span></a>
    <div class="topbar-tools">
      ${lang}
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
  return `${hero(site)}
${about(site)}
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
  <p><a class="btn btn-solid" href="${esc(bookLink(site, service))}">Book</a></p>
</header>`;
}

function hero(site) {
  const trust = [
    site.privateSuite ? "Private suite at Oh La La Salon & Studios." : "",
    site.licensed ? "Licensed pro." : "",
  ].filter(Boolean).join(" ");
  const intro = String(site.tagline || "").trim() || site.line || site.bio;
  const slides = [];
  if (site.hero) slides.push({ photo: site.hero, id: "ba-hero", caption: "", label: "Photo" });
  const pair = site.beforeAfter || {};
  if (pair.before) slides.push({ photo: pair.before, id: "ba-before", caption: "Before", label: "Before" });
  if (pair.after) slides.push({ photo: pair.after, id: "ba-after", caption: "After", label: "After" });
  const sizes = "(min-width: 800px) 760px, 92vw";
  const figures = slides.map((slide, index) => `<figure class="ba-slide shot" id="${slide.id}">${frame(slide.photo, "", index === 0, false, sizes, site)}${slide.caption ? `<figcaption class="slide-cap">${tx(site, slide.caption.toLowerCase(), slide.caption)}</figcaption>` : ""}</figure>`).join("");
  const dots = slides.map((slide, index) => `<a href="#${slide.id}" aria-label="${esc(slide.label)}"${index === 0 ? ' aria-current="true"' : ""}></a>`).join("");
  const toggle = slides.length > 1
    ? `<button type="button" class="slide-toggle" aria-pressed="true" aria-label="Pause slides"><span aria-hidden="true">❚❚</span></button>`
    : "";
  const track = figures
    ? `<div class="ba-track" tabindex="0" aria-label="Gallery">${figures}</div><div class="ba-dots">${dots}${toggle}</div>`
    : "";
  const status = confirmedHours(site) ? `<p class="status-slot hero-status"><span data-open-status></span></p>` : "";
  const note = site.showEs ? `<p class="draft-note" hidden data-draft-note>${esc(UI_ES.draft)}</p>` : "";
  return `<section class="hero" id="gallery">
  ${track}
  <h1>${esc(site.proName)}</h1>
  <p class="hero-line">${tx(site, "tagline", intro)}</p>
  ${status}
  ${trust ? `<p class="trust">${tx(site, "trust", trust)}</p>` : ""}
  ${note}
</section>`;
}

function about(site) {
  const bio = visitorText(site.bio) || visitorText(site.line);
  if (!bio) return "";
  const parts = [`<p>${tx(site, "bio", bio)}</p>`];
  const languages = (site.languages || []).map((lang) => String(lang || "").trim()).filter(Boolean);
  const already = languages.length && languages.every((lang) => bio.toLowerCase().includes(lang.toLowerCase()));
  if (languages.length && !already) parts.push(`<p>${tx(site, "langs", `${languages.join(" and ")}.`)}</p>`);
  return `<section id="about"><h2>${tx(site, "about", "About")}</h2>${parts.join("")}</section>`;
}

function servicesBody(site, depth) {
  const rows = menu(site, Boolean(site.apiOrigin), depth);
  if (!rows) return "";
  return `<section id="services"><h2>${tx(site, "services", "Services")}</h2>${picker(site)}${rows}</section>`;
}

function work(site) {
  if (site.instagramPosts.length) {
    const shots = site.instagramPosts.map((post) => `<a href="${esc(post.href || site.socials.instagram || "#")}">
      <img src="${esc(post.src)}" alt="${esc(post.alt)}" width="160" height="160" loading="lazy" decoding="async">
    </a>`).join("");
    return `<section><h2>Work</h2><div class="iggrid">${shots}</div></section>`;
  }
  const caption = site.demo ? "Demo placeholder. Not a client photo." : "Photos coming soon";
  const pairs = [0, 1].map(() => `<figure class="pair">
    <div class="pair-row"><div class="slot">Before<br>${esc(caption)}</div><div class="slot">After<br>${esc(caption)}</div></div>
    <figcaption>${esc(caption)}</figcaption>
  </figure>`).join("");
  return `<section><h2>Work</h2><div class="pairs">${pairs}</div></section>`;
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
  const links = goals.map((goal) => `<a href="#${esc(goal.service)}">${tx(site, `goal.${goal.service}`, goal.label)}</a>`).join("");
  return `<p class="ask">${tx(site, "ask", "What do you want?")}</p><nav class="picker" aria-label="Choose a service">${links}</nav>`;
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
      <h3>${tx(site, `svc.${service.slug}.name`, service.name)}</h3>
      <p class="meta">${esc(String(service.durationMin))} min${price}</p>
      ${includes ? `<p>${tx(site, `svc.${service.slug}.includes`, includes)}</p>` : ""}
      ${visit}
      ${draft ? `<p class="note draft" hidden>${esc(draft)}</p>` : ""}
      <a class="btn btn-solid book" data-track="book" href="${esc(bookLink(site, service))}">${tx(site, "book", "Book")}</a>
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
  const rows = site.hours.map((row) => {
    const value = row.opens ? `${clock(row.opens)}–${clock(row.closes)}` : tx(site, "closed", "Closed");
    return `<tr><th scope="row">${tx(site, row.day, row.day)}</th><td>${value}</td></tr>`;
  }).join("");
  return `<table class="hours" id="hours"><caption class="sr-only">Hours</caption><tbody>${rows}</tbody></table>`;
}

function realFaq(site) {
  return site.faq.filter((item) => item && String(item.q || "").trim() && String(item.a || "").trim() && !unconfirmed(item.q) && !unconfirmed(item.a));
}

function faqBlock(site) {
  const items = realFaq(site)
    .map((item, index) => `<details><summary>${tx(site, `faq.${index}.q`, item.q)}</summary><p>${tx(site, `faq.${index}.a`, item.a)}</p></details>`)
    .join("");
  if (!items) return "";
  return `<section id="faq"><h2>${tx(site, "faq", "FAQ")}</h2>${items}</section>`;
}

function location(site) {
  const tips = String(site.parking || "").trim();
  const loc = site.location;
  return `<section id="location" class="where">
  <h2>${tx(site, "location", "Location")}</h2>
  ${confirmedHours(site) ? statusSlot() : ""}
  <p class="trust-mark">${tx(site, "where", locationLine(site))}.</p>
  <p class="trust-address">${esc(loc.street)}, ${esc(loc.city)} ${esc(loc.region)} ${esc(loc.postal)}</p>
  ${tips ? `<p>${esc(tips)}</p>` : ""}
  ${hoursTable(site)}
  <p id="directions"><a class="btn btn-solid" data-track="directions" href="${mapsLink(site)}">${tx(site, "map", "Map")}</a></p>
</section>`;
}

function icon(path) {
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
}

function bookBar(site) {
  const service = site.services.find((item) => item.slug === site.heroService) || site.services[0];
  const handle = String(site.socials.instagram || "").split("/").filter(Boolean).pop() || "";
  const ig = site.socials.instagram
    ? `<a class="dock-link" data-track="instagram" data-ig="${esc(handle.replace(/^@/, ""))}" href="${esc(site.socials.instagram)}">${icon('<path fill="currentColor" d="M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5zm8 1.8H8A2.7 2.7 0 0 0 5.3 8v8A2.7 2.7 0 0 0 8 18.7h8A2.7 2.7 0 0 0 18.7 16V8A2.7 2.7 0 0 0 16 5.3zM12 8.2A3.8 3.8 0 1 1 8.2 12 3.8 3.8 0 0 1 12 8.2zm0 1.7a2.1 2.1 0 1 0 2.1 2.1A2.1 2.1 0 0 0 12 9.9zm4.4-2.6a1 1 0 1 1-1 1 1 1 0 0 1 1-1z"/>')}<span>${tx(site, "instagram", "Instagram")}</span></a>`
    : "";
  return `<nav class="bookbar" aria-label="Contact and booking">
  <a class="dock-link" data-track="call" href="tel:${esc(site.phoneTel)}">${icon('<path fill="currentColor" d="M6.6 3.8c.3-.3.8-.4 1.2-.2l2.1.9c.4.2.7.6.7 1.1l-.1 2.2c0 .4-.2.7-.6.9L8.7 10a12 12 0 0 0 5.3 5.3l.7-1.2c.2-.4.5-.6.9-.6l2.2-.1c.5 0 .9.3 1.1.7l.9 2.1c.2.4.1.9-.2 1.2l-1.3 1.3c-.3.3-.8.5-1.3.4C9.8 18.4 5.6 14.2 4.9 7.1c-.1-.5.1-1 .4-1.3z"/>')}<span>${tx(site, "call", "Call")}</span></a>
  <a class="dock-link" data-track="directions" href="${mapsLink(site)}">${icon('<path fill="currentColor" d="M12 2.8a6.2 6.2 0 0 0-6.2 6.2c0 4.6 6.2 12.2 6.2 12.2s6.2-7.6 6.2-12.2A6.2 6.2 0 0 0 12 2.8zm0 8.4a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z"/>')}<span>${tx(site, "directions", "Directions")}</span></a>
  ${ig}
  <a class="btn btn-solid bar-book" data-track="book" href="${esc(bookLink(site, service))}">${tx(site, "bookNow", "Book Now")}</a>
</nav>`;
}

function bookLink(site, service) {
  const join = site.bookBase.includes("?") ? "&" : "?";
  return `${site.bookBase}${join}service=${service.slug}`;
}

function slotsScript(site) {
  const api = JSON.stringify(site.apiOrigin);
  return `<script>
(function(){
  function openStatus(rows){
    var order=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    var short={Sunday:"Sun",Monday:"Mon",Tuesday:"Tue",Wednesday:"Wed",Thursday:"Thu",Friday:"Fri",Saturday:"Sat"};
    var by={};
    rows.forEach(function(row){ if(row&&row.day) by[row.day]=row; });
    var parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"long",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
    var part=function(type){ return parts.find(function(item){ return item.type===type; }).value; };
    var today=part("weekday");
    var now=Number(part("hour"))*60+Number(part("minute"));
    function mins(value){
      if(!value) return null;
      var bits=String(value).split(":");
      return Number(bits[0])*60+Number(bits[1]||0);
    }
    function label(value){
      var bits=String(value).split(":");
      var hour=Number(bits[0]);
      var minute=Number(bits[1]||0);
      var suffix=hour>=12?"PM":"AM";
      var h12=hour%12||12;
      return minute? h12+":"+(minute<10?"0":"")+minute+" "+suffix : h12+" "+suffix;
    }
    var todayRow=by[today];
    var open=todayRow?mins(todayRow.opens):null;
    var close=todayRow?mins(todayRow.closes):null;
    if(open!=null && close!=null && now>=open && now<close) return "Open now";
    var start=order.indexOf(today);
    if(start<0) return "";
    for(var step=0; step<7; step++){
      var name=order[(start+step)%7];
      var row=by[name];
      var at=row?mins(row.opens):null;
      if(at==null) continue;
      if(step===0 && now>=at) continue;
      return "Opens "+short[name]+" "+label(row.opens);
    }
    return "";
  }
  if (/[?&]draft=1(?:&|$)/.test(location.search)) {
    document.querySelectorAll(".draft").forEach(function(node){ node.hidden = false; });
  }
  var bar=document.querySelector(".topbar");
  var mark=document.querySelector(".scrollmark");
  document.documentElement.classList.add("js");
  var hoursRaw=document.body.getAttribute("data-hours");
  if(hoursRaw){
    var statusText=openStatus(JSON.parse(hoursRaw));
    if(statusText){
      document.querySelectorAll("[data-open-status]").forEach(function(node){
        node.setAttribute("data-en", statusText);
        node.textContent=statusText;
      });
    }
  }
  function esStatus(text){
    if(!text || document.documentElement.lang!=="es") return text;
    var days={Sun:"dom",Mon:"lun",Tue:"mar",Wed:"mié",Thu:"jue",Fri:"vie",Sat:"sáb"};
    if(text==="Open now") return "Abierto ahora";
    return text.replace(/^Opens ([A-Za-z]+)/, function(_, day){ return "Abre "+(days[day]||day); });
  }
  function paintStatus(){
    document.querySelectorAll("[data-open-status]").forEach(function(node){
      var en=node.getAttribute("data-en")||node.textContent;
      node.textContent=esStatus(en);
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
  if(menuNav && "IntersectionObserver" in window){
    var sectionLinks=[].slice.call(menuNav.querySelectorAll("a[href*='#']"));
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
  var pack=document.getElementById("i18n-es");
  var dict=pack?JSON.parse(pack.textContent):null;
  function applyLang(lang){
    document.documentElement.lang=lang==="es"?"es":"en";
    document.querySelectorAll("[data-i18n]").forEach(function(node){
      var key=node.getAttribute("data-i18n");
      var en=node.getAttribute("data-en")||"";
      node.textContent=(lang==="es" && dict && dict[key])?dict[key]:en;
    });
    document.querySelectorAll("[data-lang]").forEach(function(button){
      button.setAttribute("aria-pressed", button.getAttribute("data-lang")===document.documentElement.lang?"true":"false");
    });
    var note=document.querySelector("[data-draft-note]");
    if(note) note.hidden=document.documentElement.lang!=="es";
    paintStatus();
    try { localStorage.setItem("tenant-lang", document.documentElement.lang); } catch(err) {}
  }
  if(dict){
    var saved="en";
    try { saved=localStorage.getItem("tenant-lang")||"en"; } catch(err) {}
    if(saved==="es") applyLang("es");
    document.querySelectorAll("[data-lang]").forEach(function(button){
      button.addEventListener("click", function(){ applyLang(button.getAttribute("data-lang")); });
    });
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
    address: {
      "@type": "PostalAddress",
      streetAddress: `${site.location.street}, Suite ${site.suite}`,
      addressLocality: site.location.city,
      addressRegion: site.location.region,
      postalCode: site.location.postal,
      addressCountry: "US",
    },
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
  return `${site.proName} runs ${site.businessName}. ${site.line} ${locationLine(site)}. Services: ${services}. Hours: ${hoursSentence(site.hours)}. Book at ${site.bookBase}. Phone ${site.phone}. Clients come from ${(site.location.areas || []).join(", ")}. The suite is in ${site.location.city}.`;
}

function hoursSentence(hours) {
  return hours.map((row) => (row.opens ? `${row.day} ${clock(row.opens)}–${clock(row.closes)}` : `${row.day} closed`)).join(", ");
}

function llms(site) {
  const services = site.services.map((service) => `- ${service.name} (${service.durationMin} min): ${site.origin}/services/${service.slug}/ — book ${bookLink(site, service)}`).join("\n");
  const faqs = site.faq.map((item) => `Q: ${item.q}\nA: ${item.a}`).join("\n\n");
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
    if (String(item.src).endsWith(".webp")) {
      sources.push({ src: String(item.src).replace(/\.webp$/, ".avif"), w: Number(item.w), type: "image/avif" });
    }
    sources.push({ src: String(item.src), w: Number(item.w), type: "image/webp" });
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
  const webp = photo.sources.filter((item) => item.type !== "image/avif");
  const loading = eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"';
  const label = photo.example ? `<span class="ex${compact ? " ex-sm" : ""}">${site ? tx(site, "example", "Example photo") : esc("Example photo")}</span>` : "";
  const source = avif.length ? `<source type="image/avif" srcset="${esc(srcsetAttr({ sources: avif, src: photo.src, width: photo.width }, depth))}" sizes="${sizes}">` : "";
  return `<span class="frame">${label}<picture>${source}<img src="${depth}assets/${esc(photo.src)}" srcset="${esc(srcsetAttr({ sources: webp, src: photo.src, width: photo.width }, depth))}" sizes="${sizes}" width="${photo.width}" height="${photo.height}" alt="${esc(photo.alt)}"${loading}></picture></span>`;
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

function assertClean(site, packed) {
  const text = Object.values(packed.files).join("\n");
  if (/420[\s-]*9965|18434209965/.test(text)) throw new Error(site.slug + " mentions the studio leasing phone");
  if (!site.showPrices && /\$\s*\d/.test(text)) throw new Error(site.slug + " printed a price while showPrices is off");
  const line = locationLine(site);
  for (const [name, file] of Object.entries(packed.files)) {
    if (!name.endsWith(".html")) continue;
    const escaped = line.replace(/ & /g, " &amp; ");
    if (!file.includes(escaped)) throw new Error(name + " is missing the location line");
  }
}
