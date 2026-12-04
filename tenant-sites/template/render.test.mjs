import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { buildSite, groupHours, loadLocation, placeStatus } from "./render.mjs";
import { loadTenants } from "./load.mjs";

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
  assert.match(html, /Inside Oh La La Salon &amp; Studios, 4498 Ladson Rd, Suite 12, Summerville, SC 29485/);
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
  assert.match(preview.files["index.html"], /href="tel:\+18439345000"/);
  assert.doesNotMatch(preview.files["index.html"], /href="\/book\//);
  assert.doesNotMatch(preview.files["index.html"], /embed\.js/);
  assert.match(preview.files["gallery/index.html"], /url=\.\.\/#portfolio/);
  assert.match(preview.files["services/index.html"], /url=\.\.\/#services/);
  assert.match(preview.files["faq/index.html"], /url=\.\.\/#faq/);
  assert.match(preview.files["location/index.html"], /url=\.\.\/#location/);
  assert.match(preview.files["index.html"], /FAQPage/);
  assert.doesNotMatch(preview.files["index.html"], /Where do I go\?/);
  assert.match(preview.files["index.html"], /How do I book\?/);
  assert.match(preview.files["index.html"], /How long should I plan\?/);
  assert.match(preview.files["index.html"], /How do I change or cancel\?/);
  assert.match(preview.files["index.html"], /Is it a private suite\?/);
  assert.doesNotMatch(preview.files["index.html"], /What should I do before my first visit\?/);
  assert.doesNotMatch(preview.files["index.html"], /Where do I park\?/);
  assert.match(preview.files["index.html"], /href="\.\/#portfolio">Portfolio</);
  assert.match(preview.files["index.html"], /<span id="gallery" class="anchor-alias"><\/span><span id="work" class="anchor-alias"><\/span>/);
  assert.match(preview.files["index.html"], /aria-label="Portfolio"/);
  assert.match(preview.files["assets/site.css"], /text-transform: uppercase/);
  assert.match(preview.files["assets/site.css"], /letter-spacing: 0\.07em/);
  assert.doesNotMatch(preview.files["index.html"], />Work<|>Gallery<|>PORTFOLIO<|>BOOK NOW</);
  assert.doesNotMatch(preview.files["index.html"], /aria-label="Gallery"|aria-label="Work"|aria-label="PORTFOLIO"/);
  assert.doesNotMatch(preview.files["index.html"], /href="\.\/#about">About</);
  assert.doesNotMatch(preview.files["index.html"], /View on Google Maps|map-sketch|map-facade|map-load/);
  assert.match(preview.files["index.html"], /rootMargin:"300px 0px"/);
  assert.match(preview.files["index.html"], /<noscript><iframe src="https:\/\/www\.google\.com\/maps\?q=[^"]*&amp;output=embed" title="Map of Oh La La Salon &amp; Studios" loading="lazy" referrerpolicy="no-referrer-when-downgrade"><\/iframe><\/noscript>/);
  assert.doesNotMatch(preview.files["index.html"].replace(/<noscript>[\s\S]*?<\/noscript>/g, ""), /<iframe/);
  assert.doesNotMatch(preview.files["index.html"], /OpenStreetMap|maps\.apple\.com/);
  assert.doesNotMatch(preview.files["index.html"], /slide-cap">Before/);
  assert.match(preview.files["index.html"], /Oh La La · Suite 12/);
  assert.match(preview.files["index.html"], /class="faq-q"/);
  assert.match(preview.files["index.html"], /What do you want\?/);
  assert.match(preview.files["index.html"], /class="ba-track"/);
  assert.match(preview.files["services/curly-haircut/index.html"], /Book/);
  assert.match(preview.files["llms.txt"], /Fer Cevallos/);
  assert.doesNotMatch(preview.files["sitemap.xml"], /\/gallery\//);
  assert.doesNotMatch(preview.files["sitemap.xml"], /\/faq\//);
  assert.doesNotMatch(preview.files["sitemap.xml"], /\/location\//);
  assert.match(preview.files["sitemap.xml"], /https:\/\/culturalhaircare-example.com\/services\/curly-haircut\//);
  assert.match(preview.files["_redirects"], /\/gallery\/ \/\#portfolio 301/);
  assert.match(preview.files["index.html"], /areaServed/);
  assert.match(preview.files["index.html"], /Example photo/);
  assert.match(preview.files["index.html"], /Private suite at Oh La La/);
  assert.match(preview.files["index.html"], /class="trust-mark">Inside Oh La La Salon &amp; Studios</);
  assert.match(preview.files["index.html"], /class="addr"/);
  assert.match(preview.files["index.html"], /4498 Ladson Rd, Suite 12/);
  assert.match(preview.files["index.html"], /Summerville, SC 29485/);
  assert.match(preview.files["index.html"], /class="loc-status"/);
  assert.match(preview.files["index.html"], /data-place-status/);
  assert.match(preview.files["index.html"], /Mon–Fri/);
  assert.match(preview.files["index.html"], /9 AM–6 PM/);
  assert.match(preview.files["index.html"], /Sat/);
  assert.match(preview.files["index.html"], /3 PM/);
  assert.match(preview.files["index.html"], /Sun/);
  assert.match(preview.files["index.html"], /Closed/);
  assert.match(preview.files["index.html"], /class="loc-actions"/);
  assert.match(preview.files["index.html"], /data-track="directions"/);
  assert.match(preview.files["index.html"], /data-track="call"/);
  assert.match(preview.files["index.html"], /"address2":"Suite 12"/);
  assert.doesNotMatch(preview.files["index.html"], />Map</);
  assert.match(preview.files["index.html"], /topbar-logo/);
  assert.match(preview.files["index.html"], /logo\.avif 2x/);
  assert.match(preview.files["index.html"], /logo\.avif 1\.67x/);
  assert.match(preview.files["index.html"], /class="facts-card"/);
  assert.match(preview.files["index.html"], /Inside Oh La La Salon &amp; Studios, Suite 12/);
  assert.match(preview.files["index.html"], /class="facts-lang">English and Spanish\./);
  assert.match(preview.files["index.html"], /Do you speak Spanish/);
  assert.doesNotMatch(preview.files["index.html"], /Traducci/);
  assert.match(preview.files["index.html"], /lang="en"/);
  assert.doesNotMatch(preview.files["index.html"], /Licensed pro/);
  assert.match(preview.files["index.html"], /rel="preload" as="image"/);
  assert.match(preview.files["index.html"], /viewport-fit=cover/);
  assert.match(preview.files["index.html"], /class="topbar"/);
  assert.match(preview.files["index.html"], /class="bookbar"/);
  assert.match(preview.files["index.html"], /Directions/);
  assert.match(preview.files["index.html"], /maps\/dir\/\?api=1&destination=/);
  assert.match(preview.files["services/curly-haircut/index.html"], /class="topbar"/);
  assert.match(preview.files["index.html"], /href="#curly-haircut"/);
  assert.match(preview.files["index.html"], /class="note draft" hidden/);
  assert.doesNotMatch(preview.files["index.html"], /<p class="note">Not confirmed/);
  assert.doesNotMatch(preview.files["index.html"], /<p>A short first conversation about your hair\. Fer has not confirmed/);
  assert.match(preview.files["index.html"], /id="about"/);
  assert.match(preview.files["index.html"], /id="portfolio"/);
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
  assert.match(live.files["index.html"], /tel:\+18439345000/);
  assert.doesNotMatch(live.files["index.html"], /\/book\/cultural-hair-care/);
  assert.doesNotMatch(html, /Call to book/);
  assert.match(preview.files["index.html"], /aria-label="Book Now, calls Cultural Hair Care"/);
  assert.match(preview.files["index.html"], /class="[^"]*bar-book[^"]*"[^>]*>Book Now</);
  assert.match(preview.files["index.html"], />Call</);
});

function assertBookingLabels(html, name) {
  assert.doesNotMatch(html, /Call to book/, name);
  const buttons = [...html.matchAll(/<a\b([^>]*\bdata-track="book"[^>]*)>([^<]*)<\/a>/g)];
  assert.ok(buttons.length > 0, name);
  for (const button of buttons) {
    assert.equal(button[2], "Book Now", `${name} booking label`);
    if (/href="tel:/.test(button[1])) assert.match(button[1], /aria-label="Book Now, calls [^"]+"/, name);
  }
}

test("every booking button says Book Now", () => {
  for (const config of loadTenants()) {
    const built = buildSite(config, "preview");
    assertBookingLabels(htmlOf(built), config.slug);
    assert.doesNotMatch(built.files["llms.txt"] || "", /Call to book/, config.slug);
  }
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
  assert.match(preview.files["index.html"], /class="topbar-name"/);
  assert.match(preview.files["index.html"], /Petal Nail Studio/);
  const quiet = structuredClone(config);
  quiet.socials = { ...config.socials, instagram: "" };
  const bare = buildSite(quiet, "preview").files["index.html"];
  assert.doesNotMatch(bare, />Instagram</);
  assert.match(bare, />Call</);
  assert.match(bare, />Directions</);
});

test("open status uses Eastern time, including a 9 PM Thursday", () => {
  const hours = [
    { day: "Monday", opens: "09:00", closes: "18:00" },
    { day: "Tuesday", opens: "09:00", closes: "18:00" },
    { day: "Wednesday", opens: "09:00", closes: "18:00" },
    { day: "Thursday", opens: "09:00", closes: "18:00" },
    { day: "Friday", opens: "09:00", closes: "18:00" },
    { day: "Saturday", opens: "09:00", closes: "15:00" },
    { day: "Sunday", opens: "", closes: "" },
  ];
  const thursdayNight = new Date("2026-12-04T02:00:00.000Z");
  const tokyoClock = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", weekday: "long", hour: "numeric", hourCycle: "h23" }).format(thursdayNight);
  assert.match(tokyoClock, /Friday/);
  const closed = placeStatus(thursdayNight, hours);
  assert.equal(closed.place, "Closed · opens Fri 9 AM");
  assert.equal(closed.nextDay, "Fri");
  assert.equal(closed.state, "closed");
  const wednesdayAfternoon = new Date("2026-12-02T20:00:00.000Z");
  assert.equal(placeStatus(wednesdayAfternoon, hours).place, "Open now · until 6 PM");
  const html = buildSite(load("cultural-hair-care"), "preview").files["index.html"];
  assert.match(html, /timeZone:"America\/New_York"/);
  assert.match(html, /placeStatus\(new Date\(\), rows\)/);
  assert.match(html, /<span data-place-status><\/span>/);
});

test("hours merge consecutive days that share a schedule", () => {
  const groups = groupHours([
    { day: "Monday", opens: "09:00", closes: "18:00" },
    { day: "Tuesday", opens: "09:00", closes: "18:00" },
    { day: "Wednesday", opens: "09:00", closes: "18:00" },
    { day: "Thursday", opens: "09:00", closes: "18:00" },
    { day: "Friday", opens: "09:00", closes: "18:00" },
    { day: "Saturday", opens: "09:00", closes: "15:00" },
    { day: "Sunday", opens: "", closes: "" },
  ]);
  assert.deepEqual(groups.map((group) => `${group.label} ${group.hours}`), [
    "Mon\u2013Fri 9 AM\u20136 PM",
    "Sat 9 AM\u20133 PM",
    "Sun Closed",
  ]);
  assert.deepEqual(groups[0].days, ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
});

test("an empty suite stays out of the address and schema", () => {
  const config = load("petal-nail-studio");
  config.suite = "";
  config.faq = [{ q: "Where?", a: "Inside the salon on Ladson Rd." }];
  const html = buildSite(config, "preview").files["index.html"];
  assert.match(html, /class="addr"[^>]*>\s*<span>4498 Ladson Rd<\/span>/);
  assert.doesNotMatch(html, /Suite 18/);
  assert.doesNotMatch(html, /address2/);
  assert.match(html, /"streetAddress":"4498 Ladson Rd"/);
});

test("a location edit reaches every tenant that uses it", () => {
  const fer = load("cultural-hair-care");
  const petal = load("petal-nail-studio");
  assert.equal(fer.locationId, "summerville");
  assert.equal(petal.locationId, fer.locationId);
  const moved = {
    ...loadLocation("summerville"),
    name: "Example Salon",
    street: "100 Example Ave",
    map: "https://maps.example/moved",
  };
  for (const config of [fer, petal]) {
    const html = buildSite({ ...config, location: moved }, "preview").files["index.html"];
    assert.match(html, /class="trust-mark">Inside Example Salon</);
    assert.match(html, /100 Example Ave/);
    assert.match(html, /https:\/\/maps\.example\/moved/);
    assert.doesNotMatch(html, /<span>4498 Ladson Rd/);
    assert.match(html, /"streetAddress":"100 Example Ave/);
  }
});

test("the two sites do not share a palette", () => {
  const cultural = buildSite(load("cultural-hair-care"), "preview");
  const petal = buildSite(load("petal-nail-studio"), "preview");
  assert.match(cultural.files["assets/site.css"], /--accent:#6E2F2A/);
  assert.match(petal.files["assets/site.css"], /--accent:#1C5C40/);
  assert.match(petal.files["assets/favicon.svg"], /ellipse/);
  assert.doesNotMatch(cultural.files["assets/favicon.svg"], /ellipse/);
});
