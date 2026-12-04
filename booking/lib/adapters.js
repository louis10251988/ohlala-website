// Email, SMS, calendar, and card adapters. Live card charges are refused.
// With no keys, every call stays in stub mode and records what it would send.

import { isUsCaPhone, e164Us } from "./text.js";

function stripeMode(secret) {
  const key = String(secret || "");
  if (key.startsWith("sk_live")) return "live";
  if (key.startsWith("sk_test")) return "test";
  return "stub";
}

export async function chargeTestPayment(env, effect) {
  const mode = stripeMode(env && env.STRIPE_SECRET_KEY);
  if (mode === "live") {
    return { ok: false, provider: "stripe", status: "live_mode_refused" };
  }
  if (mode === "stub" || !(effect.amountCents > 0)) {
    return { ok: true, provider: "stripe", mode: "stub", status: "test_confirmed", id: `test_${effect.bookingId || "pay"}` };
  }
  const body = new URLSearchParams({
    amount: String(effect.amountCents),
    currency: String(effect.currency || "usd").toLowerCase(),
    confirm: "true",
    payment_method: "pm_card_visa",
    "automatic_payment_methods[enabled]": "true",
    "automatic_payment_methods[allow_redirects]": "never",
  });
  if (effect.bookingId) body.set("metadata[booking_id]", effect.bookingId);
  const response = await fetch("https://api.stripe.com/v1/payment_intents", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { ok: false, provider: "stripe", mode: "test", status: "error", detail: payload.error && payload.error.message };
  }
  return { ok: true, provider: "stripe", mode: "test", status: payload.status || "succeeded", id: payload.id };
}

export async function sendEmail(env, effect) {
  const provider = String((env && env.EMAIL_PROVIDER) || "").toLowerCase();
  const key = env && env.EMAIL_API_KEY;
  const from = env && env.EMAIL_FROM;
  if (provider === "resend" && key && from) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [effect.to],
        cc: effect.cc || [],
        reply_to: effect.replyTo || undefined,
        subject: effect.subject,
        text: effect.text,
      }),
    });
    return { ok: response.ok, provider: "resend", status: response.status, to: effect.to, kind: effect.kind };
  }
  if (provider === "postmark" && key && from) {
    const response = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: { "X-Postmark-Server-Token": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        From: from,
        To: effect.to,
        Cc: (effect.cc || []).join(","),
        ReplyTo: effect.replyTo || from,
        Subject: effect.subject,
        TextBody: effect.text,
      }),
    });
    return { ok: response.ok, provider: "postmark", status: response.status, to: effect.to, kind: effect.kind };
  }
  return { ok: true, provider: "stub", status: "queued", to: effect.to, subject: effect.subject, kind: effect.kind };
}

export async function sendSms(env, effect) {
  if (!isUsCaPhone(effect.to)) {
    return { ok: false, provider: "stub", status: "sms_region", to: effect.to };
  }
  const key = env && env.SMS_API_KEY;
  const secret = env && env.SMS_API_SECRET;
  const from = env && env.SMS_FROM;
  if (key && secret && from) {
    const body = new URLSearchParams({
      api_key: key,
      api_secret: secret,
      to: e164Us(effect.to),
      from,
      text: effect.text,
    });
    const response = await fetch("https://rest.nexmo.com/sms/json", { method: "POST", body });
    return { ok: response.ok, provider: "vonage", status: response.status, to: e164Us(effect.to) };
  }
  return { ok: true, provider: "stub", status: "queued", to: e164Us(effect.to), text: effect.text };
}

async function sign(secret, body) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function deliverWebhook(env, hook, effect) {
  if (!hook || !hook.url || hook.active === false) return { ok: false, status: "skipped" };
  const body = JSON.stringify({
    id: `${effect.event}:${effect.data && effect.data.id}:${effect.data && effect.data.start || ""}`,
    event: effect.event,
    data: effect.data,
  });
  const secret = hook.secret || (env && env.BOOKING_SECRET) || "demo-studio";
  try {
    const response = await fetch(hook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Suite-Book-Signature": await sign(secret, body),
      },
      body,
    });
    return { ok: response.ok, status: response.status, url: hook.url };
  } catch (error) {
    return { ok: false, status: "error", url: hook.url, detail: String(error && error.message || error) };
  }
}

async function googleAccess(env, tenant) {
  if (env && env.GOOGLE_CALENDAR_ACCESS_TOKEN) return env.GOOGLE_CALENDAR_ACCESS_TOKEN;
  const refresh = tenant && tenant.calendar && tenant.calendar.googleRefresh;
  if (!refresh || !env || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return "";
  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: refresh,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body });
  if (!response.ok) return "";
  const payload = await response.json();
  return payload.access_token || "";
}

async function outlookAccess(env, tenant) {
  if (env && env.MICROSOFT_GRAPH_TOKEN) return env.MICROSOFT_GRAPH_TOKEN;
  const refresh = tenant && tenant.calendar && tenant.calendar.outlookRefresh;
  if (!refresh || !env || !env.MICROSOFT_CLIENT_ID || !env.MICROSOFT_CLIENT_SECRET) return "";
  const body = new URLSearchParams({
    client_id: env.MICROSOFT_CLIENT_ID,
    client_secret: env.MICROSOFT_CLIENT_SECRET,
    refresh_token: refresh,
    grant_type: "refresh_token",
    scope: "https://graph.microsoft.com/Calendars.ReadWrite offline_access",
  });
  const response = await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", { method: "POST", body });
  if (!response.ok) return "";
  const payload = await response.json();
  return payload.access_token || "";
}

export function googleConnectUrl(env, redirectUri, slug) {
  if (!env || !env.GOOGLE_CLIENT_ID) return "";
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: "https://www.googleapis.com/auth/calendar",
    state: slug,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export function outlookConnectUrl(env, redirectUri, slug) {
  if (!env || !env.MICROSOFT_CLIENT_ID) return "";
  const params = new URLSearchParams({
    client_id: env.MICROSOFT_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    response_mode: "query",
    scope: "offline_access https://graph.microsoft.com/Calendars.ReadWrite",
    state: slug,
  });
  return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params}`;
}

export async function exchangeGoogleCode(env, code, redirectUri) {
  if (!env || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !code) return null;
  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body });
  if (!response.ok) return null;
  return response.json();
}

export async function exchangeOutlookCode(env, code, redirectUri) {
  if (!env || !env.MICROSOFT_CLIENT_ID || !env.MICROSOFT_CLIENT_SECRET || !code) return null;
  const body = new URLSearchParams({
    code,
    client_id: env.MICROSOFT_CLIENT_ID,
    client_secret: env.MICROSOFT_CLIENT_SECRET,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    scope: "offline_access https://graph.microsoft.com/Calendars.ReadWrite",
  });
  const response = await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", { method: "POST", body });
  if (!response.ok) return null;
  return response.json();
}

export async function listExternalBusy(env, tenant, timeMin, timeMax) {
  const blocks = [];
  const google = await googleAccess(env, tenant);
  if (google) {
    const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      headers: { Authorization: `Bearer ${google}`, "content-type": "application/json" },
      body: JSON.stringify({
        timeMin: new Date(timeMin).toISOString(),
        timeMax: new Date(timeMax).toISOString(),
        items: [{ id: (env && env.GOOGLE_CALENDAR_ID) || "primary" }],
      }),
    });
    if (response.ok) {
      const data = await response.json();
      const id = (env && env.GOOGLE_CALENDAR_ID) || "primary";
      const busy = data.calendars && data.calendars[id] && data.calendars[id].busy;
      for (const item of busy || []) {
        blocks.push({ id: `g_${item.start}`, start: Date.parse(item.start), end: Date.parse(item.end), title: "Google calendar" });
      }
    }
  }
  const outlook = await outlookAccess(env, tenant);
  if (outlook) {
    const params = new URLSearchParams({
      startDateTime: new Date(timeMin).toISOString(),
      endDateTime: new Date(timeMax).toISOString(),
    });
    const response = await fetch(`https://graph.microsoft.com/v1.0/me/calendarView?${params}`, {
      headers: { Authorization: `Bearer ${outlook}` },
    });
    if (response.ok) {
      const data = await response.json();
      for (const item of data.value || []) {
        if (item.showAs === "free") continue;
        blocks.push({
          id: `o_${item.id}`,
          start: Date.parse(item.start && item.start.dateTime),
          end: Date.parse(item.end && item.end.dateTime),
          title: "Outlook calendar",
        });
      }
    }
  }
  return blocks.filter((item) => Number.isFinite(item.start) && Number.isFinite(item.end));
}

export async function syncCalendar(env, effect, booking, tenant) {
  if (!booking) {
    return { ok: true, provider: "stub", status: "upsert_queued", bookingId: effect.bookingId };
  }
  const google = await googleAccess(env, tenant);
  if (google) {
    const calendarId = encodeURIComponent((env && env.GOOGLE_CALENDAR_ID) || "primary");
    const event = {
      summary: `${booking.serviceName} · ${booking.name}`,
      description: booking.location || "",
      start: { dateTime: new Date(booking.start).toISOString() },
      end: { dateTime: new Date(booking.end).toISOString() },
    };
    const existing = booking.googleEventId;
    let method = "POST";
    let endpoint = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`;
    if (existing) {
      endpoint += `/${existing}`;
      method = effect.action === "delete" ? "DELETE" : "PATCH";
    }
    const response = await fetch(endpoint, {
      method,
      headers: { Authorization: `Bearer ${google}`, "content-type": "application/json" },
      body: method === "DELETE" ? undefined : JSON.stringify(event),
    });
    if (response.ok && effect.action !== "delete") {
      const saved = await response.json();
      booking.googleEventId = saved.id;
    }
    return { ok: response.ok, provider: "google", status: response.status, bookingId: booking.id };
  }
  const outlook = await outlookAccess(env, tenant);
  if (outlook) {
    const event = {
      subject: `${booking.serviceName} · ${booking.name}`,
      start: { dateTime: new Date(booking.start).toISOString(), timeZone: "UTC" },
      end: { dateTime: new Date(booking.end).toISOString(), timeZone: "UTC" },
    };
    const response = await fetch("https://graph.microsoft.com/v1.0/me/events", {
      method: "POST",
      headers: { Authorization: `Bearer ${outlook}`, "content-type": "application/json" },
      body: JSON.stringify(event),
    });
    return { ok: response.ok, provider: "outlook", status: response.status, bookingId: booking.id };
  }
  return { ok: true, provider: "stub", status: effect.action === "delete" ? "remove_queued" : "upsert_queued", bookingId: effect.bookingId };
}

export async function dispatchEffects(env, state, effects) {
  const results = [];
  for (const effect of effects || []) {
    if (effect.type === "email") results.push({ type: "email", ...(await sendEmail(env, effect)) });
    else if (effect.type === "sms") results.push({ type: "sms", ...(await sendSms(env, effect)) });
    else if (effect.type === "payment") results.push({ type: "payment", ...(await chargeTestPayment(env, effect)) });
    else if (effect.type === "calendar") {
      const booking = state && (state.bookings || []).find((item) => item.id === effect.bookingId);
      results.push({ type: "calendar", ...(await syncCalendar(env, effect, booking, state && state.tenant)) });
    }
    else if (effect.type === "webhook") {
      const hooks = (state && state.webhooks) || [];
      if (!hooks.length) results.push({ type: "webhook", ok: true, status: "none" });
      for (const hook of hooks) results.push({ type: "webhook", ...(await deliverWebhook(env, hook, effect)) });
    }
  }
  return results;
}

export function integrationStatus(env) {
  const stripe = stripeMode(env && env.STRIPE_SECRET_KEY);
  return {
    stripe: stripe === "live" ? "refused" : stripe,
    email: env && env.EMAIL_API_KEY && env.EMAIL_FROM ? (env.EMAIL_PROVIDER || "ready") : "stub",
    sms: env && env.SMS_API_KEY && env.SMS_FROM ? "vonage" : "stub",
    google: env && (env.GOOGLE_CALENDAR_ACCESS_TOKEN || env.GOOGLE_CLIENT_ID) ? "configured" : "stub",
    outlook: env && env.MICROSOFT_CLIENT_ID ? "configured" : "stub",
  };
}
