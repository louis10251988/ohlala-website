// Suite Book is off on the production branch and on for preview deployments.
// SUITE_BOOK_ENABLED overrides that: "on" or "off".

const PRODUCTION_HOSTS = new Set([
  "ohlalasalonstudio.com",
  "www.ohlalasalonstudio.com",
  "ohlalasalonstudio.pages.dev",
  "ohlala-website.pages.dev",
]);

function explicit(env) {
  const raw = String((env && env.SUITE_BOOK_ENABLED) || "").trim().toLowerCase();
  if (raw === "1" || raw === "true" || raw === "on" || raw === "yes") return true;
  if (raw === "0" || raw === "false" || raw === "off" || raw === "no") return false;
  return null;
}

export function suiteBookEnabled(env, request) {
  const forced = explicit(env);
  if (forced != null) return forced;
  const branch = String((env && env.CF_PAGES_BRANCH) || "").trim();
  if (branch) return branch !== "main";
  if (!request) return false;
  let host = "";
  try {
    host = new URL(request.url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (PRODUCTION_HOSTS.has(host)) return false;
  const parts = host.split(".");
  return parts.length > 3 && parts.slice(-2).join(".") === "pages.dev";
}
