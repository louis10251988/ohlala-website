import { STATIC_URLS, approvedProfiles } from "./api/public-index.js";

function xml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  }[ch]));
}

export function sitemapXml(profiles, today) {
  const urls = STATIC_URLS.map(([loc, freq, priority]) => (
    `  <url><loc>${xml(loc)}</loc><lastmod>2026-11-22</lastmod><changefreq>${freq}</changefreq><priority>${priority}</priority></url>`
  ));
  for (const pro of profiles || []) {
    if (!pro.profilePath) continue;
    urls.push(
      `  <url><loc>${xml("https://ohlalasalonstudio.com" + pro.profilePath)}</loc><lastmod>${xml(today)}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>`
    );
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

export async function onRequest(context) {
  const profiles = await approvedProfiles(context.env);
  const today = new Date().toISOString().slice(0, 10);
  return new Response(sitemapXml(profiles, today), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
