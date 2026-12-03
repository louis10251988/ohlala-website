/**
 * Shared reader for approved tenant profiles.
 * Directory cards and /pros/<slug> both use this. Pending and Hidden rows
 * are never returned.
 */
import { studioFromInput } from "./locations.js";
import { CATEGORIES, labelCategories } from "./business-types.js";

const NOTION_VERSION = "2022-06-28";

export { CATEGORIES };

export function textOf(prop) {
  if (!prop) return "";
  if (prop.type === "title") return (prop.title || []).map((part) => part.plain_text || "").join("");
  if (prop.type === "rich_text") return (prop.rich_text || []).map((part) => part.plain_text || "").join("");
  if (prop.type === "url") return prop.url || "";
  if (prop.type === "email") return prop.email || "";
  if (prop.type === "phone_number") return prop.phone_number || "";
  if (prop.type === "select") return prop.select && prop.select.name ? prop.select.name : "";
  if (prop.type === "checkbox") return !!prop.checkbox;
  if (prop.type === "multi_select") return (prop.multi_select || []).map((item) => item.name).filter(Boolean);
  return "";
}

export function safeUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

export function phoneHref(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10) return "tel:+1" + digits;
  if (digits.length === 11 && digits.startsWith("1")) return "tel:+" + digits;
  if (digits.length >= 7) return "tel:+" + digits;
  return "";
}

export function suiteLabel(value) {
  const raw = String(value || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  if (/^suite\b/i.test(raw)) return raw;
  return "Suite " + raw;
}

export function slugPart(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function profileSlug(name, suite, used) {
  const suiteBit = String(suite || "").replace(/^suite\s+/i, "");
  const base = ((slugPart(name) || "pro") + "-suite-" + (slugPart(suiteBit) || "x")).slice(0, 80);
  let slug = base;
  let n = 2;
  while (used.has(slug)) {
    slug = (base + "-" + n).slice(0, 80);
    n += 1;
  }
  used.add(slug);
  return slug;
}

const MONEY = /(?:\bfrom\s*)?\$\s?\d[\d,]*(?:\.\d{2})?/gi;

/** Prices stay in Notion. The public site never prints them. */
export function stripMoney(value) {
  return String(value || "")
    .replace(MONEY, " ")
    .replace(/\b\d[\d,]*(?:\.\d{2})?\s*(?:dollars|usd)\b/gi, " ")
    .replace(/\b(?:usd)\s+\d[\d,]*(?:\.\d{2})?\b/gi, " ")
    .replace(/\s*[·|]\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s·|]+|[\s·|]+$/g, "")
    .trim();
}

export function hexColor(value) {
  const match = String(value || "").trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return "";
  let hex = match[1].toLowerCase();
  if (hex.length === 3) hex = hex.split("").map((ch) => ch + ch).join("");
  return "#" + hex;
}

export function stylePreset(value) {
  const key = String(value || "").trim().toLowerCase();
  if (key === "editorial" || key === "modern" || key === "soft") return key;
  return "classic";
}

/** Booking link, then Vagaro, then the pro's website. Never a phone number. */
export function bookNowHref(pro) {
  const booking = (pro && pro.bookingUrl) || "";
  const vagaro = (pro && pro.vagaroUrl) || "";
  const site = (pro && pro.website) || "";
  if (booking && vagaro && booking !== vagaro) return booking;
  return vagaro || booking || site || "";
}

function splitServiceChunks(value) {
  const chunks = [];
  for (const line of String(value || "").split(/\n+/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let pieces = trimmed.split(/(?<=\$\s?\d[\d,]*(?:\.\d{2})?)\s+(?=[A-Z])/);
    if (pieces.length === 1) {
      const durations = trimmed.match(/\d+(?:\.\d+)?(?:\s*[–-]\s*\d+(?:\.\d+)?)?\s*(?:min|mins|minutes|hr|hrs|hour|hours)/gi) || [];
      if (durations.length > 1) {
        pieces = trimmed.split(/(?<=(?:min|mins|minutes|hr|hrs|hour|hours))\s+(?=[A-Z])/);
      }
    }
    chunks.push(...pieces);
  }
  return chunks.map((part) => part.trim()).filter(Boolean);
}

function parseChunk(chunk) {
  const dotted = chunk.split("·").map((part) => stripMoney(part)).filter(Boolean);
  if (chunk.includes("·") && dotted.length) {
    const item = { name: dotted[0] };
    if (dotted[1]) item.duration = dotted[1];
    return item.name ? item : null;
  }
  const clean = stripMoney(chunk);
  const timed = clean.match(/^(.*?)(?:\s+(\d+(?:\.\d+)?(?:\s*[–-]\s*\d+(?:\.\d+)?)?\s*(?:min|mins|minutes|hr|hrs|hour|hours)))\s*$/i);
  if (timed && timed[1].trim()) return { name: timed[1].trim(), duration: timed[2].trim() };
  const bare = clean.match(/^(.*\D)\s+(\d{2,3})\s*$/);
  if (bare && bare[1].trim().length > 2) return { name: bare[1].trim(), duration: bare[2] + " min" };
  return clean ? { name: clean } : null;
}

export function parseServices(value) {
  return splitServiceChunks(value).map(parseChunk).filter(Boolean);
}

const DAY_SPLIT = /(?=(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*:)/i;

export function normalizeHours(lines) {
  const out = [];
  for (const line of lines || []) {
    const bits = String(line).split(DAY_SPLIT).map((part) => part.replace(/[.\s]+$/g, "").trim()).filter(Boolean);
    out.push(...bits);
  }
  return out;
}

export function parseLines(value) {
  return String(value || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
}

export function parsePairs(value) {
  const rows = [];
  for (const line of parseLines(value)) {
    const clean = stripMoney(line);
    if (!clean) continue;
    let left = "";
    let right = "";
    if (clean.includes("|")) {
      const parts = clean.split("|").map((part) => part.trim()).filter(Boolean);
      left = parts[0] || "";
      right = parts.slice(1).join(" | ").trim();
    } else {
      const parts = clean.split(/\s+[—–]\s+/);
      if (parts.length >= 2) {
        left = parts[0].trim();
        right = parts.slice(1).join(" — ").trim();
      }
    }
    if (!left || !right) continue;
    rows.push({ left, right });
  }
  return rows.slice(0, 12);
}

function mapPage(page, used) {
  const props = page.properties || {};
  const name = textOf(props.Name).replace(/\s+/g, " ").trim();
  const studio = studioFromInput(textOf(props.Location));
  if (!name || !studio) return null;
  if (textOf(props.Status) !== "Approved") return null;
  if (!textOf(props.Consent)) return null;

  const suite = suiteLabel(textOf(props.Suite));
  const slug = profileSlug(name, suite, used);
  const vagaroUrl = safeUrl(textOf(props["Vagaro link"]));
  const bookingUrl = safeUrl(textOf(props["Booking URL"]));
  const phone = textOf(props.Phone);
  const website = safeUrl(textOf(props.Website));
  const bookHref = bookNowHref({ bookingUrl, vagaroUrl, website });
  const photos = parseLines(textOf(props["Portfolio photos"])).map(safeUrl).filter(Boolean).slice(0, 9);

  return {
    name,
    businessName: textOf(props.Business).replace(/\s+/g, " ").trim(),
    suite,
    phone,
    email: textOf(props.Email).trim(),
    photo: safeUrl(textOf(props["Photo URL"])),
    photos,
    categories: labelCategories(textOf(props.Categories) || []),
    services: parseServices(textOf(props.Services)),
    bio: stripMoney(textOf(props.Bio)),
    hours: normalizeHours(parseLines(textOf(props.Hours))),
    languages: textOf(props.Languages) || [],
    payments: textOf(props.Payments) || [],
    acceptingNewClients: !!textOf(props["Accepting New Clients"]),
    bookingUrl,
    vagaroUrl,
    instagram: safeUrl(textOf(props.Instagram)),
    facebook: safeUrl(textOf(props.Facebook)),
    tiktok: safeUrl(textOf(props.TikTok)),
    website,
    logo: safeUrl(textOf(props["Logo URL"])),
    cover: safeUrl(textOf(props["Cover photo"])),
    primaryColor: hexColor(textOf(props["Primary color"])),
    accentColor: hexColor(textOf(props["Accent color"])),
    style: stylePreset(textOf(props.Style)),
    tagline: stripMoney(textOf(props.Tagline)),
    specialties: parseLines(textOf(props.Specialties)).map((line) => stripMoney(line)).filter(Boolean).slice(0, 8),
    reviews: parsePairs(textOf(props.Reviews)).map((row) => ({ quote: row.left, name: row.right })),
    faqs: parsePairs(textOf(props.FAQ)).map((row) => ({ question: row.left, answer: row.right })),
    seoTitle: stripMoney(textOf(props["SEO title"])).slice(0, 110),
    seoDescription: stripMoney(textOf(props["SEO description"])).slice(0, 160),
    bookHref,
    href: bookHref,
    locationId: studio.id,
    studio,
    slug,
    profilePath: "/pros/" + slug,
    active: true,
    consentApproved: true,
    isSample: false,
  };
}

export function toCard(profile) {
  const card = { ...profile };
  delete card.email;
  delete card.bio;
  delete card.hours;
  delete card.photos;
  delete card.studio;
  delete card.reviews;
  delete card.faqs;
  delete card.cover;
  delete card.logo;
  delete card.tagline;
  delete card.specialties;
  delete card.seoTitle;
  delete card.seoDescription;
  card.services = (card.services || []).map((item) => {
    const name = stripMoney(item && item.name);
    const duration = stripMoney(item && item.duration);
    if (!name) return null;
    return duration ? { name, duration } : { name };
  }).filter(Boolean);
  return card;
}

async function ensureLocation(token, databaseId) {
  const res = await fetch("https://api.notion.com/v1/databases/" + databaseId, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer " + token,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      properties: {
        Location: { select: { options: [{ name: "Summerville", color: "purple" }] } },
      },
    }),
  });
  if (!res.ok) {
    const detail = await res.text();
    console.error("Could not add Location", res.status, detail.slice(0, 200));
    return false;
  }
  return true;
}

export async function queryApproved(token, databaseId, locationName, repaired) {
  const filter = {
    and: [
      { property: "Status", select: { equals: "Approved" } },
      { property: "Consent", checkbox: { equals: true } },
    ],
  };
  if (locationName) {
    filter.and.push({ property: "Location", select: { equals: locationName } });
  }

  const pages = [];
  let cursor = "";
  do {
    const body = { filter, page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    const res = await fetch("https://api.notion.com/v1/databases/" + databaseId + "/query", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text();
      console.error("Notion directory query failed", res.status, detail.slice(0, 300));
      if (!repaired && /property with name or id: Location/i.test(detail)) {
        const added = await ensureLocation(token, databaseId);
        if (added) return queryApproved(token, databaseId, locationName, true);
      }
      return null;
    }
    const data = await res.json();
    pages.push(...(data.results || []));
    cursor = data.has_more ? data.next_cursor : "";
  } while (cursor);
  return pages;
}

export async function loadProfiles(env, locationName) {
  const token = env.NOTION_LEADS_TOKEN;
  const databaseId = env.NOTION_PROS_DB_ID;
  if (!token || !databaseId) {
    console.error("Missing NOTION_LEADS_TOKEN or NOTION_PROS_DB_ID");
    return null;
  }
  const pages = await queryApproved(token, databaseId, locationName || "");
  if (!pages) return null;
  const used = new Set();
  return pages.map((page) => mapPage(page, used)).filter(Boolean);
}

export function previewSampleAllowed(env) {
  const branch = env && env.CF_PAGES_BRANCH;
  return Boolean(branch) && branch !== "main";
}

function sampleBase(studio, fields) {
  return {
    phone: "",
    email: "",
    languages: ["English"],
    payments: ["Card", "Cash"],
    acceptingNewClients: true,
    bookingUrl: "",
    vagaroUrl: "",
    instagram: "",
    facebook: "",
    tiktok: "",
    website: "",
    logo: "",
    cover: "",
    primaryColor: "",
    accentColor: "",
    style: "classic",
    tagline: "",
    specialties: [],
    reviews: [],
    faqs: [],
    seoTitle: "",
    seoDescription: "",
    locationId: studio.id,
    studio,
    active: true,
    consentApproved: true,
    isSample: true,
    isPreviewSample: true,
    ...fields,
  };
}

export function previewSamples() {
  const studio = studioFromInput("summerville");
  const camille = sampleBase(studio, {
    name: "Camille Brooks",
    businessName: "Brooks Color Room",
    suite: "Suite 4",
    photo: "/images/real/client-hair-1.webp",
    cover: "/images/real/studio-photoshoot-1.webp",
    logo: "/images/samples/logo-brooks.svg",
    photos: [
      "/images/real/tenant-hair-1.webp",
      "/images/real/studio-photoshoot-1.webp",
      "/images/real/tenant-makeup-1.webp",
      "/images/real/suite-1-desk.webp",
    ],
    categories: ["Hair stylist"],
    style: "editorial",
    primaryColor: "#5D1A3A",
    accentColor: "#E8B4A8",
    tagline: "Lived-in color, in a private suite.",
    specialties: ["Lived-in blondes", "Dimensional brunettes", "Cuts that grow out softly"],
    services: [
      { name: "Lived-in color", duration: "2.5 hr" },
      { name: "Haircut", duration: "45 min" },
      { name: "Gloss", duration: "45 min" },
      { name: "Toner refresh", duration: "30 min" },
    ],
    bio: "Camille works one-on-one in a private suite at Oh La La Summerville. She focuses on soft color, healthy hair, and cuts that are easy to live with between visits.",
    languages: ["English", "Spanish"],
    payments: ["Card", "Cash"],
    hours: [
      "Monday: Closed",
      "Tuesday: 10:00 AM – 6:00 PM",
      "Wednesday: 10:00 AM – 6:00 PM",
      "Thursday: 10:00 AM – 7:00 PM",
      "Friday: 9:00 AM – 5:00 PM",
      "Saturday: 9:00 AM – 2:00 PM",
      "Sunday: Closed",
    ],
    reviews: [
      { quote: "Camille took her time, and the color still looked like me.", name: "Elena" },
      { quote: "Quiet suite, no rush, and the cut was easy to style at home.", name: "Priya" },
    ],
    faqs: [
      { question: "Do I need a consultation before color?", answer: "Yes. Camille starts with a consultation in the suite so the color plan fits your hair and the time you have." },
    ],
    bookingUrl: "https://ohlalasalonstudio.com/locations/summerville",
    instagram: "https://www.instagram.com/brookssample",
    facebook: "https://www.facebook.com/brookssample",
    slug: "camille-brooks-suite-4",
    profilePath: "/pros/camille-brooks-suite-4",
  });
  const maren = sampleBase(studio, {
    name: "Maren Solis",
    businessName: "Solis Nail Atelier",
    suite: "Suite 9",
    photo: "/images/real/tenant-nails-1.webp",
    cover: "/images/real/suite-1.webp",
    logo: "/images/samples/logo-solis.svg",
    photos: [
      "/images/real/tenant-nails-1.webp",
      "/images/real/suite-1-desk.webp",
      "/images/real/tenant-station-1.webp",
    ],
    categories: ["Nails"],
    style: "modern",
    primaryColor: "#1F4D4A",
    accentColor: "#E4C56A",
    tagline: "Quiet manicures, one guest at a time.",
    specialties: ["Structured manicures", "Soft neutrals", "Detailed nail art"],
    services: [
      { name: "Structured manicure", duration: "75 min" },
      { name: "Gel manicure", duration: "60 min" },
      { name: "Nail art", duration: "30 min" },
    ],
    bio: "Maren keeps the room quiet and the manicure unhurried. Each visit is just you, in Suite 9 at Oh La La in Summerville.",
    languages: ["English"],
    payments: ["Card", "Buy Now Pay Later"],
    hours: [
      "Monday: Closed",
      "Tuesday: Closed",
      "Wednesday: 11:00 AM – 7:00 PM",
      "Thursday: 11:00 AM – 7:00 PM",
      "Friday: 10:00 AM – 6:00 PM",
      "Saturday: 9:00 AM – 2:00 PM",
      "Sunday: Closed",
    ],
    reviews: [
      { quote: "The suite felt private, and my nails lasted.", name: "Jordan" },
    ],
    faqs: [
      { question: "Can I book nail art with a manicure?", answer: "Yes. Add nail art when you book, and Maren will plan the time into the same visit." },
    ],
    bookingUrl: "https://ohlalasalonstudio.com/locations/summerville",
    instagram: "https://www.instagram.com/solissample",
    tiktok: "https://www.tiktok.com/@solissample",
    slug: "maren-solis-suite-9",
    profilePath: "/pros/maren-solis-suite-9",
  });
  for (const pro of [camille, maren]) {
    pro.bookHref = bookNowHref(pro);
    pro.href = pro.bookHref;
  }
  return [camille, maren];
}

export function previewSample() {
  return previewSamples()[0];
}
