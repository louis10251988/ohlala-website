import { header, footer, cssHref, fontHref } from "../../scripts/chrome.mjs";
import { CATEGORIES, bookNowHref, hexColor, normalizeHours, stripMoney, stylePreset } from "../api/pros-data.js";
import { isHairCategory } from "../api/business-types.js";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function initials(name) {
  return String(name || "").split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function directionsUrl(suite) {
  const query = ["Oh La La Salon & Studios", suite, "4498 Ladson Rd, Summerville, SC 29485"].filter(Boolean).join(" ");
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
}

function toMinutes(match) {
  let hour = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hour += 12;
  return hour * 60 + Number(match[2] || 0);
}

export function openNow(hours, now = new Date()) {
  if (!hours || !hours.length) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = (parts.find((part) => part.type === "weekday") || {}).value || "";
  const hour = Number((parts.find((part) => part.type === "hour") || {}).value || 0);
  const minute = Number((parts.find((part) => part.type === "minute") || {}).value || 0);
  const line = hours.find((item) => item.toLowerCase().startsWith(weekday.toLowerCase()));
  if (!line) return null;
  if (/closed/i.test(line)) return false;
  const times = [...line.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/gi)];
  if (times.length < 2) return null;
  const start = toMinutes(times[0]);
  const end = toMinutes(times[1]);
  const current = (hour % 24) * 60 + minute;
  return current >= start && current < end;
}

function absoluteUrl(value) {
  if (!value) return "";
  if (/^https?:/i.test(value)) return value;
  if (value.startsWith("/")) return "https://ohlalasalonstudio.com" + value;
  return "";
}

function clipText(value, max) {
  const text = stripMoney(value).replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1).replace(/\s+\S*$/, "").trim();
  return (cut || text.slice(0, max - 1).trim()) + "…";
}

function listJoin(items) {
  const list = (items || []).filter(Boolean);
  if (list.length <= 1) return list[0] || "";
  if (list.length === 2) return list[0] + " and " + list[1];
  return list.slice(0, -1).join(", ") + ", and " + list[list.length - 1];
}

function visibleServices(pro) {
  const parsed = (pro.services || []).map((item) => {
    if (!item) return null;
    const name = stripMoney(typeof item === "string" ? item : item.name);
    const duration = stripMoney(typeof item === "string" ? "" : item.duration);
    if (!name) return null;
    return duration ? { name, duration } : { name };
  }).filter(Boolean);
  if (parsed.length) return parsed;
  return (pro.categories || [])
    .map((slug) => stripMoney(CATEGORIES[slug] || slug))
    .filter(Boolean)
    .map((name) => ({ name }));
}

function hourLines(pro) {
  const source = Array.isArray(pro.hours) ? pro.hours : (pro.hours ? [pro.hours] : []);
  return normalizeHours(source).map((line) => {
    const day = String(line).split(":")[0];
    const body = String(line).split(":").slice(1).join(":");
    if (!day || /\d/.test(body)) return line;
    return day.trim() + ": Closed";
  });
}

const ACTION_ICONS = {
  Instagram: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16.5" cy="7.5" r="1" fill="currentColor"/></svg>',
  TikTok: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14.2 3.5c.4 2.2 1.7 3.7 3.8 4v2.2c-1.4 0-2.6-.4-3.8-1.2v6.2a4.8 4.8 0 1 1-4.8-4.8c.3 0 .5 0 .8.1v2.3a2.5 2.5 0 1 0 1.8 2.4V3.5h2.2z"/></svg>',
  Facebook: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8.5h2.5V6H14c-2 0-3.5 1.6-3.5 3.6V11H8.5v2.5H10.5V20h2.6v-6.5h2.3l.3-2.5H13.1v-1.6c0-.5.4-.9.9-.9z"/></svg>',
  Share: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="6.5" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="17.5" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m8 11 7-3.5M8 13l7 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};

function actionControl(item) {
  const cls = "btn tenant-action " + (item.primary ? "btn-primary" : "btn-outline");
  const icon = ACTION_ICONS[item.label] || "";
  const body = icon + `<span class="tenant-action-label">${esc(item.label)}</span>`;
  if (item.share) {
    return `<button class="${cls} tenant-share-btn" type="button" data-url="${esc(item.url)}" data-title="${esc(item.shareTitle)}" aria-label="${esc(item.label)}" title="${esc(item.label)}">${body}</button>`;
  }
  const extra = /^https?:/i.test(item.href) ? ' target="_blank" rel="noopener"' : "";
  return `<a class="${cls}" href="${esc(item.href)}"${extra} aria-label="${esc(item.label)}" title="${esc(item.label)}">${body}</a>`;
}

function contactPlan(pro) {
  const book = bookNowHref(pro);
  const hero = [];
  if (book) hero.push({ label: "Book now", href: book, primary: true });
  if (pro.instagram) hero.push({ label: "Instagram", href: pro.instagram });
  if (pro.tiktok) hero.push({ label: "TikTok", href: pro.tiktok });
  if (pro.facebook) hero.push({ label: "Facebook", href: pro.facebook });
  return { book, hero };
}

const BEAUTY = new Set([
  "Nails", "Lashes", "Brows", "Threading", "Waxing", "Sugaring",
  "Laser hair removal / electrolysis", "Skin care", "Spa", "Med spa / aesthetics",
  "Body contouring", "Beauty enhancements", "Makeup", "Permanent makeup / microblading",
  "Tattoo", "Tattoo removal", "Piercing & jewelry", "Tanning", "Teeth whitening",
]);

function placeTypes(categories) {
  const labels = (categories || []).map((cat) => CATEGORIES[cat] || cat);
  if (labels.some((cat) => isHairCategory(cat))) return ["HairSalon", "LocalBusiness"];
  if (labels.some((cat) => BEAUTY.has(cat))) return ["BeautySalon", "LocalBusiness"];
  return ["HealthAndBeautyBusiness", "LocalBusiness"];
}

function schemaClock(match) {
  let hour = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hour += 12;
  const minute = String(match[2] || "00").padStart(2, "0");
  return String(hour).padStart(2, "0") + ":" + minute;
}

const DAY_CODE = {
  Monday: "Mo", Tuesday: "Tu", Wednesday: "We", Thursday: "Th",
  Friday: "Fr", Saturday: "Sa", Sunday: "Su",
};

function openingHours(lines) {
  const specs = [];
  const text = [];
  for (const line of lines) {
    const day = String(line).match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*:\s*(.+)$/i);
    if (!day || /closed/i.test(day[2])) continue;
    const times = [...day[2].matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/gi)];
    if (times.length < 2) continue;
    const name = day[1].toLowerCase();
    const dayName = name.slice(0, 1).toUpperCase() + name.slice(1);
    const opens = schemaClock(times[0]);
    const closes = schemaClock(times[1]);
    specs.push({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: dayName,
      opens,
      closes,
    });
    if (DAY_CODE[dayName]) text.push(DAY_CODE[dayName] + " " + opens + "-" + closes);
  }
  return { specs, text };
}

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((value) => {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function mix(hex, toward, amount) {
  const left = parseInt(hex.slice(1), 16);
  const right = parseInt(toward.slice(1), 16);
  const parts = [16, 8, 0].map((shift, index) => {
    const a = (left >> shift) & 255;
    const b = (right >> [16, 8, 0][index]) & 255;
    return Math.round(a + (b - a) * amount);
  });
  return "#" + parts.map((value) => value.toString(16).padStart(2, "0")).join("");
}

function brandStyle(pro) {
  const picked = hexColor(pro.primaryColor);
  const accentPicked = hexColor(pro.accentColor);
  const primary = picked && luminance(picked) <= 0.45 ? picked : "#5D1A3A";
  const accent = accentPicked || (picked && picked !== primary ? picked : mix(primary, "#ffffff", 0.72));
  const wash = luminance(accent) >= 0.82 ? accent : mix(accent, "#ffffff", 0.7);
  const deep = mix(primary, "#000000", 0.28);
  const style = stylePreset(pro.style);
  return {
    style,
    primary,
    attr: `--burgundy:${primary};--deep:${deep};--blush:${wash};--pro-accent:${accent};--pro-on:#ffffff`,
  };
}

const EXTRA_FONTS = {
  editorial: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&display=swap",
  modern: "https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700&display=swap",
  soft: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&display=swap",
};

function metaDescription(pro, specialty, city, services) {
  if (pro.seoDescription) return clipText(pro.seoDescription, 160);
  const where = [pro.suite, "Oh La La Salon & Studios", city + ", SC"].filter(Boolean).join(", ");
  const names = services.slice(0, 3).map((item) => item.name).filter(Boolean);
  const offer = names.length ? " Services include " + names.join(", ") + "." : "";
  const bio = stripMoney(pro.bio);
  const lead = bio || (pro.name + (specialty ? ", " + specialty : "") + ", sees clients one-on-one at " + where + ".");
  const withPlace = bio && !/summerville/i.test(bio) ? lead + " " + where + "." : lead;
  return clipText(withPlace + offer, 155);
}

function photoAlt(pro, city, kind, index) {
  const place = "Oh La La Salon & Studios in " + city;
  if (pro.isPreviewSample) {
    if (kind === "cover") return "Sample cover photo for " + pro.name + " at " + place;
    if (kind === "portrait") return "Sample portrait for " + pro.name + " at " + place;
    return "Sample portfolio photo " + (index + 1) + " for " + pro.name + " at " + place;
  }
  if (kind === "cover") return "Cover photo for " + pro.name + " at " + place;
  if (kind === "portrait") return "Photo of " + pro.name;
  return "Work by " + pro.name + " at " + place + ", photo " + (index + 1);
}

function factualCopy(pro, specialty, services, first) {
  const business = stripMoney(pro.businessName || "");
  const suite = pro.suite || "a private suite";
  const kind = specialty || "Beauty and wellness";
  const brand = business || pro.name;
  const specs = (pro.specialties || []).map((item) => stripMoney(item)).filter(Boolean);
  const langs = (pro.languages || []).filter(Boolean);
  const names = services.map((item) => item.name).filter(Boolean);
  const sentences = [
    pro.name + " sees clients one-on-one at " + brand + ", " + suite + ", inside Oh La La Salon & Studios at 4498 Ladson Rd, Summerville, SC 29485.",
    kind + " is the focus. Suite access at the building is open 24 hours, and appointment times are set by " + first + ".",
  ];
  if (specs.length) sentences.push("Specialties include " + listJoin(specs) + ".");
  if (names.length) sentences.push("Services include " + listJoin(names.slice(0, 8)) + ".");
  if (langs.length) sentences.push(first + " speaks " + listJoin(langs) + ".");
  return sentences;
}

function buildFaqs(pro, services, hours, book, first) {
  const suite = pro.suite || "a private suite";
  const business = stripMoney(pro.businessName || "");
  const brand = business ? business + ", " : "";
  const items = [{
    question: "Where does " + pro.name + " work?",
    answer: pro.name + " works at " + brand + suite + " inside Oh La La Salon & Studios, 4498 Ladson Rd, Summerville, SC 29485.",
  }];
  if (services.length) {
    items.push({
      question: "What services does " + first + " offer in Summerville?",
      answer: first + " offers " + listJoin(services.map((item) => item.name).slice(0, 8)) + " at Oh La La Salon & Studios in Summerville. Prices are not listed on this page.",
    });
  }
  if (book) {
    items.push({
      question: "How do I book with " + first + "?",
      answer: "Use Book now on this page. You book directly with " + first + ". Oh La La does not book appointments for this suite. The studio leasing line is (843) 420-9965.",
    });
  }
  if ((pro.languages || []).length) {
    items.push({
      question: "Which languages does " + first + " speak?",
      answer: first + " speaks " + listJoin(pro.languages) + ".",
    });
  }
  if (hours.length) {
    items.push({
      question: "What are " + first + "'s appointment hours?",
      answer: "Appointment hours at the suite: " + hours.join("; ") + ". The building is open for suite access 24 hours.",
    });
  }
  if ((pro.payments || []).length) {
    items.push({
      question: "Which payments does " + first + " accept?",
      answer: first + " accepts " + listJoin(pro.payments) + ". Prices are not listed on this page.",
    });
  }
  const seen = new Set(items.map((item) => item.question.toLowerCase()));
  for (const item of pro.faqs || []) {
    const question = stripMoney(item.question);
    const answer = stripMoney(item.answer);
    if (!question || !answer || seen.has(question.toLowerCase())) continue;
    seen.add(question.toLowerCase());
    items.push({ question, answer });
  }
  return items;
}

export function renderProfile(pro, others) {
  const studio = pro.studio || {};
  const city = studio.city || studio.name || "Summerville";
  const region = studio.region || "SC";
  const suite = pro.suite || "";
  const business = stripMoney(pro.businessName || "");
  const specialty = stripMoney(((pro.categories || []).map((slug) => CATEGORIES[slug] || slug).filter(Boolean)[0]) || "");
  const services = visibleServices(pro);
  const hours = hourLines(pro);
  const plan = contactPlan(pro);
  const first = String(pro.name || "this pro").split(/\s+/)[0];
  const brand = brandStyle(pro);
  const locationPath = studio.page || "/locations/summerville";
  const locationUrl = "https://ohlalasalonstudio.com" + locationPath;
  const canonical = "https://ohlalasalonstudio.com" + pro.profilePath;
  const titleCore = pro.name + (suite ? " (" + suite + ")" : "");
  const autoTitle = titleCore + " | " + (business || specialty || ("Oh La La " + city)) + " | Oh La La Salon & Studios";
  const title = stripMoney(pro.seoTitle) || autoTitle;
  const description = metaDescription(pro, specialty, city, services);
  const facts = factualCopy(pro, specialty, services, first);
  const faqs = buildFaqs(pro, services, hours, plan.book, first);
  const reviews = (pro.reviews || []).map((item) => ({
    quote: stripMoney(item.quote),
    name: stripMoney(item.name),
  })).filter((item) => item.quote && item.name);
  const photoUrl = absoluteUrl(pro.photo);
  const coverUrl = absoluteUrl(pro.cover);
  const shareUrl = pro.isPreviewSample ? "" : canonical;
  const actions = plan.hero.concat([{ label: "Share", share: true, url: shareUrl || canonical, shareTitle: pro.name }]);
  const heroActions = `<div class="tenant-actions" role="group" aria-label="Book or follow ${esc(pro.name)}">${actions.map(actionControl).join("")}</div>`;
  const sticky = plan.book
    ? `<div class="tenant-bar" role="region" aria-label="Book with ${esc(pro.name)}"><a class="btn btn-primary" href="${esc(plan.book)}"${/^https?:/i.test(plan.book) ? ' target="_blank" rel="noopener"' : ""}>Book now</a></div>`
    : "";
  const lcp = pro.cover || pro.photo || "";
  const portrait = pro.photo
    ? `<img src="${esc(pro.photo)}" alt="${esc(photoAlt(pro, city, "portrait"))}" width="640" height="640" sizes="(min-width: 800px) 280px, 54vw" decoding="async"${lcp === pro.photo ? ' fetchpriority="high"' : ""}>`
    : `<span class="tenant-initials" aria-hidden="true">${esc(initials(pro.name))}</span>`;
  const cover = pro.cover
    ? `<img class="tenant-cover-img" src="${esc(pro.cover)}" alt="${esc(photoAlt(pro, city, "cover"))}" width="1600" height="900" sizes="100vw" decoding="async" fetchpriority="high">`
    : "";
  const logo = pro.logo
    ? `<p class="tenant-logo"><img src="${esc(pro.logo)}" alt="${esc((business || pro.name) + " logo")}" width="180" height="48" decoding="async"></p>`
    : "";
  const accepting = pro.acceptingNewClients ? `<p class="tenant-accept">Accepting new clients</p>` : "";
  const sampleNote = pro.isPreviewSample ? `<p class="tenant-sample">Preview sample. This is not a live tenant.</p>` : "";
  const tagline = stripMoney(pro.tagline) ? `<p class="tenant-tagline">${esc(stripMoney(pro.tagline))}</p>` : "";
  const serviceHtml = services.length
    ? `<section class="tenant-block" id="services"><h2>Services</h2><p>These are the services ${esc(first)} offers in Summerville. Prices are not listed here.</p><ul class="tenant-services">${services.map((item) => `<li><span class="tenant-svc-name">${esc(item.name)}</span>${item.duration ? `<span class="tenant-svc-time">${esc(item.duration)}</span>` : ""}</li>`).join("")}</ul>${plan.book ? `<p class="tenant-bookline"><a href="${esc(plan.book)}"${/^https?:/i.test(plan.book) ? ' target="_blank" rel="noopener"' : ""}>Book with ${esc(first)}</a></p>` : ""}</section>`
    : "";
  const bio = stripMoney(pro.bio);
  const about = `<section class="tenant-block tenant-bio" id="about"><h2>About</h2>${bio ? `<p>${esc(bio)}</p>` : ""}<p>${esc(pro.name)} sees clients one-on-one at ${esc(business || pro.name)}, ${esc(suite || "a private suite")}, inside <a href="${esc(locationPath)}">Oh La La Salon &amp; Studios in Summerville</a> at 4498 Ladson Rd, Summerville, SC 29485.</p>${facts.slice(1).map((line) => `<p>${esc(line)}</p>`).join("")}</section>`;
  const trustBits = [
    "Private suite, one client at a time",
    "You book directly with " + first,
  ];
  if ((pro.languages || []).length) trustBits.push("Languages: " + pro.languages.join(", "));
  if ((pro.payments || []).length) trustBits.push("Payment: " + pro.payments.join(", "));
  const trust = `<section class="tenant-block"><h2>Good to know</h2><ul class="tenant-trust">${trustBits.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`;
  const open = openNow(hours);
  const openBadge = open === true ? `<span class="tenant-open">Open now</span>` : open === false ? `<span class="tenant-closed">Closed now</span>` : "";
  const hoursHtml = hours.length
    ? `<section class="tenant-block" id="hours"><h2>Appointment hours ${openBadge}</h2><ul class="tenant-hours">${hours.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`
    : "";
  const gallery = pro.photos && pro.photos.length
    ? `<section class="tenant-block" id="portfolio"><h2>Portfolio</h2><div class="tenant-gallery">${pro.photos.map((src, index) => `<button class="tenant-shot" type="button" data-full="${esc(src)}" aria-label="Open portfolio photo ${index + 1}"><img src="${esc(src)}" alt="${esc(photoAlt(pro, city, "work", index))}" width="800" height="800" sizes="(min-width: 800px) 320px, 46vw" loading="lazy" decoding="async"></button>`).join("")}</div></section>`
    : "";
  const reviewHtml = reviews.length
    ? `<section class="tenant-block" id="reviews"><h2>Reviews</h2><div class="tenant-quotes">${reviews.map((item) => `<figure class="tenant-quote"><blockquote>${esc(item.quote)}</blockquote><figcaption>${esc(item.name)}</figcaption></figure>`).join("")}</div></section>`
    : "";
  const faqHtml = `<section class="tenant-block tenant-faq" id="faq"><h2>FAQ</h2>${faqs.map((item) => `<details><summary>${esc(item.question)}</summary><p>${esc(item.answer)}</p></details>`).join("")}</section>`;
  const jumps = [
    ["#about", "About"],
    services.length ? ["#services", "Services"] : null,
    gallery ? ["#portfolio", "Portfolio"] : null,
    reviews.length ? ["#reviews", "Reviews"] : null,
    hours.length ? ["#hours", "Hours"] : null,
    ["#visit", "Location"],
    ["#faq", "FAQ"],
  ].filter(Boolean);
  const jumpNav = `<nav class="tenant-jump" aria-label="On this page">${jumps.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join("")}</nav>`;
  const catLabel = specialty.toLowerCase();
  const othersHtml = others && others.length
    ? `<section class="tenant-block"><h2>More ${catLabel ? esc(catLabel) + " " : ""}pros in Summerville</h2><ul class="tenant-others">${others.map((item) => `<li><a href="${esc(item.profilePath)}">${esc(item.name)}${item.suite ? " · " + esc(item.suite) : ""}</a></li>`).join("")}</ul></section>`
    : "";
  const maps = studio.directions || directionsUrl(suite);
  const lat = Number(studio.lat);
  const lng = Number(studio.lng);
  const map = Number.isFinite(lat) && Number.isFinite(lng)
    ? `<div id="proMap" class="mini-map" data-lat="${lat}" data-lng="${lng}" data-pin="${esc(brand.primary)}" aria-label="Map of Oh La La Salon and Studios in Summerville"></div>`
    : "";
  const hoursSpec = openingHours(hours);
  const street = (studio.street || "4498 Ladson Rd") + (suite ? ", " + suite : "");
  const address = {
    "@type": "PostalAddress",
    streetAddress: street,
    addressLocality: "Summerville",
    addressRegion: "SC",
    postalCode: "29485",
    addressCountry: "US",
  };
  const sameAs = [pro.instagram, pro.facebook, pro.tiktok, pro.website].map(absoluteUrl).filter(Boolean);
  const images = [...new Set([coverUrl, photoUrl, ...(pro.photos || []).map(absoluteUrl)].filter(Boolean))];
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": canonical + "#page",
        url: canonical,
        name: title,
        description,
        mainEntity: { "@id": canonical + "#person" },
        ...(pro.isPreviewSample ? { isPartOf: { "@id": locationUrl + "#studio" } } : {}),
      },
      {
        "@type": "Person",
        "@id": canonical + "#person",
        name: pro.name,
        url: canonical,
        ...(specialty ? { jobTitle: specialty } : {}),
        ...(photoUrl ? { image: photoUrl } : {}),
        description: clipText(facts.join(" "), 400),
        ...(pro.languages && pro.languages.length ? { knowsLanguage: pro.languages } : {}),
        worksFor: { "@id": canonical + "#business" },
        workLocation: { "@id": locationUrl + "#studio" },
      },
      {
        "@type": placeTypes(pro.categories),
        "@id": canonical + "#business",
        name: business || pro.name,
        url: canonical,
        description: clipText(facts.join(" "), 500),
        ...(images.length ? { image: images } : {}),
        address,
        areaServed: { "@type": "City", name: "Summerville" },
        ...(Number.isFinite(lat) && Number.isFinite(lng) ? { geo: { "@type": "GeoCoordinates", latitude: lat, longitude: lng } } : {}),
        ...(hoursSpec.specs.length ? { openingHoursSpecification: hoursSpec.specs, openingHours: hoursSpec.text } : {}),
        ...(sameAs.length ? { sameAs } : {}),
        ...(services.length ? {
          knowsAbout: services.map((item) => item.name),
          hasOfferCatalog: {
            "@type": "OfferCatalog",
            name: "Services",
            itemListElement: services.map((item) => ({
              "@type": "Offer",
              itemOffered: {
                "@type": "Service",
                name: item.name,
                areaServed: "Summerville, SC",
                provider: { "@id": canonical + "#business" },
              },
            })),
          },
        } : {}),
        containedInPlace: { "@id": locationUrl + "#studio" },
        parentOrganization: { "@id": locationUrl + "#studio" },
      },
      {
        "@type": ["HealthAndBeautyBusiness", "LocalBusiness"],
        "@id": locationUrl + "#studio",
        name: "Oh La La Salon & Studios",
        url: locationUrl,
        telephone: "+18434209965",
        image: coverUrl || photoUrl || "https://ohlalasalonstudio.com/images/real/suite-1-desk.webp",
        address: {
          "@type": "PostalAddress",
          streetAddress: "4498 Ladson Rd",
          addressLocality: "Summerville",
          addressRegion: "SC",
          postalCode: "29485",
          addressCountry: "US",
        },
        ...(Number.isFinite(lat) && Number.isFinite(lng) ? { geo: { "@type": "GeoCoordinates", latitude: lat, longitude: lng } } : {}),
      },
      {
        "@type": "FAQPage",
        "@id": canonical + "#faq",
        mainEntity: faqs.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://ohlalasalonstudio.com/" },
          { "@type": "ListItem", position: 2, name: "Locations", item: "https://ohlalasalonstudio.com/locations/" },
          { "@type": "ListItem", position: 3, name: "Summerville", item: locationUrl },
          { "@type": "ListItem", position: 4, name: pro.name, item: canonical },
        ],
      },
      ...(reviews.length ? [{
        "@type": "ItemList",
        name: "Reviews",
        itemListElement: reviews.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Review",
            reviewBody: item.quote,
            author: { "@type": "Person", name: item.name },
            itemReviewed: { "@id": canonical + "#business" },
          },
        })),
      }] : []),
    ],
  };
  const extraFont = EXTRA_FONTS[brand.style]
    ? `<link rel="stylesheet" href="${EXTRA_FONTS[brand.style]}">`
    : "";
  const socialImage = coverUrl || photoUrl;
  const socialAlt = pro.cover ? photoAlt(pro, city, "cover") : (pro.photo ? photoAlt(pro, city, "portrait") : "");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${pro.isPreviewSample ? '<meta name="robots" content="noindex, nofollow">' : '<link rel="canonical" href="' + esc(canonical) + '">\n<meta name="robots" content="index, follow">'}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="Oh La La Salon & Studios">
<meta property="og:locale" content="en_US">
${socialImage ? `<meta property="og:image" content="${esc(socialImage)}">\n<meta property="og:image:alt" content="${esc(socialAlt)}">` : ""}
<meta name="twitter:card" content="${socialImage ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${socialImage ? `<meta name="twitter:image" content="${esc(socialImage)}">\n<meta name="twitter:image:alt" content="${esc(socialAlt)}">` : ""}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${lcp ? `<link rel="preload" as="image" href="${esc(lcp)}">` : ""}
<link rel="stylesheet" href="${cssHref}">
<link rel="stylesheet" href="${fontHref}">
${extraFont}
<script type="application/ld+json">
${JSON.stringify(graph).replace(/</g, "\\u003c")}
</script>
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
</head>
<body>
${header("locations")}
<div class="tenant-shell${plan.book ? " has-book" : ""}" data-style="${esc(brand.style)}" style="${esc(brand.attr)}">
  <div class="tenant-cover">${cover}</div>
  <main id="main" class="tenant-page">
    <header class="tenant-hero">
      <div class="wrap tenant-hero-in">
        <div class="tenant-photo">${portrait}</div>
        <div class="tenant-id">
          <p class="crumbs"><a href="/">Home</a> / <a href="/locations/">Locations</a> / <a href="${esc(locationPath)}">${esc(city)}</a></p>
          ${sampleNote}
          ${logo}
          ${specialty ? `<p class="tenant-specialty">${esc(specialty)}</p>` : ""}
          <h1>${esc(pro.name)}</h1>
          ${tagline}
          <p class="tenant-kicker">${suite ? `<span class="tenant-suite-badge">${esc(suite)}</span>` : ""}${business ? `<span>${esc(business)}</span>` : ""}</p>
          <p class="tenant-city">${esc(city)}, ${esc(region)}</p>
          ${accepting}
          ${heroActions}
          ${jumpNav}
        </div>
      </div>
    </header>
    <div class="wrap tenant-body">
      ${about}
      ${serviceHtml}
      ${gallery}
      ${reviewHtml}
      ${trust}
      ${hoursHtml}
      <section class="tenant-block" id="visit">
        <h2>Location</h2>
        <p class="tenant-place">Oh La La Salon &amp; Studios</p>
        <p>${esc(pro.name)} works in ${esc(suite || "a private suite")} at <a href="${esc(locationPath)}">4498 Ladson Rd, Summerville, SC 29485</a>.</p>
        <p>Suite access is open 24 hours, 7 days a week. Appointment times are up to ${esc(first)}.</p>
        <p>Suite leasing: <a href="tel:+18434209965">(843) 420-9965</a>. This number is for leasing a suite, not for booking with ${esc(first)}.</p>
        <p class="tenant-back"><a href="${esc(locationPath)}">Back to the Summerville studio</a></p>
        ${map}
        <p><a class="btn btn-outline" href="${esc(maps)}" target="_blank" rel="noopener">Directions</a></p>
      </section>
      ${faqHtml}
      <p class="tenant-rent">Are you a beauty pro? <a href="/#tour">Rent a suite</a> at Oh La La in Summerville.</p>
      ${othersHtml}
    </div>
  </main>
  ${sticky}
  <dialog class="tenant-light" id="tenantLight">
    <button class="tenant-light-x" type="button">Close</button>
    <img alt="" width="720" height="720">
  </dialog>
</div>
${footer({ sticky: false })}
<script>
(function(){
  var mapEl=document.getElementById("proMap");
  if(mapEl && "IntersectionObserver" in window){
    function load(src){return new Promise(function(resolve,reject){if(document.querySelector('script[src="'+src+'"]'))return resolve();var el=document.createElement("script");el.src=src;el.onload=resolve;el.onerror=reject;document.body.appendChild(el);});}
    var watch=new IntersectionObserver(function(entries){
      if(!entries.some(function(entry){return entry.isIntersecting;})) return;
      watch.disconnect();
      ["https://unpkg.com/leaflet@1.9.4/dist/leaflet.css","https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css"].forEach(function(href){
        if(document.querySelector('link[href="'+href+'"]')) return;
        var link=document.createElement("link");link.rel="stylesheet";link.href=href;document.head.appendChild(link);
      });
      load("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js")
        .then(function(){return load("https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js");})
        .then(function(){return load("https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js");})
        .then(function(){
          if(mapEl.dataset.ready||!window.L) return;
          mapEl.dataset.ready="1";
          var lat=Number(mapEl.dataset.lat), lng=Number(mapEl.dataset.lng);
          var pin=mapEl.dataset.pin||"#5D1A3A";
          var map=L.map(mapEl,{scrollWheelZoom:false,zoomControl:false}).setView([lat,lng],14);
          L.control.zoom({position:"bottomright"}).addTo(map);
          L.maplibreGL({style:"https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",attributionControl:false}).addTo(map);
          map.attributionControl.addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>');
          var icon=L.divIcon({className:"store-pin",html:'<svg class="pin-svg" viewBox="0 0 36 48" aria-hidden="true"><path d="M18 1C9.2 1 2 8.1 2 17c0 11.2 16 30 16 30s16-18.8 16-30C34 8.1 26.8 1 18 1z" fill="'+pin+'"/><circle cx="18" cy="16" r="4.5" fill="#E8B4A8"/></svg>',iconSize:[36,48],iconAnchor:[18,46]});
          L.marker([lat,lng],{icon:icon}).addTo(map);
          setTimeout(function(){map.invalidateSize();},80);
        });
    },{rootMargin:"240px"});
    watch.observe(mapEl);
  }
  var light=document.getElementById("tenantLight");
  var lightImg=light&&light.querySelector("img");
  var closeBtn=light&&light.querySelector(".tenant-light-x");
  document.querySelectorAll(".tenant-shot").forEach(function(btn){
    btn.addEventListener("click",function(){
      if(!light||!lightImg) return;
      lightImg.src=btn.getAttribute("data-full");
      lightImg.alt=btn.querySelector("img") ? btn.querySelector("img").alt : "";
      if(light.showModal) light.showModal();
      if(closeBtn) closeBtn.focus();
    });
  });
  if(closeBtn) closeBtn.addEventListener("click",function(){ light.close(); });
  if(light) light.addEventListener("click",function(event){ if(event.target===light) light.close(); });
  if(light) light.addEventListener("cancel",function(){ if(lightImg) lightImg.removeAttribute("src"); });
  if(light) light.addEventListener("close",function(){ if(lightImg) lightImg.removeAttribute("src"); });
  document.querySelectorAll(".tenant-share-btn").forEach(function(share){
    share.addEventListener("click",function(){
      var url=share.getAttribute("data-url");
      var title=share.getAttribute("data-title");
      function copied(){
        share.setAttribute("aria-label","Link copied");
        share.setAttribute("title","Link copied");
      }
      if(navigator.share){
        navigator.share({title:title,url:url}).catch(function(err){
          if(err && err.name==="AbortError") return;
          if(navigator.clipboard) navigator.clipboard.writeText(url).then(copied);
        });
        return;
      }
      if(navigator.clipboard) navigator.clipboard.writeText(url).then(copied);
    });
  });
})();
</script>
</body>
</html>`;
}

export function renderMissing() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Profile not available | Oh La La Salon &amp; Studios</title>
<meta name="robots" content="noindex, nofollow">
<link rel="stylesheet" href="${cssHref}">
<link rel="stylesheet" href="${fontHref}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
</head>
<body>
${header("locations")}
<main id="main" class="wrap tenant-missing">
  <h1>This profile is not on the site</h1>
  <p>It may still be in review, or the pro is no longer listed.</p>
  <p><a class="btn btn-primary" href="/locations/summerville">See Summerville pros</a></p>
</main>
${footer({ sticky: false })}
</body>
</html>`;
}
