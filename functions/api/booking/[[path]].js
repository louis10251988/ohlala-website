import { createSeedState } from "../../../booking/lib/tenant-seeds.js";
import { reduce, bookingsCsv } from "../../../booking/lib/actions.js";
import { toPublic } from "../../../booking/lib/public.js";
import {
  dispatchEffects,
  exchangeGoogleCode,
  exchangeOutlookCode,
  googleConnectUrl,
  integrationStatus,
  listExternalBusy,
  outlookConnectUrl,
} from "../../../booking/lib/adapters.js";
import { buildIcs } from "../../../booking/lib/ics.js";
import { safeEqual } from "../../../booking/lib/text.js";
import { loadRecord, saveRecord, storeKind } from "./persist.js";
import { nextOpenings } from "../../../booking/lib/next.js";
import { notFoundPage, suiteBookEnabled } from "../../suite-book-gate.js";

const PUBLIC_OPS = new Set([
  "book", "cancel", "reschedule", "addReview", "joinWaitlist", "votePoll",
  "purchasePack", "getBooking", "erase",
]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type, x-access-code, authorization, x-job-secret",
      "access-control-allow-methods": "GET, POST, OPTIONS",
    },
  });
}

function ownerCode(request, body) {
  return request.headers.get("x-access-code") || (body && body.accessCode) || "";
}

export async function onRequest(context) {
  const { request, env } = context;
  if (!suiteBookEnabled(env, request)) return notFoundPage(context);
  if (request.method === "OPTIONS") return json({ ok: true });
  const url = new URL(request.url);
  const rest = url.pathname.split("/").filter(Boolean).slice(2);
  try {
    if (request.method === "GET" && (rest.length === 0 || rest[0] === "health")) {
      const kind = storeKind(env);
      return json({
        ok: true,
        product: "Suite Book",
        mode: kind || "demo",
        persisted: !!kind,
        integrations: integrationStatus(env || {}),
      });
    }
    if (request.method === "GET" && rest[0] === "t" && rest[2] === "public") {
      return publicView(env, rest[1], url.searchParams.get("service") || "");
    }
    if (request.method === "GET" && rest[0] === "t" && rest[2] === "next") {
      return nextView(env, rest[1], url.searchParams.get("service") || "");
    }
    if (request.method === "GET" && rest[0] === "t" && rest[2] === "state") {
      return ownerState(env, request, rest[1]);
    }
    if (request.method === "GET" && rest[0] === "t" && rest[2] === "ics") {
      return ics(env, rest[1], url);
    }
    if (request.method === "GET" && rest[0] === "t" && rest[2] === "busy") {
      return busy(env, rest[1]);
    }
    if (request.method === "GET" && rest[0] === "oauth" && rest[1] === "google" && rest[2] === "start") {
      return oauthStart(env, url, "google");
    }
    if (request.method === "GET" && rest[0] === "oauth" && rest[1] === "outlook" && rest[2] === "start") {
      return oauthStart(env, url, "outlook");
    }
    if (request.method === "GET" && rest[0] === "oauth" && rest[1] === "google" && rest[2] === "callback") {
      return oauthCallback(env, url, "google");
    }
    if (request.method === "GET" && rest[0] === "oauth" && rest[1] === "outlook" && rest[2] === "callback") {
      return oauthCallback(env, url, "outlook");
    }
    if (request.method === "GET" && rest[0] === "v1" && rest[1] === "bookings") {
      return apiList(env, request, url);
    }
    if (request.method === "GET" && rest[0] === "v1" && rest[1] === "export") {
      return apiExport(env, request, url);
    }
    if (request.method === "POST" && rest[0] === "op") return operate(env, request);
    if (request.method === "POST" && rest[0] === "jobs" && rest[1] === "reminders") {
      return reminders(env, request);
    }
    return json({ ok: false, message: "Not found." }, 404);
  } catch (error) {
    console.error("booking api", error && error.message);
    return json({ ok: false, message: "The booking service hit an error." }, 500);
  }
}

async function readBody(request) {
  const raw = await request.text();
  if (raw.length > 700000) {
    const error = new Error("too_large");
    error.status = 413;
    throw error;
  }
  if (!raw) return {};
  return JSON.parse(raw);
}

async function baseState(env, slug, body) {
  const kind = storeKind(env);
  if (kind) {
    const stored = await loadRecord(env, slug);
    return { kind, state: stored };
  }
  if (body && body.state && body.state.tenant && body.state.tenant.slug === slug) {
    return { kind: "", state: body.state };
  }
  const seeded = createSeedState(slug);
  if (seeded) return { kind: "", state: seeded };
  return { kind: "", state: null };
}

async function publicView(env, slug, serviceSlug) {
  const { state } = await baseState(env, slug, null);
  if (!state) return json({ ok: false, message: "That studio page was not found." }, 404);
  return json({ ok: true, public: toPublic(state, { serviceSlug }), persisted: !!storeKind(env) });
}

async function nextView(env, slug, serviceId) {
  const { state } = await baseState(env, slug, null);
  if (!state) return json({ ok: false, message: "That studio page was not found." }, 404);
  return json({ ok: true, slots: nextOpenings(state, serviceId, Date.now(), 3) });
}

async function ownerState(env, request, slug) {
  const { state } = await baseState(env, slug, null);
  if (!state) return json({ ok: false, message: "That studio page was not found." }, 404);
  if (!safeEqual(ownerCode(request, null), state.tenant.accessCode)) {
    return json({ ok: false, message: "That access code does not match." }, 401);
  }
  return json({ ok: true, state, persisted: !!storeKind(env) });
}

async function operate(env, request) {
  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    return json({ ok: false, message: error.status === 413 ? "That upload is too large." : "Could not read the request." }, error.status || 400);
  }
  const slug = String(body.slug || "");
  const { kind, state } = await baseState(env, slug, body);
  if (!state) return json({ ok: false, message: "That studio page was not found." }, 404);
  const role = body.role === "owner" ? "owner" : "guest";
  if (role === "owner" || !PUBLIC_OPS.has(body.op)) {
    if (!safeEqual(ownerCode(request, body), state.tenant.accessCode)) {
      return json({ ok: false, error: "auth", message: "That access code does not match." }, 401);
    }
  }
  const result = reduce(state, body.op, body.payload || {}, Date.now(), { role: role === "owner" ? "owner" : "guest" });
  let deliveries = [];
  if (result.ok) {
    if (kind) await saveRecord(env, slug, result.state);
    deliveries = await dispatchEffects(env || {}, result.state, result.effects);
  }
  const payload = {
    ok: result.ok,
    error: result.error,
    message: result.message,
    booking: result.booking,
    bookings: result.bookings,
    link: result.link,
    path: result.path,
    pack: result.pack,
    poll: result.poll,
    review: result.review,
    persisted: !!kind,
    deliveries,
  };
  if (!kind || role === "owner") payload.state = result.ok ? result.state : undefined;
  return json(payload, result.ok ? 200 : 400);
}

async function reminders(env, request) {
  const secret = env && env.JOB_SECRET;
  if (secret && request.headers.get("x-job-secret") !== secret) {
    return json({ ok: false, message: "Not allowed." }, 401);
  }
  if (!secret && storeKind(env)) return json({ ok: false, message: "Set JOB_SECRET before running reminders." }, 401);
  const body = await readBody(request).catch(() => ({}));
  const slug = body.slug || "demo-stylist";
  const { kind, state } = await baseState(env, slug, body);
  if (!state) return json({ ok: false, message: "That studio page was not found." }, 404);
  const result = reduce(state, "runReminders", {}, Date.now(), { role: "job" });
  if (result.ok && kind) await saveRecord(env, slug, result.state);
  const deliveries = result.ok ? await dispatchEffects(env || {}, result.state, result.effects) : [];
  return json({ ok: result.ok, sent: (result.sent || []).length, deliveries, persisted: !!kind, state: kind ? undefined : result.state });
}

async function apiList(env, request, url) {
  const slug = url.searchParams.get("slug") || "demo-stylist";
  const { state } = await baseState(env, slug, null);
  if (!state) return json({ ok: false, message: "Not found." }, 404);
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!safeEqual(token, state.tenant.apiToken)) return json({ ok: false, message: "Bad token." }, 401);
  return json({ ok: true, bookings: state.bookings || [] });
}

async function apiExport(env, request, url) {
  const slug = url.searchParams.get("slug") || "demo-stylist";
  const { state } = await baseState(env, slug, null);
  if (!state) return json({ ok: false, message: "Not found." }, 404);
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!safeEqual(token, state.tenant.apiToken) && !safeEqual(request.headers.get("x-access-code") || "", state.tenant.accessCode)) {
    return json({ ok: false, message: "Bad token." }, 401);
  }
  return new Response(bookingsCsv(state), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${slug}-bookings.csv"`,
      "cache-control": "no-store",
    },
  });
}

async function busy(env, slug) {
  const { state } = await baseState(env, slug, null);
  if (!state) return json({ ok: false, message: "Not found." }, 404);
  const now = Date.now();
  let external = [];
  try {
    external = await listExternalBusy(env || {}, state.tenant, now, now + 60 * 86400000);
  } catch (error) {
    console.error("busy", error && error.message);
  }
  return json({ ok: true, busy: (state.busy || []).concat(external) });
}

function redirectUri(url, provider) {
  return `${url.origin}/api/booking/oauth/${provider}/callback`;
}

function oauthStart(env, url, provider) {
  const slug = url.searchParams.get("slug") || "demo-stylist";
  const target = provider === "google"
    ? googleConnectUrl(env || {}, redirectUri(url, "google"), slug)
    : outlookConnectUrl(env || {}, redirectUri(url, "outlook"), slug);
  if (!target) {
    return Response.redirect(`${url.origin}/booking/dashboard?tenant=${encodeURIComponent(slug)}&calendar=missing`, 302);
  }
  return Response.redirect(target, 302);
}

async function oauthCallback(env, url, provider) {
  const slug = url.searchParams.get("state") || "demo-stylist";
  const code = url.searchParams.get("code") || "";
  const exchanged = provider === "google"
    ? await exchangeGoogleCode(env || {}, code, redirectUri(url, "google"))
    : await exchangeOutlookCode(env || {}, code, redirectUri(url, "outlook"));
  const refresh = exchanged && exchanged.refresh_token;
  if (!refresh) {
    return Response.redirect(`${url.origin}/booking/dashboard?tenant=${encodeURIComponent(slug)}&calendar=error`, 302);
  }
  const { kind, state } = await baseState(env, slug, null);
  if (state && kind) {
    state.tenant.calendar = state.tenant.calendar || {};
    state.tenant.calendar[provider === "google" ? "googleRefresh" : "outlookRefresh"] = refresh;
    state.tenant.calendar[provider] = "connected";
    await saveRecord(env, slug, state);
    return Response.redirect(`${url.origin}/booking/dashboard?tenant=${encodeURIComponent(slug)}&calendar=connected`, 302);
  }
  const hash = `${provider}Refresh=${encodeURIComponent(refresh)}`;
  return Response.redirect(`${url.origin}/booking/dashboard?tenant=${encodeURIComponent(slug)}&calendar=connected#${hash}`, 302);
}

async function ics(env, slug, url) {
  const { state } = await baseState(env, slug, null);
  if (!state) return json({ ok: false, message: "Not found." }, 404);
  const booking = (state.bookings || []).find((item) => item.id === url.searchParams.get("id"));
  if (!booking || booking.manageToken !== url.searchParams.get("token")) {
    return json({ ok: false, message: "That visit was not found." }, 404);
  }
  const text = buildIcs({
    uid: booking.id,
    start: booking.start,
    end: booking.end,
    title: `${booking.serviceName} with ${state.tenant.name}`,
    description: `Manage: ${url.origin}/book/${slug}/manage?id=${booking.id}&token=${booking.manageToken}`,
    location: booking.location || state.tenant.address,
    url: `${url.origin}/book/${slug}/manage?id=${booking.id}&token=${booking.manageToken}`,
  });
  return new Response(text, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": "attachment; filename=visit.ics",
    },
  });
}
