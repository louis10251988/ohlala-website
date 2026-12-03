const STUDIO = "https://ohlalasalonstudio.com";
const STREET = "4498 Ladson Rd";
const CITY = "Summerville";
const REGION = "SC";
const POSTAL = "29485";
const GEO = { lat: 32.958014, lng: -80.15923 };

const FONTS = {
  editorial: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,560;9..144,640&family=Outfit:wght@400;500;600&display=swap",
  modern: "https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap",
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

export function stripMoney(value) {
  return String(value || "")
    .replace(/(?:\bfrom\s*)?\$\s?\d[\d,]*(?:\.\d{2})?/gi, " ")
    .replace(/\b\d[\d,]*(?:\.\d{2})?\s*(?:dollars|usd)\b/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function listJoin(items) {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list[0] || "";
  if (list.length === 2) return list[0] + " and " + list[1];
  return list.slice(0, -1).join(", ") + ", and " + list[list.length - 1];
}

function clock(value) {
  const [h, m] = String(value || "").split(":").map(Number);
  if (!Number.isFinite(h)) return "";
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 || 12;
  return hour + ":" + String(m || 0).padStart(2, "0") + " " + suffix;
}

function hourLine(row) {
  if (!row || row.closed || !row.opens || !row.closes) return row.day + ": Closed";
  return row.day + ": " + clock(row.opens) + " – " + clock(row.closes);
}

function siteUrl(site) {
  return "https://" + String(site.domain || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
}

function addressLine(site) {
  return STREET + ", " + site.suite + ", " + CITY + ", " + REGION + " " + POSTAL;
}

function directions(site) {
  const query = [site.businessName, site.suite, STREET, CITY, REGION, POSTAL].filter(Boolean).join(" ");
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
}

function sameAs(site) {
  return [site.instagram, site.tiktok, site.facebook].map((value) => String(value || "").trim()).filter((value) => /^https?:/i.test(value));
}

function faqsFor(site) {
  const first = String(site.ownerName || site.businessName).split(/\s+/)[0];
  const where = site.businessName + " is in " + site.suite + " at " + STREET + ", " + CITY + ", " + REGION + " " + POSTAL + ", inside Oh La La Salon & Studios.";
  const services = (site.services || []).map((item) => stripMoney(item.name)).filter(Boolean);
  const hours = (site.hours || []).map(hourLine);
  const items = [
    { question: "Where is " + site.businessName + "?", answer: where },
    services.length ? {
      question: "What does " + first + " offer in Summerville?",
      answer: first + " offers " + listJoin(services) + " at " + site.businessName + " in Summerville. Prices are not listed on this site.",
    } : null,
    site.bookingUrl ? {
      question: "How do I book with " + first + "?",
      answer: "Use Book now on this page. You book directly with " + first + ".",
    } : null,
    (site.languages || []).length ? {
      question: "Which languages does " + first + " speak?",
      answer: first + " speaks " + listJoin(site.languages) + ".",
    } : null,
    hours.length ? {
      question: "What are the appointment hours?",
      answer: hours.join(". ") + ". The building at Oh La La is open for suite access 24 hours. Appointment times are set by " + first + ".",
    } : null,
    (site.payments || []).length ? {
      question: "Which payments are accepted?",
      answer: site.businessName + " accepts " + listJoin(site.payments) + ". Prices are not listed on this site. Ask when you book.",
    } : null,
  ].filter(Boolean);
  const seen = new Set(items.map((item) => item.question.toLowerCase()));
  for (const item of site.faqs || []) {
    const question = stripMoney(item.question);
    const answer = stripMoney(item.answer);
    if (!question || !answer || seen.has(question.toLowerCase())) continue;
    seen.add(question.toLowerCase());
    items.push({ question, answer });
  }
  return items;
}

function schema(site, faqs) {
  const url = siteUrl(site);
  const services = (site.services || []).map((item) => stripMoney(item.name)).filter(Boolean);
  const hours = (site.hours || []).filter((row) => row.opens && row.closes && !row.closed).map((row) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: row.day,
    opens: row.opens,
    closes: row.closes,
  }));
  const openingHours = hours.map((row) => {
    const code = { Monday: "Mo", Tuesday: "Tu", Wednesday: "We", Thursday: "Th", Friday: "Fr", Saturday: "Sa", Sunday: "Su" }[row.dayOfWeek];
    return code + " " + row.opens + "-" + row.closes;
  });
  const portrait = site.portrait && site.portrait.src ? url + "/" + site.portrait.src : "";
  const images = [portrait, ...(site.portfolio || []).map((item) => url + "/" + item.src)].filter(Boolean);
  const socials = sameAs(site);
  const phone = site.showPhone && site.phone ? site.phone : "";
  const graph = [
    {
      "@type": [site.placeType || "BeautySalon", "LocalBusiness"],
      "@id": url + "/#business",
      name: site.businessName,
      url,
      description: stripMoney(site.bio),
      image: images,
      address: {
        "@type": "PostalAddress",
        streetAddress: STREET + (site.suite ? ", " + site.suite : ""),
        addressLocality: CITY,
        addressRegion: REGION,
        postalCode: POSTAL,
        addressCountry: "US",
      },
      geo: { "@type": "GeoCoordinates", latitude: GEO.lat, longitude: GEO.lng },
      areaServed: { "@type": "City", name: CITY },
      ...(hours.length ? { openingHoursSpecification: hours, openingHours } : {}),
      ...(socials.length ? { sameAs: socials } : {}),
      ...(phone ? { telephone: phone } : {}),
      ...(services.length ? {
        knowsAbout: services,
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Services",
          itemListElement: services.map((name) => ({
            "@type": "Offer",
            itemOffered: { "@type": "Service", name, areaServed: CITY + ", " + REGION, provider: { "@id": url + "/#business" } },
          })),
        },
      } : {}),
      containedInPlace: {
        "@type": "HealthAndBeautyBusiness",
        name: "Oh La La Salon & Studios",
        url: STUDIO,
        address: {
          "@type": "PostalAddress",
          streetAddress: STREET,
          addressLocality: CITY,
          addressRegion: REGION,
          postalCode: POSTAL,
          addressCountry: "US",
        },
      },
    },
    {
      "@type": "Person",
      "@id": url + "/#person",
      name: site.ownerName,
      url,
      worksFor: { "@id": url + "/#business" },
      workLocation: { "@id": url + "/#business" },
      ...(site.specialty ? { jobTitle: site.specialty } : {}),
      ...(portrait ? { image: portrait } : {}),
      ...(site.languages && site.languages.length ? { knowsLanguage: site.languages } : {}),
    },
    {
      "@type": "FAQPage",
      "@id": url + "/#faq",
      mainEntity: faqs.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

function icon(name) {
  const paths = {
    Instagram: '<rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="16.6" cy="7.4" r="1" fill="currentColor"/>',
    TikTok: '<path fill="currentColor" d="M14.2 3.5c.4 2.2 1.7 3.7 3.8 4v2.2c-1.4 0-2.6-.4-3.8-1.2v6.2a4.8 4.8 0 1 1-4.8-4.8c.3 0 .5 0 .8.1v2.3a2.5 2.5 0 1 0 1.8 2.4V3.5h2.2z"/>',
    Facebook: '<path fill="currentColor" d="M14 8.5h2.5V6H14c-2 0-3.5 1.6-3.5 3.6V11H8.5v2.5H10.5V20h2.6v-6.5h2.3l.3-2.5H13.1v-1.6c0-.5.4-.9.9-.9z"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}

function socialLinks(site) {
  const items = [
    ["Instagram", site.instagram],
    ["TikTok", site.tiktok],
    ["Facebook", site.facebook],
  ].filter(([, href]) => /^https?:/i.test(href || ""));
  if (!items.length) return "";
  return `<div class="socials">${items.map(([label, href]) => `<a href="${esc(href)}" target="_blank" rel="noopener" aria-label="${esc(label)}">${icon(label)}</a>`).join("")}</div>`;
}

const CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--sans);font-size:17px;line-height:1.55}
img{max-width:100%;display:block}
figure{margin:0}
a{color:inherit}
h1,h2{font-family:var(--serif);font-weight:560;letter-spacing:-.02em;line-height:1.02;margin:0}
.skip{position:absolute;left:-999px;top:8px;background:#fff;padding:8px 12px;z-index:40}
.skip:focus{left:8px}
.top{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:16px;min-height:68px;padding:8px 16px;background:color-mix(in srgb,var(--paper) 86%,transparent);backdrop-filter:blur(16px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;min-height:44px;text-decoration:none}
.brand img{height:40px;width:auto}
.nav{display:none}
@media(max-width:799px){.top .book{display:none}}
.book{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 18px;border-radius:999px;background:var(--primary);color:#fff;text-decoration:none;font-weight:600;letter-spacing:.01em}
.book:hover{background:var(--deep)}
.book:focus-visible,.nav a:focus-visible,.socials a:focus-visible,summary:focus-visible{outline:3px solid var(--primary);outline-offset:3px}
.top .book{margin-left:auto}
.hero{display:flex;flex-direction:column}
.hero-photo{height:min(78vw,460px);background:var(--wash);overflow:hidden}
.hero-photo img{width:100%;height:100%;object-fit:cover}
.hero-copy{padding:28px 20px 8px}
.eyebrow{margin:0 0 10px;font-size:13px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--primary)}
.hero h1{font-size:clamp(46px,12vw,64px);max-width:11ch}
.tag{margin:14px 0 0;font-family:var(--serif);font-size:clamp(22px,5vw,28px);line-height:1.25;max-width:22ch}
.who{margin:12px 0 0;color:var(--muted)}
.hero-actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:22px}
.hero-actions .book{min-width:148px}
.accept{display:inline-flex;width:fit-content;margin:16px 0 0;padding:6px 12px;border-radius:999px;background:#e7f3ea;color:#1d6b32;font-weight:600;font-size:15px}
.socials{display:flex;gap:8px}
.socials a{width:44px;height:44px;border-radius:50%;border:1.5px solid var(--line);display:grid;place-items:center;color:var(--primary);text-decoration:none}
.socials svg{width:20px;height:20px}
.jump{display:flex;gap:8px;overflow:auto;padding:8px 20px 20px;scrollbar-width:none}
.jump a{flex:none;display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border-radius:999px;border:1px solid var(--line);text-decoration:none;font-size:15px;font-weight:600}
.wrap{width:min(1080px,calc(100% - 40px));margin:0 auto}
section{padding:28px 0 8px}
h2{font-size:clamp(34px,8vw,52px);margin-bottom:12px}
.lead,.prose p{font-size:18px;max-width:38rem}
.prose a,.visit a{color:var(--primary)}
.services{list-style:none;padding:0;margin:18px 0 0}
.services li{display:flex;justify-content:space-between;gap:16px;align-items:baseline;padding:16px 0;border-top:1px solid var(--line)}
.services li:last-child{border-bottom:1px solid var(--line)}
.services strong{font-family:var(--serif);font-size:clamp(22px,4vw,30px);font-weight:560}
.services span{color:var(--muted);white-space:nowrap}
.bookline{margin:18px 0 0}
.gallery{display:grid;grid-template-columns:1fr;gap:10px;margin-top:16px}
.gallery button{padding:0;border:0;background:transparent;cursor:pointer;border-radius:var(--radius)}
.gallery img{width:100%;height:240px;object-fit:cover;border-radius:var(--radius)}
.quotes{display:grid;gap:12px;margin-top:8px}
blockquote{margin:0;padding:18px 18px 16px;background:#fff;border-radius:var(--radius);border-top:3px solid var(--accent)}
blockquote p{margin:0;font-family:var(--serif);font-size:clamp(22px,4vw,28px);line-height:1.25}
blockquote footer{margin-top:10px;color:var(--muted);font-family:var(--sans);font-size:15px}
.visit-grid,.hours{display:grid;gap:8px}
.hours{list-style:none;padding:0;margin:12px 0 0}
.hours li{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--line)}
.place{font-size:clamp(26px,6vw,36px);font-family:var(--serif);line-height:1.15;margin:0 0 8px}
.inside{margin-top:14px}
.faq details{border-top:1px solid var(--line)}
.faq details:last-child{border-bottom:1px solid var(--line)}
.faq summary{min-height:52px;display:flex;align-items:center;font-weight:600;cursor:pointer}
.faq p{margin:0 0 14px;max-width:38rem}
.foot{margin-top:28px;padding:28px 0 96px;border-top:1px solid var(--line);color:var(--muted)}
.foot strong{color:var(--ink);font-family:var(--serif);font-size:22px;font-weight:560}
.preview-note{font-size:14px}
.dock{position:fixed;left:0;right:0;bottom:0;z-index:30;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--paper) 92%,transparent);border-top:1px solid var(--line);backdrop-filter:blur(12px)}
.dock .book{width:100%}
dialog{border:0;padding:0;background:transparent;max-width:min(92vw,880px)}
dialog::backdrop{background:rgba(20,12,8,.72)}
dialog img{width:100%;height:auto;border-radius:12px}
dialog button{min-height:44px;margin-bottom:8px;border:0;border-radius:999px;padding:0 14px;background:#fff;color:var(--ink);font:600 15px var(--sans)}
.site[data-style="editorial"]{--serif:"Fraunces",Georgia,serif;--sans:Outfit,system-ui,sans-serif;--radius:2px}
.site[data-style="modern"]{--serif:Outfit,system-ui,sans-serif;--sans:Outfit,system-ui,sans-serif;--radius:18px}
.site[data-style="modern"] h1,.site[data-style="modern"] h2,.site[data-style="modern"] .tag,.site[data-style="modern"] .place,.site[data-style="modern"] .services strong{font-weight:600;letter-spacing:-.03em}
@media(min-width:800px){
  .nav{display:flex;gap:4px;margin-left:auto}
  .nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 10px;text-decoration:none;font-weight:600}
  .top .book{margin-left:8px}
  .jump{display:none}
  .hero{display:grid;grid-template-columns:.92fr 1.08fr;min-height:calc(100svh - 68px);align-items:stretch}
  .site[data-flip="right"] .hero-photo{order:2}
  .hero-photo{position:relative;height:auto;min-height:640px}
  .hero-photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .hero-copy{display:flex;flex-direction:column;justify-content:center;padding:56px 64px}
  .hero h1{font-size:clamp(64px,6vw,88px)}
  .gallery{grid-template-columns:1.2fr .8fr}
  .gallery img{height:420px}
  .dock{display:none}
  .foot{padding-bottom:48px}
  section{padding-top:64px}
}
`;

export function renderSite(site) {
  const url = siteUrl(site);
  const faqs = faqsFor(site);
  const book = String(site.bookingUrl || "").trim();
  const external = /^https?:/i.test(book);
  const bookTag = book
    ? `<a class="book" href="${esc(book)}"${external ? ' target="_blank" rel="noopener"' : ""}>Book now</a>`
    : "";
  const jumps = [["#about", "About"], ["#services", "Services"]];
  if ((site.portfolio || []).length) jumps.push(["#portfolio", "Portfolio"]);
  if ((site.reviews || []).length) jumps.push(["#reviews", "Reviews"]);
  jumps.push(["#visit", "Visit"], ["#faq", "FAQ"]);
  const portrait = site.portrait || {};
  const title = site.businessName + " | " + (site.specialty || "Beauty") + " in Summerville, SC";
  const description = stripMoney(site.bio).slice(0, 155);
  const phoneBlock = site.showPhone && site.phone
    ? `<p><a href="tel:${esc(String(site.phone).replace(/[^\d+]/g, ""))}">${esc(site.phone)}</a></p>`
    : "";
  const reviews = (site.reviews || []).filter((item) => stripMoney(item.quote) && stripMoney(item.name));
  const hours = (site.hours || []).map(hourLine);
  const font = FONTS[site.style] || FONTS.editorial;
  const sample = site.sample ? `<p class="preview-note">Template sample. Not a live business.</p>` : `<p class="preview-note">Template preview on an example domain. Not the live site yet.</p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}/">
${site.indexable ? '<meta name="robots" content="index, follow">' : '<meta name="robots" content="noindex, nofollow">'}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.businessName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}/">
<meta property="og:locale" content="en_US">
${portrait.src ? `<meta property="og:image" content="${esc(url + "/" + portrait.src)}">\n<meta property="og:image:alt" content="${esc(portrait.alt || site.businessName)}">` : ""}
<meta name="twitter:card" content="${portrait.src ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${portrait.src ? `<meta name="twitter:image" content="${esc(url + "/" + portrait.src)}">` : ""}
<meta name="theme-color" content="${esc(site.colors.paper)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${font}">
${portrait.src ? `<link rel="preload" as="image" href="${esc(portrait.src)}">` : ""}
<link rel="icon" href="${esc(site.logo || "logo.svg")}">
<script type="application/ld+json">
${schema(site, faqs)}
</script>
<style>${CSS}
.site{--paper:${site.colors.paper};--ink:${site.colors.ink};--primary:${site.colors.primary};--deep:${site.colors.primary};--accent:${site.colors.accent};--muted:color-mix(in srgb,var(--ink) 62%,var(--paper));--line:color-mix(in srgb,var(--primary) 22%,transparent);--wash:color-mix(in srgb,var(--primary) 8%,var(--paper))}
</style>
</head>
<body>
<div class="site" data-style="${esc(site.style || "editorial")}" data-flip="${esc(site.flip || "left")}">
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="brand" href="#top" aria-label="${esc(site.businessName)} home"><img src="${esc(site.logo)}" alt="" width="200" height="40"></a>
  <nav class="nav" aria-label="On this page">${jumps.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join("")}</nav>
  ${bookTag}
</header>
<main id="main">
  <section class="hero" id="top">
    <figure class="hero-photo">${portrait.src ? `<img src="${esc(portrait.src)}" alt="${esc(portrait.alt || site.businessName)}" width="${Number(portrait.width) || 800}" height="${Number(portrait.height) || 1000}" style="object-position:${esc(portrait.position || "50% 20%")}" fetchpriority="high" decoding="async">` : ""}</figure>
    <div class="hero-copy">
      <p class="eyebrow">${esc(site.specialty || "Summerville")} · Summerville, SC</p>
      <h1>${esc(site.businessName)}</h1>
      <p class="tag">${esc(stripMoney(site.tagline))}</p>
      <p class="who">${esc(site.ownerName)}${site.suite ? " · " + esc(site.suite) : ""}</p>
      <div class="hero-actions">${bookTag}${socialLinks(site)}</div>
      ${site.acceptingNewClients ? '<p class="accept">Accepting new clients</p>' : ""}
    </div>
  </section>
  <nav class="jump" aria-label="On this page">${jumps.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join("")}</nav>
  <section id="about"><div class="wrap prose">
    <h2>About</h2>
    <p class="lead">${esc(stripMoney(site.bio))}</p>
    <p>${esc(site.ownerName)} sees clients one-on-one at ${esc(site.businessName)}, ${esc(site.suite)}, inside <a href="${STUDIO}">Oh La La Salon &amp; Studios</a> at ${esc(addressLine(site))}.</p>
    ${(site.languages || []).length ? `<p>${esc(String(site.ownerName).split(/\s+/)[0])} speaks ${esc(listJoin(site.languages))}.</p>` : ""}
  </div></section>
  <section id="services"><div class="wrap">
    <h2>Services</h2>
    <p>${esc(site.businessName)} is in Summerville for ${esc((site.specialty || "beauty").toLowerCase())}.</p>
    <ul class="services">${(site.services || []).map((item) => `<li><strong>${esc(stripMoney(item.name))}</strong>${item.duration ? `<span>${esc(stripMoney(item.duration))}</span>` : ""}</li>`).join("")}</ul>
    ${book ? `<p class="bookline">${bookTag.replace("Book now", "Book with " + esc(String(site.ownerName).split(/\s+/)[0]))}</p>` : ""}
  </div></section>
  ${(site.portfolio || []).length ? `<section id="portfolio"><div class="wrap">
    <h2>Portfolio</h2>
    <div class="gallery">${site.portfolio.map((item, index) => `<button type="button" data-full="${esc(item.src)}" aria-label="Open photo ${index + 1}"><img src="${esc(item.src)}" alt="${esc(item.alt || "Work by " + site.businessName)}" width="${Number(item.width) || 800}" height="${Number(item.height) || 800}" loading="lazy" decoding="async"></button>`).join("")}</div>
  </div></section>` : ""}
  ${reviews.length ? `<section id="reviews"><div class="wrap">
    <h2>Reviews</h2>
    <div class="quotes">${reviews.map((item) => `<blockquote><p>${esc(stripMoney(item.quote))}</p><footer>${esc(stripMoney(item.name))}</footer></blockquote>`).join("")}</div>
  </div></section>` : ""}
  <section id="visit"><div class="wrap">
    <h2>Visit</h2>
    <p class="place">${esc(addressLine(site))}</p>
    <p class="inside">Located inside <a href="${STUDIO}">Oh La La Salon &amp; Studios</a>.</p>
    ${phoneBlock}
    ${hours.length ? `<ul class="hours">${hours.map((line) => { const [day, rest] = line.split(": "); return `<li><span>${esc(day)}</span><span>${esc(rest)}</span></li>`; }).join("")}</ul>` : ""}
    <p class="bookline"><a class="book" href="${esc(directions(site))}" target="_blank" rel="noopener">Directions</a></p>
  </div></section>
  <section id="faq" class="faq"><div class="wrap">
    <h2>FAQ</h2>
    ${faqs.map((item) => `<details><summary>${esc(item.question)}</summary><p>${esc(item.answer)}</p></details>`).join("")}
  </div></section>
</main>
<footer class="foot"><div class="wrap">
  <p><strong>${esc(site.businessName)}</strong></p>
  <p>${esc(addressLine(site))}</p>
  <p>Located inside <a href="${STUDIO}">Oh La La Salon &amp; Studios</a>.</p>
  ${socialLinks(site)}
  ${sample}
</div></footer>
${book ? `<div class="dock">${bookTag}</div>` : ""}
<dialog id="light"><button type="button">Close</button><img alt=""></dialog>
</div>
<script>
(function(){
  var light=document.getElementById("light");
  var img=light&&light.querySelector("img");
  document.querySelectorAll(".gallery button").forEach(function(btn){
    btn.addEventListener("click",function(){
      if(!light||!img) return;
      img.src=btn.getAttribute("data-full");
      img.alt=btn.querySelector("img")?btn.querySelector("img").alt:"";
      if(light.showModal) light.showModal();
    });
  });
  if(light){
    light.querySelector("button").addEventListener("click",function(){light.close();});
    light.addEventListener("click",function(e){if(e.target===light) light.close();});
  }
})();
</script>
</body>
</html>`;
  return { html, faqs, url };
}

export function renderRobots(site) {
  const url = siteUrl(site);
  if (!site.indexable) return "User-agent: *\nDisallow: /\n";
  return "User-agent: *\nAllow: /\n\nSitemap: " + url + "/sitemap.xml\n";
}

export function renderSitemap(site) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${esc(siteUrl(site))}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>\n</urlset>\n`;
}

export function renderLlms(site) {
  const services = (site.services || []).map((item) => stripMoney(item.name)).filter(Boolean);
  const lines = [
    "# " + site.businessName,
    "",
    "> " + site.ownerName + " sees clients one-on-one at " + site.businessName + ", " + site.suite + ", inside Oh La La Salon & Studios, " + addressLine(site) + ". Prices are not listed. Appointments are booked with " + site.ownerName.split(/\s+/)[0] + ".",
    "",
    "## Location",
    "",
    addressLine(site) + ". Located inside Oh La La Salon & Studios: " + STUDIO,
    "",
    "## Services",
    "",
    services.length ? services.map((name) => "- " + name).join("\n") : "Services are listed on the website.",
    "",
    "## Hours",
    "",
    ...(site.hours || []).map(hourLine),
    "",
  ];
  if ((site.languages || []).length) lines.push("Languages: " + site.languages.join(", "), "");
  return lines.join("\n");
}
