import { suiteBookEnabled } from "../booking/lib/suite-book-flag.js";

export { suiteBookEnabled };

export async function notFoundPage(context) {
  const url = new URL(context.request.url);
  let html = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Page not found</title><meta name=\"robots\" content=\"noindex\"></head><body><h1>Page not found</h1></body></html>";
  try {
    if (context.env && context.env.ASSETS) {
      const asset = await context.env.ASSETS.fetch(new Request(new URL("/404.html", url.origin), { method: "GET" }));
      if (asset.ok) html = await asset.text();
    }
  } catch {
    /* keep the short page */
  }
  return new Response(html, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}
