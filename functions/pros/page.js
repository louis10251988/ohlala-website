import { header, footer, cssHref, fontHref } from "../../scripts/chrome.mjs";
import { CATEGORIES, normalizeHours, stripMoney } from "../api/pros-data.js";
import { isHairCategory } from "../api/business-types.js";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function initials(name) {
  return String(name || "").split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function phoneTel(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10) return "tel:+1" + digits;
  if (digits.length === 11 && digits.startsWith("1")) return "tel:+" + digits;
  if (digits.length >= 7) return "tel:+" + digits;
  return "";
}

function smsHref(value) {
  const tel = phoneTel(value);
  return tel ? tel.replace(/^tel:/, "sms:") : "";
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

function bookingHref(pro) {
  const vagaro = pro.vagaroUrl || "";
  const booking = pro.bookingUrl || "";
  if (booking && vagaro && booking !== vagaro) return booking;
  return vagaro || booking || "";
}

const ACTION_ICONS = {
  Call: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h2.2a1 1 0 0 1 1 .85l.4 2.4a1 1 0 0 1-.5 1L8.6 8.7a12.5 12.5 0 0 0 6.7 6.7l1-1.5a1 1 0 0 1 1-.5l2.4.4a1 1 0 0 1 .85 1V17.5A1.5 1.5 0 0 1 19.5 19 15.5 15.5 0 0 1 5 4.5 1.5 1.5 0 0 1 6.5 3.5H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  Text: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5h14a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9.5L5.5 19v-3.5H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  Instagram: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16.5" cy="7.5" r="1" fill="currentColor"/></svg>',
  TikTok: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14.2 3.5c.4 2.2 1.7 3.7 3.8 4v2.2c-1.4 0-2.6-.4-3.8-1.2v6.2a4.8 4.8 0 1 1-4.8-4.8c.3 0 .5 0 .8.1v2.3a2.5 2.5 0 1 0 1.8 2.4V3.5h2.2z"/></svg>',
  Facebook: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8.5h2.5V6H14c-2 0-3.5 1.6-3.5 3.6V11H8.5v2.5H10.5V20h2.6v-6.5h2.3l.3-2.5H13.1v-1.6c0-.5.4-.9.9-.9z"/></svg>',
  Website: '<svg class="tenant-action-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 12h16M12 4c2.2 2.4 3.3 5.2 3.3 8s-1.1 5.6-3.3 8c-2.2-2.4-3.3-5.2-3.3-8s1.1-5.6 3.3-8z" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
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

function stickyButton(item) {
  const cls = item.primary ? "btn btn-primary" : "btn btn-outline";
  const extra = /^https?:/i.test(item.href) ? ' target="_blank" rel="noopener"' : "";
  return `<a class="${cls}" href="${esc(item.href)}"${extra}>${esc(item.label)}</a>`;
}

function contactPlan(pro) {
  const booking = bookingHref(pro);
  const tel = phoneTel(pro.phone);
  const sms = smsHref(pro.phone);
  const hero = [];
  if (booking) hero.push({ label: "Book now", href: booking, primary: true });
  if (tel) hero.push({ label: "Call", href: tel, primary: !booking });
  if (sms) hero.push({ label: "Text", href: sms, primary: false });
  if (pro.instagram) hero.push({ label: "Instagram", href: pro.instagram, primary: false });
  if (pro.tiktok) hero.push({ label: "TikTok", href: pro.tiktok, primary: false });
  if (pro.facebook) hero.push({ label: "Facebook", href: pro.facebook, primary: false });
  if (pro.website) hero.push({ label: "Website", href: pro.website, primary: false });
  const pick = (label) => hero.find((item) => item.label === label);
  let sticky = [];
  if (booking && tel) sticky = [pick("Book now"), pick("Call")];
  else if (booking && sms) sticky = [pick("Book now"), pick("Text")];
  else if (booking) sticky = [pick("Book now")];
  else if (tel && sms) sticky = [pick("Call"), pick("Text")];
  else if (tel) sticky = [pick("Call")];
  return { hero, sticky: sticky.filter(Boolean) };
}

function schemaClock(match) {
  let hour = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hour += 12;
  const minute = String(match[2] || "00").padStart(2, "0");
  return String(hour).padStart(2, "0") + ":" + minute;
}

function openingHours(lines) {
  const specs = [];
  for (const line of lines) {
    const day = String(line).match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*:\s*(.+)$/i);
    if (!day || /closed/i.test(day[2])) continue;
    const times = [...day[2].matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/gi)];
    if (times.length < 2) continue;
    const name = day[1].toLowerCase();
    specs.push({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: name.slice(0, 1).toUpperCase() + name.slice(1),
      opens: schemaClock(times[0]),
      closes: schemaClock(times[1]),
    });
  }
  return specs;
}

function metaDescription(pro, specialty, city) {
  const where = [pro.suite, "Oh La La Salon & Studios", city].filter(Boolean).join(", ");
  const bio = stripMoney(pro.bio);
  const who = [pro.name, specialty].filter(Boolean).join(", ");
  const lead = bio || (who + " sees clients one-on-one at " + where + ".");
  const withPlace = bio && !new RegExp(city, "i").test(bio) ? lead + " " + where + "." : lead;
  return clipText(withPlace, 155);
}

export function renderProfile(pro, others) {
  const studio = pro.studio || {};
  const city = studio.city || studio.name || "Summerville";
  const region = studio.region || "SC";
  const suite = pro.suite || "";
  const business = stripMoney(pro.businessName || "");
  const specialty = stripMoney(((pro.categories || []).map((slug) => CATEGORIES[slug] || slug).filter(Boolean)[0]) || "");
  const titleCore = pro.name + (suite ? " (" + suite + ")" : "");
  const title = titleCore + " | " + (business || specialty || ("Oh La La " + city)) + " | Oh La La Salon & Studios";
  const description = metaDescription(pro, specialty, city);
  const canonical = "https://ohlalasalonstudio.com" + pro.profilePath;
  const photoUrl = absoluteUrl(pro.photo);
  const services = visibleServices(pro);
  const hours = hourLines(pro);
  const plan = contactPlan(pro);
  const first = String(pro.name || "this pro").split(/\s+/)[0];
  const actions = plan.hero.concat([{ label: "Share", share: true, url: canonical, shareTitle: pro.name }]);
  const heroActions = `<div class="tenant-actions" role="group" aria-label="Contact ${esc(pro.name)}">${actions.map(actionControl).join("")}</div>`;
  const sticky = plan.sticky.length
    ? `<div class="tenant-bar" role="region" aria-label="Contact ${esc(pro.name)}">${plan.sticky.map(stickyButton).join("")}</div>`
    : "";
  const photo = pro.photo
    ? `<img src="${esc(pro.photo)}" alt="${esc(pro.isPreviewSample ? "A private suite at Oh La La " + city : "Photo of " + pro.name)}" width="640" height="640" sizes="280px" decoding="async" fetchpriority="high">`
    : `<span class="tenant-initials" aria-hidden="true">${esc(initials(pro.name))}</span>`;
  const accepting = pro.acceptingNewClients ? `<p class="tenant-accept">Accepting new clients</p>` : "";
  const sampleNote = pro.isPreviewSample ? `<p class="tenant-sample">Preview sample. This is not a live tenant.</p>` : "";
  const serviceHtml = services.length
    ? `<section class="tenant-block"><h2>Services</h2><ul class="tenant-services">${services.map((item) => `<li><span class="tenant-svc-name">${esc(item.name)}</span>${item.duration ? `<span class="tenant-svc-time">${esc(item.duration)}</span>` : ""}</li>`).join("")}</ul></section>`
    : "";
  const bio = stripMoney(pro.bio);
  const about = bio ? `<section class="tenant-block tenant-bio"><h2>About</h2><p>${esc(bio)}</p></section>` : "";
  const facts = [
    "Private suite, one client at a time",
    "You book directly with " + first,
  ];
  if ((pro.languages || []).length) facts.push("Languages: " + pro.languages.join(", "));
  if ((pro.payments || []).length) facts.push("Payment: " + pro.payments.join(", "));
  const trust = `<section class="tenant-block"><h2>Good to know</h2><ul class="tenant-trust">${facts.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`;
  const open = openNow(hours);
  const openBadge = open === true ? `<span class="tenant-open">Open now</span>` : open === false ? `<span class="tenant-closed">Closed now</span>` : "";
  const hoursHtml = hours.length
    ? `<section class="tenant-block"><h2>Appointment hours ${openBadge}</h2><ul class="tenant-hours">${hours.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`
    : "";
  const gallery = pro.photos && pro.photos.length
    ? `<section class="tenant-block"><h2>Portfolio</h2><div class="tenant-gallery">${pro.photos.map((src, index) => `<button class="tenant-shot" type="button" data-full="${esc(src)}" aria-label="Open photo ${index + 1}"><img src="${esc(src)}" alt="${esc(pro.isPreviewSample ? "A private suite at Oh La La " + city : "Work by " + pro.name)}" width="640" height="640" sizes="(min-width: 800px) 280px, 46vw" loading="lazy" decoding="async"></button>`).join("")}</div></section>`
    : "";
  const catLabel = specialty.toLowerCase();
  const othersHtml = others && others.length
    ? `<section class="tenant-block"><h2>More ${catLabel ? esc(catLabel) + " " : ""}pros</h2><ul class="tenant-others">${others.map((item) => `<li><a href="${esc(item.profilePath)}">${esc(item.name)}${item.suite ? " · " + esc(item.suite) : ""}</a></li>`).join("")}</ul></section>`
    : "";
  const maps = studio.directions || directionsUrl(suite);
  const lat = Number(studio.lat);
  const lng = Number(studio.lng);
  const map = Number.isFinite(lat) && Number.isFinite(lng)
    ? `<div id="proMap" class="mini-map" data-lat="${lat}" data-lng="${lng}" aria-label="Map of Oh La La ${esc(city)}"></div>`
    : "";
  const placeType = (pro.categories || []).some((cat) => isHairCategory(cat)) ? "HairSalon" : "HealthAndBeautyBusiness";
  const telSchema = phoneTel(pro.phone).replace(/^tel:/, "");
  const hoursSpec = openingHours(hours);
  const address = {
    "@type": "PostalAddress",
    streetAddress: studio.street || "4498 Ladson Rd",
    addressLocality: city,
    addressRegion: region,
    postalCode: "29485",
    addressCountry: "US",
  };
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": canonical + "#page",
        url: canonical,
        name: title,
        mainEntity: { "@id": canonical + "#person" },
      },
      {
        "@type": "Person",
        "@id": canonical + "#person",
        name: pro.name,
        url: canonical,
        ...(specialty ? { jobTitle: specialty } : {}),
        ...(telSchema ? { telephone: telSchema } : {}),
        ...(photoUrl ? { image: photoUrl } : {}),
        ...(bio ? { description: clipText(bio, 300) } : {}),
        worksFor: { "@id": canonical + "#business" },
      },
      {
        "@type": [placeType, "LocalBusiness"],
        "@id": canonical + "#business",
        name: business || pro.name,
        url: canonical,
        ...(photoUrl ? { image: photoUrl } : {}),
        ...(telSchema ? { telephone: telSchema } : {}),
        address,
        ...(Number.isFinite(lat) && Number.isFinite(lng) ? { geo: { "@type": "GeoCoordinates", latitude: lat, longitude: lng } } : {}),
        ...(hoursSpec.length ? { openingHoursSpecification: hoursSpec } : {}),
        ...(services.length ? { knowsAbout: services.map((item) => item.name) } : {}),
        containedInPlace: { "@id": "https://ohlalasalonstudio.com" + (studio.page || "/locations/summerville") + "#studio" },
      },
      {
        "@type": ["HealthAndBeautyBusiness", "LocalBusiness"],
        "@id": "https://ohlalasalonstudio.com" + (studio.page || "/locations/summerville") + "#studio",
        name: "Oh La La Salon & Studios",
        url: "https://ohlalasalonstudio.com" + (studio.page || "/locations/summerville"),
        telephone: "+18434209965",
        image: photoUrl || "https://ohlalasalonstudio.com/images/real/suite-1-desk.webp",
        address,
        ...(Number.isFinite(lat) && Number.isFinite(lng) ? { geo: { "@type": "GeoCoordinates", latitude: lat, longitude: lng } } : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://ohlalasalonstudio.com/" },
          { "@type": "ListItem", position: 2, name: "Locations", item: "https://ohlalasalonstudio.com/locations/" },
          { "@type": "ListItem", position: 3, name: city, item: "https://ohlalasalonstudio.com" + (studio.page || "/locations/summerville") },
          { "@type": "ListItem", position: 4, name: pro.name, item: canonical },
        ],
      },
    ],
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${pro.isPreviewSample ? '<meta name="robots" content="noindex, nofollow">' : '<link rel="canonical" href="' + esc(canonical) + '">'}
<meta property="og:title" content="${esc(titleCore)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="Oh La La Salon & Studios">
${photoUrl ? `<meta property="og:image" content="${esc(photoUrl)}">\n<meta property="og:image:alt" content="${esc("Photo of " + pro.name)}">` : ""}
<meta name="twitter:card" content="${photoUrl ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(titleCore)}">
<meta name="twitter:description" content="${esc(description)}">
${photoUrl ? `<meta name="twitter:image" content="${esc(photoUrl)}">` : ""}
${photoUrl ? `<link rel="preload" as="image" href="${esc(pro.photo)}">` : ""}
<link rel="stylesheet" href="${cssHref}">
<link rel="stylesheet" href="${fontHref}">
<script type="application/ld+json">
${JSON.stringify(graph).replace(/</g, "\\u003c")}
</script>
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
</head>
<body>
${header("locations")}
<main id="main" class="tenant-page">
  <header class="tenant-hero">
    <div class="wrap tenant-hero-in">
      <div class="tenant-photo">${photo}</div>
      <div class="tenant-id">
        <p class="crumbs"><a href="/">Home</a> / <a href="/locations/">Locations</a> / <a href="${esc(studio.page || "/locations/summerville")}">${esc(city)}</a></p>
        ${sampleNote}
        ${specialty ? `<p class="tenant-specialty">${esc(specialty)}</p>` : ""}
        <h1>${esc(pro.name)}</h1>
        <p class="tenant-kicker">${suite ? `<span class="tenant-suite-badge">${esc(suite)}</span>` : ""}${business ? `<span>${esc(business)}</span>` : ""}</p>
        <p class="tenant-city">${esc(city)}, ${esc(region)}</p>
        ${accepting}
        ${heroActions}
      </div>
    </div>
  </header>
  <div class="wrap tenant-body">
    ${serviceHtml}
    ${about}
    ${trust}
    ${hoursHtml}
    ${gallery}
    <section class="tenant-block" id="visit">
      <h2>The studio</h2>
      <p class="tenant-place">Oh La La Salon &amp; Studios</p>
      <p>${esc(studio.address || "4498 Ladson Rd, Summerville, SC 29485")}${suite ? " · " + esc(suite) : ""}</p>
      <p>Suite access is open 24 hours, 7 days a week. Appointment times are up to ${esc(first)}.</p>
      <p class="tenant-back"><a href="${esc(studio.page || "/locations/summerville")}">Back to the ${esc(city)} studio</a></p>
      ${map}
      <p><a class="btn btn-outline" href="${esc(maps)}" target="_blank" rel="noopener">Directions</a></p>
    </section>
    <p class="tenant-rent">Are you a beauty pro? <a href="/#tour">Rent a suite</a></p>
    ${othersHtml}
  </div>
</main>
${sticky}
<dialog class="tenant-light" id="tenantLight">
  <button class="tenant-light-x" type="button">Close</button>
  <img alt="" width="720" height="720">
</dialog>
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
          var map=L.map(mapEl,{scrollWheelZoom:false,zoomControl:false}).setView([lat,lng],14);
          L.control.zoom({position:"bottomright"}).addTo(map);
          L.maplibreGL({style:"https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",attributionControl:false}).addTo(map);
          map.attributionControl.addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>');
          var icon=L.divIcon({className:"store-pin",html:'<svg class="pin-svg" viewBox="0 0 36 48" aria-hidden="true"><path d="M18 1C9.2 1 2 8.1 2 17c0 11.2 16 30 16 30s16-18.8 16-30C34 8.1 26.8 1 18 1z" fill="#5D1A3A"/><circle cx="18" cy="16" r="4.5" fill="#E8B4A8"/></svg>',iconSize:[36,48],iconAnchor:[18,46]});
          L.marker([lat,lng],{icon:icon}).addTo(map);
          setTimeout(function(){map.invalidateSize();},80);
        });
    },{rootMargin:"200px"});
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
  document.querySelectorAll(".tenant-share-btn").forEach(function(share){
    share.addEventListener("click",function(){
      var url=share.getAttribute("data-url");
      var title=share.getAttribute("data-title");
      function copied(){ share.textContent="Link copied"; }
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
