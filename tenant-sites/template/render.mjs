import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const STUDIO = "Oh La La Salon & Studios";
const STREET = "4498 Ladson Rd";
const CITY_LINE = "Summerville SC";
const POSTAL = "29485";
const LAT = 32.958014;
const LNG = -80.15923;
const STUDIO_SITE = "https://ohlalasalonstudio.com";
const DIRECTIONS = "https://www.google.com/maps/search/?api=1&query=Oh+La+La+Salon+%26+Studios+4498+Ladson+Rd+Summerville+SC+29485";
const MAP_SRC = "https://www.openstreetmap.org/export/embed.html?bbox=-80.16923%2C32.948014%2C-80.14923%2C32.968014&layer=mapnik&marker=32.958014%2C-80.15923";

const PAGES = [
  ["", "Home"],
  ["services/", "Services"],
  ["gallery/", "Gallery"],
  ["reviews/", "Reviews"],
  ["faq/", "FAQ"],
  ["visit/", "Visit"],
  ["book/", "Book"],
];

const CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "site.css"), "utf8");

export function locationLine(suite) {
  return `Suite ${suite}, located inside ${STUDIO}, ${STREET}, ${CITY_LINE}`;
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
  };
  for (const [path] of PAGES) {
    const name = path ? `${path}index.html` : "index.html";
    files[name] = page(site, path);
  }
  const copies = {};
  if (site.photos.portrait) copies["assets/portrait.webp"] = site.photos.portrait;
  if (site.photos.portraitSmall) copies["assets/portrait-640.webp"] = site.photos.portraitSmall;
  if (site.icon) copies["assets/apple-touch-icon.png"] = site.icon;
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
  const showPrices = config.showPrices === true;
  const services = (config.services || []).map((service) => ({
    slug: mustSlug(service.slug, "service"),
    name: required(service.name, "service name"),
    durationMin: Number(service.durationMin),
    price: service.price == null || service.price === "" ? null : Number(service.price),
    description: String(service.description || ""),
  }));
  const origin = `https://${domain}`;
  const bookPath = `/book/${bookingSlug}`;
  return {
    ...config,
    slug,
    bookingSlug,
    domain,
    origin,
    showPrices,
    services,
    mode,
    noindex: mode === "preview",
    bookBase: mode === "standalone" ? `${STUDIO_SITE}${bookPath}` : bookPath,
    embedSrc: mode === "standalone" ? `${STUDIO_SITE}/booking/embed.js` : "/booking/embed.js",
    hours: config.hours || [],
    languages: config.languages || [],
    payments: config.payments || [],
    socials: config.socials || {},
    reviews: config.reviews || [],
    faq: config.faq || [],
    policies: config.policies || [],
    photos: config.photos || {},
    colors: config.colors,
    fonts: config.fonts,
    logo: config.logo,
    layout: config.layout === "studio" ? "studio" : "editorial",
  };
}

function page(site, path) {
  const home = path === "";
  const title = pageTitle(site, path);
  const description = pageDescription(site, path);
  const canonical = site.origin + "/" + path;
  const depth = path ? "../" : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${site.noindex ? '<meta name="robots" content="noindex, nofollow">\n' : '<meta name="robots" content="index, follow">\n'}<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.businessName)}">
<meta property="og:locale" content="en_US">
${ogImage(site, depth)}<meta name="twitter:card" content="${site.photos.portrait ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${site.photos.portrait ? `<meta name="twitter:image" content="${esc(site.origin + "/assets/portrait.webp")}">\n` : ""}<meta name="theme-color" content="${esc(site.colors.accent)}">
<meta name="geo.region" content="US-SC">
<meta name="geo.placename" content="Summerville">
<meta name="geo.position" content="${LAT};${LNG}">
<link rel="icon" href="${depth}assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${depth}assets/apple-touch-icon.png">
<link rel="manifest" href="${depth}manifest.webmanifest">
<link rel="stylesheet" href="${depth}assets/site.css">
${home && site.photos.portrait ? `<link rel="preload" as="image" href="${depth}assets/portrait-640.webp" imagesrcset="${depth}assets/portrait-640.webp ${site.photos.smallWidth}w, ${depth}assets/portrait.webp ${site.photos.width}w" imagesizes="(min-width: 800px) 420px, 92vw">\n` : ""}<script type="application/ld+json">
${JSON.stringify(jsonLd(site, canonical)).replace(/</g, "\\u003c")}
</script>
</head>
<body class="layout-${site.layout}">
${site.demo ? `<p class="demo-flag">Demo site. ${esc(site.businessName)} is a made-up brand, not a real tenant at ${esc(STUDIO)}.</p>\n` : ""}<a class="skip" href="#main">Skip to content</a>
${header(site, path, depth)}
<p class="where">${esc(locationLine(site.suite))}.</p>
<main id="main">
${bodyFor(site, path, depth)}
</main>
<footer class="site-footer">
  <div class="wrap">
    <p>${esc(locationLine(site.suite))}.</p>
    <p><a href="tel:${esc(site.phoneTel)}">${esc(site.phone)}</a>
      · <a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
    ${socialList(site)}
  </div>
</footer>
${bookBar(site)}
</body>
</html>
`;
}

function header(site, path, depth) {
  const home = rel(path, "");
  const lines = site.logo.lines || [site.businessName];
  const mark = site.logo.type === "mark" ? `<span class="mark">${flower(site.colors)}</span>` : "";
  const nav = PAGES.filter(([href]) => href && href !== "book/").map(([href, label]) => {
    const current = href === path ? ' aria-current="page"' : "";
    return `<a href="${rel(path, href)}"${current}>${esc(label)}</a>`;
  }).join("");
  return `<header class="top">
  <a class="brand" href="${home}">
    ${mark}
    <span class="brand-copy"><span class="brand-kicker">${esc(lines[0] || "")}</span><span class="brand-main">${esc(lines[1] || site.businessName)}</span></span>
  </a>
  <nav class="nav" aria-label="Pages">${nav}</nav>
  <a class="btn btn-solid btn-book" href="${esc(site.bookBase)}">Book now</a>
</header>`;
}

function bookBar(site) {
  return `<div class="bookbar">
  <a class="btn btn-ghost" href="tel:${esc(site.phoneTel)}">Call</a>
  <a class="btn btn-solid" href="${esc(site.bookBase)}">Book now</a>
</div>`;
}

function bodyFor(site, path, depth) {
  if (path === "") return home(site, depth);
  if (path === "services/") return servicesPage(site);
  if (path === "gallery/") return galleryPage(site);
  if (path === "reviews/") return reviewsPage(site);
  if (path === "faq/") return faqPage(site);
  if (path === "visit/") return visitPage(site);
  return bookPage(site);
}

function home(site, depth) {
  return `<header class="hero"><div class="wrap hero-grid">
    ${portrait(site, depth, true)}
    <div>
      <p class="kicker">${esc(site.category)}</p>
      <h1>${esc(site.proName)}</h1>
      <p class="lede">${esc(site.businessName)}${site.tagline ? " · " + esc(site.tagline) : ""}</p>
      ${site.acceptingNewClients ? '<p class="badge">Accepting new clients</p>' : ""}
      <p>${esc(site.bio)}</p>
      <p><a class="btn btn-solid" href="${esc(site.bookBase)}">Book now</a></p>
    </div>
  </div></header>
  <div class="wrap">
    <section class="quick-facts" id="quick-facts">
      <h2>Quick facts</h2>
      <p>${esc(quickFacts(site))}</p>
    </section>
    <section>
      <h2>Services</h2>
      ${priceNote(site)}
      ${menu(site)}
      <p><a href="services/">Full service menu</a></p>
    </section>
    <section>
      <h2>Hours</h2>
      ${hoursTable(site)}
      <p><a href="visit/">Map, directions, and policies</a></p>
    </section>
  </div>`;
}

function servicesPage(site) {
  return `<div class="wrap"><header class="hero"><h1>Services</h1>
    <p>${esc(site.businessName)} lists these services with ${esc(site.proName)}. ${esc(locationLine(site.suite))}.</p>
    ${priceNote(site)}
  </header>
  ${menu(site)}
  </div>`;
}

function galleryPage(site) {
  const shots = site.demo ? demoShots(site) : "";
  const empty = site.photos.gallery && site.photos.gallery.length
    ? ""
    : `<p class="empty">${site.demo ? "Demo artwork below is drawn for this template. It is not a client photo." : "Portfolio photos have not been added yet."}</p>`;
  return `<div class="wrap"><header class="hero"><h1>Gallery</h1>
    <p>${esc(locationLine(site.suite))}.</p></header>
    ${empty}
    ${shots}
  </div>`;
}

function reviewsPage(site) {
  const cards = (site.reviews || []).map((review) => `<article class="card">
    <p class="kicker">${review.demo ? "Demo review" : "Review"}</p>
    <h3>${esc(review.name)}</h3>
    <p class="stars" aria-label="${Number(review.stars) || 0} out of 5">${"★".repeat(Number(review.stars) || 0)}</p>
    <p>${esc(review.text)}</p>
  </article>`).join("");
  const empty = cards
    ? ""
    : `<p class="empty">No reviews are published yet.</p>`;
  const note = site.demo
    ? `<p>These quotes are samples for the demo layout. They are not real clients, and this page does not publish a star rating.</p>`
    : "";
  return `<div class="wrap"><header class="hero"><h1>Reviews</h1>${note}</header>
    <div class="reviews">${empty}${cards}</div>
  </div>`;
}

function faqPage(site) {
  const items = site.faq.map((item) => `<details>
    <summary>${esc(item.q)}</summary>
    <p>${esc(item.a)}</p>
  </details>`).join("");
  return `<div class="wrap"><header class="hero"><h1>FAQ</h1>
    <p>${esc(site.faqIntro || "")}</p></header>
    ${items}
  </div>`;
}

function visitPage(site) {
  const policies = site.policies.map((item) => `<li>${esc(item)}</li>`).join("");
  return `<div class="wrap">
    <header class="hero"><h1>Visit</h1>
      <p>${esc(locationLine(site.suite))}.</p></header>
    <section>
      <h2>Hours</h2>
      ${hoursTable(site)}
    </section>
    <section>
      <h2>Directions</h2>
      <p>${esc(STREET)}, Suite ${esc(String(site.suite))}, Summerville, SC ${POSTAL}</p>
      <p>The building is Ladson Oakbrook Shopping Center, next to Cinemark Summerville.</p>
      <p><a class="btn btn-solid" href="${DIRECTIONS}">Get directions</a></p>
      <div class="map-frame">
        <iframe class="map" title="Map of ${esc(STUDIO)}, ${STREET}, ${CITY_LINE}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${MAP_SRC}"></iframe>
      </div>
    </section>
    <section>
      <h2>Policies</h2>
      <p>${esc(site.policyIntro || "")}</p>
      <ul>${policies}</ul>
    </section>
  </div>`;
}

function bookPage(site) {
  return `<div class="wrap"><header class="hero"><h1>Book now</h1>
    <p>Choose a service and a time with ${esc(site.proName)}. ${esc(locationLine(site.suite))}.</p>
    <p><a href="${esc(site.bookBase)}">Open the booking page</a></p>
  </header>
  <div class="book-frame suite-book-inline" data-path="/book/${esc(site.bookingSlug)}"></div>
  <noscript><p><a href="${esc(site.bookBase)}">Book now</a></p></noscript>
  <script src="${esc(site.embedSrc)}" async></script>
  </div>`;
}

function menu(site) {
  const rows = site.services.map((service) => {
    const price = site.showPrices && service.price != null ? ` · ${money(service.price)}` : "";
    const blurb = service.description ? `<p>${esc(service.description)}</p>` : "";
    const href = `${site.bookBase}/${service.slug}`;
    return `<article class="svc" id="${esc(service.slug)}">
      <h3>${esc(service.name)}</h3>
      <p class="meta">${esc(String(service.durationMin))} min${price}</p>
      ${blurb}
      <a class="book" href="${esc(href)}">Book</a>
    </article>`;
  }).join("");
  return `<div class="menu">${rows}</div>`;
}

function priceNote(site) {
  if (site.showPrices) return "";
  return `<p class="quiet">This menu lists the service and how long to plan. Prices are turned off on this site.</p>`;
}

function hoursTable(site) {
  const rows = site.hours.map((row) => {
    const value = row.opens ? `${clock(row.opens)}–${clock(row.closes)}` : "Closed";
    return `<tr><th scope="row">${esc(row.day)}</th><td>${esc(value)}</td></tr>`;
  }).join("");
  return `<table class="hours"><caption class="sr-only">Appointment hours</caption><tbody>${rows}</tbody></table>`;
}

function portrait(site, depth, eager) {
  if (!site.photos.portrait) {
    return `<div class="hero-mark">${flower(site.colors)}</div>`;
  }
  const priority = eager ? ' fetchpriority="high"' : ' loading="lazy"';
  return `<img class="portrait" src="${depth}assets/portrait-640.webp" srcset="${depth}assets/portrait-640.webp ${site.photos.smallWidth}w, ${depth}assets/portrait.webp ${site.photos.width}w" sizes="(min-width: 800px) 420px, 92vw" width="${Number(site.photos.width)}" height="${Number(site.photos.height)}" alt="${esc(site.photos.alt || site.proName)}" decoding="async"${priority}>`;
}

function socialList(site) {
  const links = [];
  if (site.socials.instagram) links.push(["Instagram", site.socials.instagram]);
  if (site.socials.tiktok) links.push(["TikTok", site.socials.tiktok]);
  if (site.socials.facebook) links.push(["Facebook", site.socials.facebook]);
  if (site.socials.website) links.push(["Website", site.socials.website]);
  if (!links.length) return "";
  return `<ul class="socials">${links.map(([label, href]) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join("")}</ul>`;
}

function demoShots(site) {
  const tiles = [
    ["#F4FBF6", "#1C5C40", "Demo color 1"],
    ["#E4C27A", "#12241C", "Demo color 2"],
    ["#D5E0D8", "#1C5C40", "Demo color 3"],
    ["#F7E7EA", "#6E3A45", "Demo color 4"],
  ];
  return `<div class="shots">${tiles.map(([fill, ink, label]) => `<figure class="shot">
    <svg viewBox="0 0 80 80" role="img" aria-label="${esc(label)}">
      <rect width="80" height="80" fill="${fill}"></rect>
      <rect x="22" y="14" width="36" height="52" rx="18" fill="${ink}"></rect>
    </svg>
    <figcaption>${esc(label)}</figcaption>
  </figure>`).join("")}</div>`;
}

function flower(colors) {
  const petal = colors.accentInk || "#F4FBF6";
  const pot = colors.accent || "#1C5C40";
  const heart = "#E4C27A";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Petal mark">
    <rect width="64" height="64" rx="8" fill="${pot}"></rect>
    <g fill="${petal}">
      <ellipse cx="32" cy="16" rx="7" ry="10"></ellipse>
      <ellipse cx="48" cy="27" rx="7" ry="10" transform="rotate(72 48 27)"></ellipse>
      <ellipse cx="42" cy="46" rx="7" ry="10" transform="rotate(144 42 46)"></ellipse>
      <ellipse cx="22" cy="46" rx="7" ry="10" transform="rotate(216 22 46)"></ellipse>
      <ellipse cx="16" cy="27" rx="7" ry="10" transform="rotate(288 16 27)"></ellipse>
    </g>
    <circle cx="32" cy="33" r="5" fill="${heart}"></circle>
  </svg>`;
}

function quickFacts(site) {
  const services = site.services.map((service) => `${service.name} (${service.durationMin} min)`).join(", ");
  const accept = site.acceptingNewClients ? "Accepting new clients." : "Not listed as accepting new clients.";
  const demo = site.demo ? "This is a demo site for a made-up business, not a real tenant. " : "";
  return `${demo}${site.proName} runs ${site.businessName}. ${site.bio} ${locationLine(site.suite)}. Services: ${services}. Hours: ${hoursSentence(site.hours)}. Languages: ${site.languages.join(", ")}. Payments: ${site.payments.join(", ").toLowerCase()}. ${accept} Book online with Suite Book, or call ${site.phone}.`;
}

function hoursSentence(hours) {
  const groups = [];
  for (const row of hours) {
    const label = row.opens ? `${clock(row.opens)}–${clock(row.closes)}` : "closed";
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.days.push(row.day);
    else groups.push({ days: [row.day], label });
  }
  return groups.map((group) => {
    const span = group.days.length === 1 ? group.days[0] : `${group.days[0]} through ${group.days[group.days.length - 1]}`;
    return `${span} ${group.label}`;
  }).join(", ");
}

function pageTitle(site, path) {
  const place = "Summerville, SC";
  if (path === "") return `${site.proName} | ${site.businessName} | ${place}`;
  const label = PAGES.find(([href]) => href === path)?.[1] || "Page";
  return `${label} | ${site.businessName} | ${site.proName}`;
}

function pageDescription(site, path) {
  const where = locationLine(site.suite);
  if (path === "services/") return `Services with ${site.proName} at ${site.businessName}. ${where}.`;
  if (path === "gallery/") return `Photos from ${site.businessName}. ${where}.`;
  if (path === "reviews/") return `Reviews for ${site.businessName}. ${where}.`;
  if (path === "faq/") return `Questions about booking ${site.businessName}. ${where}.`;
  if (path === "visit/") return `Hours, directions, and policies for ${site.businessName}. ${where}.`;
  if (path === "book/") return `Book ${site.proName} at ${site.businessName}. ${where}.`;
  return `${site.bio} ${where}.`;
}

function jsonLd(site, canonical) {
  const home = site.origin + "/";
  const image = site.photos.portrait ? `${home}assets/portrait.webp` : undefined;
  const sameAs = ["instagram", "tiktok", "facebook", "website"].map((key) => site.socials[key]).filter(Boolean);
  const hours = site.hours.filter((row) => row.opens && row.closes).map((row) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: row.day,
    opens: row.opens,
    closes: row.closes,
  }));
  const offers = site.services.map((service) => {
    const offer = {
      "@type": "Offer",
      itemOffered: {
        "@type": "Service",
        name: service.name,
        duration: `PT${service.durationMin}M`,
      },
    };
    if (site.showPrices && service.price != null) {
      offer.price = String(service.price);
      offer.priceCurrency = "USD";
    }
    return offer;
  });
  const business = {
    "@type": [site.schemaType, "BeautySalon", "LocalBusiness"],
    "@id": home + "#business",
    name: site.businessName,
    url: home,
    description: site.bio,
    telephone: site.phoneTel,
    email: site.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: `${STREET}, Suite ${site.suite}`,
      addressLocality: "Summerville",
      addressRegion: "SC",
      postalCode: POSTAL,
      addressCountry: "US",
    },
    geo: { "@type": "GeoCoordinates", latitude: LAT, longitude: LNG },
    openingHoursSpecification: hours,
    hasOfferCatalog: { "@type": "OfferCatalog", name: "Services", itemListElement: offers },
    paymentAccepted: site.payments.join(", "),
    knowsLanguage: site.languages,
    containedInPlace: {
      "@type": ["HealthAndBeautyBusiness", "LocalBusiness"],
      name: STUDIO,
      url: STUDIO_SITE + "/",
      address: {
        "@type": "PostalAddress",
        streetAddress: STREET,
        addressLocality: "Summerville",
        addressRegion: "SC",
        postalCode: POSTAL,
        addressCountry: "US",
      },
    },
  };
  if (image) business.image = image;
  if (sameAs.length) business.sameAs = sameAs;
  if (site.reviewsReal && site.reviews.length) {
    const total = site.reviews.reduce((sum, review) => sum + Number(review.stars || 0), 0);
    business.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: (total / site.reviews.length).toFixed(1),
      reviewCount: site.reviews.length,
    };
  }
  return {
    "@context": "https://schema.org",
    "@graph": [
      business,
      {
        "@type": "Person",
        name: site.proName,
        url: home,
        worksFor: { "@id": home + "#business" },
      },
      {
        "@type": "WebPage",
        url: canonical,
        name: pageTitle(site, canonical.replace(home, "")),
        isPartOf: { "@id": home + "#business" },
        about: { "@id": home + "#business" },
      },
    ],
  };
}

function cssFor(site) {
  const color = site.colors;
  const root = `:root {
  --bg: ${hex(color.bg)};
  --ink: ${hex(color.ink)};
  --muted: ${hex(color.muted)};
  --line: ${hex(color.line)};
  --card: ${hex(color.card)};
  --soft: ${hex(color.soft)};
  --accent: ${hex(color.accent)};
  --accent-ink: ${hex(color.accentInk)};
  --bar: ${hex(color.bar)};
  --bar-ink: ${hex(color.barInk)};
  --display: ${stack(site.fonts.display)};
  --body: ${stack(site.fonts.body)};
}
`;
  return root + CSS;
}

function favicon(site) {
  if (site.logo.type === "mark") return flower(site.colors);
  const accent = hex(site.colors.accent);
  const ink = hex(site.colors.accentInk);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="6" fill="${accent}"></rect>
  <path d="M22 8.2a9 9 0 1 0 .2 15.6" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"></path>
</svg>
`;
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
      { src: "assets/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "assets/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  }, null, 2);
}

function robots(site) {
  return `User-agent: *\nAllow: /\nSitemap: ${site.origin}/sitemap.xml\n`;
}

function sitemap(site) {
  const urls = PAGES.map(([path]) => `  <url><loc>${site.origin}/${path}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function llms(site) {
  const links = PAGES.map(([path, label]) => `- ${label}: ${site.origin}/${path}`).join("\n");
  const socials = ["instagram", "tiktok", "facebook"].filter((key) => site.socials[key]).map((key) => `${key}: ${site.socials[key]}`).join("\n");
  return `# ${site.businessName}

> ${quickFacts(site)}

## Book
${site.bookBase}

## Contact
Phone: ${site.phone}
Email: ${site.email}
${socials}

## Pages
${links}
`;
}

function ogImage(site, depth) {
  if (!site.photos.portrait) return "";
  const url = site.origin + "/assets/portrait.webp";
  return `<meta property="og:image" content="${esc(url)}">
<meta property="og:image:alt" content="${esc(site.photos.alt || site.proName)}">
<meta property="og:image:width" content="${Number(site.photos.width)}">
<meta property="og:image:height" content="${Number(site.photos.height)}">
`;
}

function rel(from, to) {
  if (from === to) return "./";
  const ups = from.split("/").filter(Boolean).length;
  const prefix = ups ? "../".repeat(ups) : "";
  return prefix + (to || "./");
}

function clock(value) {
  const [hourText, minuteText] = String(value).split(":");
  const hour = Number(hourText);
  const suffix = hour >= 12 ? "PM" : "AM";
  const shown = hour % 12 || 12;
  return `${shown}:${minuteText} ${suffix}`;
}

function money(amount) {
  return String.fromCharCode(36) + String(amount);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"]/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  }[char]));
}

function hex(value) {
  const color = String(value || "");
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new Error("Bad color " + color);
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

function assertClean(site, packed) {
  const text = Object.values(packed.files).join("\n");
  if (/420[\s-]*9965|18434209965/.test(text)) {
    throw new Error(site.slug + " mentions the studio leasing phone");
  }
  if (!site.showPrices && /\$\s*\d/.test(text)) {
    throw new Error(site.slug + " printed a price while showPrices is off");
  }
  const line = `located inside ${STUDIO}, ${STREET}, ${CITY_LINE}`;
  for (const [name, file] of Object.entries(packed.files)) {
    if (!name.endsWith(".html")) continue;
    if (!file.includes(line) && !file.includes(line.replace(" & ", " &amp; "))) {
      throw new Error(name + " is missing the location line");
    }
  }
}
