import { DIRECTORY_PROS } from "./directory-pros.mjs";

const SITE = "ohlalasalonstudio.com";

export function normalizeId(value) {
  return String(value || "").replace(/-/g, "").toLowerCase();
}

export function notionIdOf(pro) {
  const direct = normalizeId(pro && (pro.notionPageId || pro.pageId));
  if (direct) return direct;
  const photo = String((pro && pro.photo) || "");
  const match = photo.match(/\/headshots\/([0-9a-f-]{32,36})\./i);
  return match ? normalizeId(match[1]) : "";
}

export function directoryConfig(pro, configs = DIRECTORY_PROS) {
  const id = notionIdOf(pro);
  if (!id) return null;
  for (const [key, value] of Object.entries(configs)) {
    if (normalizeId(key) === id) return value || null;
  }
  return null;
}

export function cleanPin(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  if (!/^\d{1,3}$/.test(raw)) return null;
  const pin = Number(raw);
  return pin >= 1 ? pin : null;
}

export function cleanSite(value) {
  const raw = String(value || "").trim();
  if (!raw || /[\s<>"']/.test(raw)) return "";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

export function isSuiteBook(href) {
  const raw = String(href || "");
  if (!raw) return false;
  try {
    const url = new URL(raw, "https://" + SITE);
    return /^\/book(?:\/|$)/i.test(url.pathname) || /^\/booking(?:\/|$)/i.test(url.pathname);
  } catch {
    return true;
  }
}

function firstAllowed(values) {
  for (const value of values) {
    const href = cleanSite(value);
    if (href && !isSuiteBook(href)) return href;
  }
  return "";
}

export function resolvePin(pro, configs = DIRECTORY_PROS) {
  if (pro && pro.featuredOrder != null && String(pro.featuredOrder).trim() !== "") {
    const fromNotion = cleanPin(pro.featuredOrder);
    if (fromNotion) return fromNotion;
  }
  const config = directoryConfig(pro, configs);
  return cleanPin(config && config.pin);
}

/** Book Now target. Website first, then Booking URL, then Vagaro. Empty means no button. */
export function bookTarget(pro, configs = DIRECTORY_PROS) {
  const config = directoryConfig(pro, configs);
  const notionSite = firstAllowed([pro && pro.website]);
  if (notionSite) return notionSite;
  const configSite = firstAllowed([config && config.website]);
  if (configSite) return configSite;
  return firstAllowed([pro && pro.bookingUrl, pro && pro.vagaroUrl]);
}

export function opensNewTab(href) {
  const raw = String(href || "");
  if (!raw || (raw.startsWith("/") && !raw.startsWith("//"))) return false;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return host !== SITE;
  } catch {
    return false;
  }
}

export function bookAction(pro, configs = DIRECTORY_PROS) {
  const href = bookTarget(pro, configs);
  if (!href) return null;
  return { label: "Book Now", href, newTab: opensNewTab(href) };
}

export function sortDirectory(list, configs = DIRECTORY_PROS) {
  const rows = (list || []).map((item, index) => {
    const pin = resolvePin(item, configs);
    return { item, index, pin: pin == null ? Number.POSITIVE_INFINITY : pin };
  });
  rows.sort((a, b) => a.pin - b.pin || a.index - b.index);
  return rows.map((row) => row.item);
}
