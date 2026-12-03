import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

export function locationLine(suite) {
  return `Inside ${STUDIO}, ${STREET}, Suite ${suite}, ${CITY} ${REGION}`;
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
    "index.html": page(site, ""),
  };
  for (const service of site.services) {
    if (service.placeholder) continue;
    files[`services/${service.slug}/index.html`] = page(site, service);
  }
  const copies = {};
  if (site.icon) copies["assets/apple-touch-icon.png"] = site.icon;
  for (const photo of [site.hero, site.beforeAfter.before, site.beforeAfter.after, ...site.gallery, ...site.services.map((service) => service.image)]) {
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
    colors: config.colors,
    fonts: config.fonts,
    logo: config.logo,
    layout: config.layout === "studio" ? "studio" : "editorial",
    line: String(config.line || ""),
    parking: String(config.parking || "").trim(),
    reviewUrl: safeHttp(config.reviewUrl),
  };
}

function page(site, service) {
  const home = !service;
  const depth = home ? "" : "../../";
  const path = home ? "" : `services/${service.slug}/`;
  const title = home
    ? `${site.proName} | ${site.businessName} | ${CITY}, ${REGION}`
    : `${service.name} | ${site.businessName} | ${CITY}, ${REGION}`;
  const description = home
    ? `${site.line} ${locationLine(site.suite)}.`
    : `${service.name} with ${site.proName} takes ${service.durationMin} minutes. ${service.includes} ${locationLine(site.suite)}.`;
  const canonical = site.origin + "/" + path;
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
${home && site.hero ? `<link rel="preload" as="image" href="${depth}assets/${esc(site.hero.src.replace(/\.webp$/, ".avif"))}" type="image/avif" fetchpriority="high">\n` : ""}<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="theme-color" content="${esc(site.colors.accent)}">
<link rel="icon" href="${depth}assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${depth}assets/apple-touch-icon.png">
<link rel="manifest" href="${depth}manifest.webmanifest">
<style>${cssFor(site).replace(/<\/style/gi, "<\\/style")}</style>
</head>
<body class="layout-${site.layout}" data-book="${esc(site.bookingSlug)}">
${site.demo ? `<p class="demo-flag">Demo site. ${esc(site.businessName)} is made up.</p>` : ""}
<a class="skip" href="#main">Skip to content</a>
${topBar(site, depth)}
<main id="main">
<div class="wrap">
${home ? homeBody(site) : serviceBody(site, service)}
</div>
</main>
${bookBar(site)}
${socialStack(site)}
${slotsScript(site)}
<script type="application/ld+json">
${JSON.stringify(home ? homeLd(site, canonical) : serviceLd(site, service, canonical)).replace(/</g, "\\u003c")}
</script>
</body>
</html>
`;
}

function topBar(site, depth) {
  const service = site.services.find((item) => item.slug === site.heroService) || site.services[0];
  const mark = site.logo && site.logo.type === "mark" ? `<span class="topbar-mark">${flower(site.colors)}</span>` : "";
  return `<header class="topbar">
  <div class="topbar-inner">
    <a class="topbar-brand" href="${depth || "./"}">${mark}<span class="topbar-name">${esc(site.businessName)}</span></a>
    <p class="topbar-next" data-next="${esc(service.slug)}" data-hero></p>
    <a class="topbar-book btn btn-solid" data-hero-book href="${esc(bookLink(site, service))}">Book</a>
  </div>
</header>
<div class="scrollmark" aria-hidden="true"></div>`;
}

function homeBody(site) {
  const heroService = site.services.find((service) => service.slug === site.heroService) || site.services[0];
  return `${hero(site, heroService)}
${workGallery(site)}
<section id="services">
  <h2>Services</h2>
  ${picker(site)}
  ${menu(site, true)}
</section>
<section class="where">
  <h2>Where</h2>
  <p>${esc(locationLine(site.suite))}.</p>
  ${site.privateSuite ? "<p>Private suite at Oh La La Salon &amp; Studios.</p>" : ""}
  ${site.licensed ? "<p>Licensed pro.</p>" : ""}
  ${site.parking ? `<p>${esc(site.parking)}</p>` : ""}
  ${hoursTable(site)}
  <p id="directions"><a href="${DIRECTIONS}">Directions</a></p>
  ${faqBlock(site)}
</section>
<p class="sr-only" id="quick-facts">${esc(quickFacts(site))}</p>`;
}

function serviceBody(site, service) {
  return `<header>
  <h1>${esc(service.name)}</h1>
  <p>${esc(visitorText(service.includes))}</p>
  <p>${esc(String(service.durationMin))} minutes. ${esc(locationLine(site.suite))}.</p>
  ${service.placeholder ? `<p class="note draft" hidden>Not confirmed yet.</p>` : ""}
  <p><a class="btn btn-solid" href="${esc(bookLink(site, service))}">Book</a></p>
</header>`;
}

function hero(site, service) {
  return `<section class="hero">
  ${frame(site.hero, "", true)}
  <div class="hero-copy">
    <h1>${esc(site.proName)}</h1>
    <p>${esc(site.line || site.bio)}</p>
    <p><a class="btn btn-solid" data-hero-book href="${esc(bookLink(site, service))}">Book now</a></p>
  </div>
</section>`;
}

function workGallery(site) {
  const pair = site.beforeAfter;
  if (!pair.before || !pair.after) return "";
  return section("Before and after", `<p class="quiet">Example photos. Not this stylist's clients.</p>
  <div class="pair-row pair-compact">
    <figure class="shot">${frame(pair.before, "", false, true)}<figcaption>Before</figcaption></figure>
    <figure class="shot">${frame(pair.after, "", false, true)}<figcaption>After</figcaption></figure>
  </div>`);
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
  const links = goals.map((goal) => `<a href="#${esc(goal.service)}">${esc(goal.label)}</a>`).join("");
  return `<p class="ask">What do you want?</p><nav class="picker" aria-label="Choose a service">${links}</nav>`;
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

function menu(site, withNext) {
  const rows = site.services.map((service) => {
    const price = site.showPrices && service.price != null ? ` · ${money(service.price)}` : "";
    const next = withNext ? `<div class="slots" data-next="${esc(service.slug)}"></div>` : "";
    const draft = draftCopy(site, service);
    const visit = service.slug === "new-client-consult" && site.firstVisitConfirmed && site.firstVisit
      ? `<p class="note">${esc(site.firstVisit)}</p>`
      : "";
    return `<article class="svc" id="${esc(service.slug)}">
      <h3>${esc(service.name)}</h3>
      <p class="meta">${esc(String(service.durationMin))} min${price}</p>
      ${visit}
      ${draft ? `<p class="note draft" hidden>${esc(draft)}</p>` : ""}
      <a class="btn btn-solid book" href="${esc(bookLink(site, service))}">Book</a>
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
    const value = row.opens ? `${clock(row.opens)}–${clock(row.closes)}` : "Closed";
    return `<tr><th scope="row">${esc(row.day)}</th><td>${value}</td></tr>`;
  }).join("");
  return `<table class="hours" id="hours"><caption class="sr-only">Hours</caption><tbody>${rows}</tbody></table>`;
}

function faqBlock(site) {
  const items = site.faq
    .filter((item) => item && String(item.q || "").trim() && String(item.a || "").trim())
    .map((item) => `<p><strong>${esc(item.q)}</strong> ${esc(item.a)}</p>`)
    .join("");
  return section("Before you book", items);
}

function icon(path) {
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
}

function bookBar(site) {
  const ig = site.socials.instagram
    ? `<a class="dock-link" href="${esc(site.socials.instagram)}">${icon('<path fill="currentColor" d="M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5zm8 1.8H8A2.7 2.7 0 0 0 5.3 8v8A2.7 2.7 0 0 0 8 18.7h8A2.7 2.7 0 0 0 18.7 16V8A2.7 2.7 0 0 0 16 5.3zM12 8.2A3.8 3.8 0 1 1 8.2 12 3.8 3.8 0 0 1 12 8.2zm0 1.7a2.1 2.1 0 1 0 2.1 2.1A2.1 2.1 0 0 0 12 9.9zm4.4-2.6a1 1 0 1 1-1 1 1 1 0 0 1 1-1z"/>')}<span>Instagram</span></a>`
    : "";
  return `<nav class="bookbar" aria-label="Contact and booking">
  <a class="dock-link" href="tel:${esc(site.phoneTel)}">${icon('<path fill="currentColor" d="M6.6 3.8c.3-.3.8-.4 1.2-.2l2.1.9c.4.2.7.6.7 1.1l-.1 2.2c0 .4-.2.7-.6.9L8.7 10a12 12 0 0 0 5.3 5.3l.7-1.2c.2-.4.5-.6.9-.6l2.2-.1c.5 0 .9.3 1.1.7l.9 2.1c.2.4.1.9-.2 1.2l-1.3 1.3c-.3.3-.8.5-1.3.4C9.8 18.4 5.6 14.2 4.9 7.1c-.1-.5.1-1 .4-1.3z"/>')}<span>Call</span></a>
  <a class="dock-link" href="${DIRECTIONS}">${icon('<path fill="currentColor" d="M12 2.8a6.2 6.2 0 0 0-6.2 6.2c0 4.6 6.2 12.2 6.2 12.2s6.2-7.6 6.2-12.2A6.2 6.2 0 0 0 12 2.8zm0 8.4a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z"/>')}<span>Directions</span></a>
  ${ig}
  <a class="btn btn-solid" href="${esc(site.bookBase)}">Book now</a>
</nav>`;
}

function socialStack(site) {
  const items = [
    ["instagram", "Instagram", '<path fill="currentColor" d="M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5zm8 1.8H8A2.7 2.7 0 0 0 5.3 8v8A2.7 2.7 0 0 0 8 18.7h8A2.7 2.7 0 0 0 18.7 16V8A2.7 2.7 0 0 0 16 5.3zM12 8.2A3.8 3.8 0 1 1 8.2 12 3.8 3.8 0 0 1 12 8.2zm0 1.7a2.1 2.1 0 1 0 2.1 2.1A2.1 2.1 0 0 0 12 9.9zm4.4-2.6a1 1 0 1 1-1 1 1 1 0 0 1 1-1z"/>'],
    ["facebook", "Facebook", '<path fill="currentColor" d="M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H8v3h2v7h3v-7h2.6l.4-3H13v-2c0-.6.4-1 1-1z"/>'],
    ["tiktok", "TikTok", '<path fill="currentColor" d="M14 3h2.2a5.2 5.2 0 0 0 3.8 3.6v2.3a7.4 7.4 0 0 1-3.8-1.1v6.6a5.6 5.6 0 1 1-5.6-5.6c.3 0 .6 0 .9.1v2.5a3.1 3.1 0 1 0 2.2 3V3z"/>'],
    ["youtube", "YouTube", '<path fill="currentColor" d="M22 12.2s0-3.2-.4-4.6c-.2-.9-.9-1.6-1.8-1.8C18.2 5.4 12 5.4 12 5.4s-6.2 0-7.8.4c-.9.2-1.6.9-1.8 1.8C2 9 2 12.2 2 12.2s0 3.2.4 4.6c.2.9.9 1.6 1.8 1.8 1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4c.9-.2 1.6-.9 1.8-1.8.4-1.4.4-4.6.4-4.6zM9.8 15.5v-6.6l6 3.3-6 3.3z"/>'],
    ["google", "Google", '<path fill="currentColor" d="M12 5.2a6.8 6.8 0 1 0 4.7 11.8l-1.9-1.9a4 4 0 1 1 1.1-3.9H12V8.8h7.6A8.2 8.2 0 0 1 12 20.2 8.2 8.2 0 1 1 12 5.2z"/>'],
    ["pinterest", "Pinterest", '<path fill="currentColor" d="M12 3.2A8.8 8.8 0 0 0 8.1 19c.1-.7.4-1.8.7-2.6l2.2-8.4s-.5-1.1-.5-2.6c0-2.4 1.4-4.2 3.1-4.2 1.5 0 2.2 1.1 2.2 2.4 0 1.5-1 3.7-1.5 5.7-.4 1.7.9 3.1 2.6 3.1 3.1 0 5.2-4 5.2-8.7 0-3.6-2.4-6.3-6.8-6.3-5 0-8 3.7-8 7.8 0 1.4.4 2.4 1.1 3.2.3.3.3.4.2.8l-.4 1.5c-.1.3-.3.4-.6.3-1.8-.7-2.6-2.7-2.6-4.9 0-3.6 3-8 8.5-8 4.5 0 7.5 3.3 7.5 6.8 0 4.7-2.6 8.2-6.4 8.2-1.3 0-2.5-.7-2.9-1.5l-.8 3.1c-.3 1.1-1 2.4-1.5 3.2A8.8 8.8 0 1 0 12 3.2z"/>'],
  ];
  const links = items.map(([key, label, path]) => {
    const href = safeHttp(site.socials && site.socials[key]);
    if (!href) return "";
    return `<a class="soc" href="${esc(href)}" target="_blank" rel="noopener" aria-label="${esc(label)}">${icon(path)}</a>`;
  }).filter(Boolean);
  if (!links.length) return "";
  return `<nav class="socials" aria-label="Social">${links.join("")}</nav>`;
}

function bookLink(site, service) {
  const join = site.bookBase.includes("?") ? "&" : "?";
  return `${site.bookBase}${join}service=${service.slug}`;
}

function slotsScript(site) {
  const api = JSON.stringify(site.apiOrigin);
  return `<script>
(function(){
  if (/[?&]draft=1(?:&|$)/.test(location.search)) {
    document.querySelectorAll(".draft").forEach(function(node){ node.hidden = false; });
  }
  var bar=document.querySelector(".topbar");
  var mark=document.querySelector(".scrollmark");
  if(bar && mark && "IntersectionObserver" in window){
    new IntersectionObserver(function(entries){
      bar.classList.toggle("is-scrolled", !entries[0].isIntersecting);
    }).observe(mark);
  }
  var slug=document.body.getAttribute("data-book");
  if(!slug) return;
  var api=${api};
  var seen={};
  document.querySelectorAll("[data-next]").forEach(function(node){
    var id=node.getAttribute("data-next");
    if(!id || seen[id]) return;
    seen[id]=1;
    fetch(api+"/api/booking/t/"+encodeURIComponent(slug)+"/next?service="+encodeURIComponent(id))
      .then(function(r){return r.ok?r.json():null;})
      .then(function(data){
        var slots=(data&&data.slots)||[];
        if(!slots.length) return;
        var hero=false;
        document.querySelectorAll("[data-next]").forEach(function(target){
          if(target.getAttribute("data-next")!==id) return;
          if(target.hasAttribute("data-hero")){
            hero=true;
            var label=slots[0].label;
            if(target.classList.contains("topbar-next")){
              var bits=label.split(" ");
              if(bits.length>=3) label=bits[0].replace(",","")+" "+bits.slice(-2).join(" ");
            }
            target.textContent="Next open "+label;
            return;
          }
          target.textContent="";
          slots.slice(0, 3).forEach(function(slot){
            var chip=document.createElement("span");
            chip.className="chip";
            chip.textContent=slot.label;
            target.appendChild(chip);
          });
        });
        if(!hero) return;
        document.querySelectorAll("[data-hero-book]").forEach(function(book){
          var href=book.getAttribute("href")||"";
          if(href.indexOf("start=")===-1) book.href=href+"&start="+encodeURIComponent(slots[0].start);
        });
      }).catch(function(){});
  });
})();
</script>`;
}

function homeLd(site, canonical) {
  const business = businessNode(site);
  const faqs = site.faq.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  }));
  const graph = [
    business,
    { "@type": "Person", name: site.proName, url: site.origin + "/", worksFor: { "@id": site.origin + "/#business" } },
    { "@type": "WebPage", url: canonical, name: site.businessName, about: { "@id": site.origin + "/#business" } },
  ];
  if (faqs.length) {
    graph.push({ "@type": "FAQPage", mainEntity: faqs });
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
  const sameAs = ["instagram", "facebook", "tiktok", "youtube", "google", "pinterest"].map((key) => safeHttp(site.socials[key])).filter(Boolean);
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
      streetAddress: `${STREET}, Suite ${site.suite}`,
      addressLocality: CITY,
      addressRegion: REGION,
      postalCode: POSTAL,
      addressCountry: "US",
    },
    geo: { "@type": "GeoCoordinates", latitude: LAT, longitude: LNG },
    openingHoursSpecification: hours,
    areaServed: AREAS.map((name) => ({ "@type": "City", name })),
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
      name: STUDIO,
      url: STUDIO_SITE + "/",
      address: {
        "@type": "PostalAddress",
        streetAddress: STREET,
        addressLocality: CITY,
        addressRegion: REGION,
        postalCode: POSTAL,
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
  return `${site.proName} runs ${site.businessName}. ${site.line} ${locationLine(site.suite)}. Services: ${services}. Hours: ${hoursSentence(site.hours)}. Book at ${site.bookBase}. Phone ${site.phone}. Clients come from ${AREAS.join(", ")}. The suite is in ${CITY}.`;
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

function frame(photo, depth, eager, compact) {
  if (!photo) return "";
  const sizes = eager ? "(min-width: 800px) 420px, 92vw" : (compact ? "(min-width: 800px) 240px, 46vw" : "46vw");
  const avif = photo.sources.filter((item) => item.type === "image/avif");
  const webp = photo.sources.filter((item) => item.type !== "image/avif");
  const loading = eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"';
  const label = photo.example ? `<span class="ex${compact ? " ex-sm" : ""}">Example photo</span>` : "";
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
  const line = locationLine(site.suite);
  for (const [name, file] of Object.entries(packed.files)) {
    if (!name.endsWith(".html")) continue;
    const escaped = line.replace(/ & /g, " &amp; ");
    if (!file.includes(escaped)) throw new Error(name + " is missing the location line");
  }
}
