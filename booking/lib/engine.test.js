import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { zonedToUtc, dateKey } from "./time.js";
import { formatMoney } from "./money.js";
import { createDemoState } from "./seed.js";
import { createSeedState } from "./tenant-seeds.js";
import { nextOpenings } from "./next.js";
import { confirmationEmail } from "./messages.js";
import { generateSlots, explainDate, windowsForDate } from "./engine.js";
import { reduce } from "./actions.js";
import { toPublic, assertNoPublicMoney } from "./public.js";
import { chargeTestPayment } from "./adapters.js";
import { buildIcs, parseIcsBusy } from "./ics.js";

const NOW = Date.UTC(2026, 11, 2, 15, 0, 0);
const ZONE = "America/New_York";

function cut(state) {
  return state.services.find((service) => service.slug === "signature-cut");
}

test("9:00 Eastern in December is 14:00 UTC", () => {
  const ms = zonedToUtc(2026, 12, 8, 9, 0, ZONE);
  assert.equal(new Date(ms).toISOString(), "2026-12-08T14:00:00.000Z");
});

test("demo menu has open times and hides the taken chair", () => {
  const state = createDemoState(NOW);
  const slots = generateSlots(state, cut(state), NOW);
  assert.ok(slots.length > 5);
  const visit = state.bookings[0].start;
  assert.equal(slots.some((slot) => slot.start === visit), false);
  const price = JSON.stringify(toPublic(state));
  assert.equal(price.includes("amountCents"), false);
  assert.equal(assertNoPublicMoney(toPublic(state)), true);
  assert.equal(formatMoney(6800, "USD", false), "");
  assert.equal(formatMoney(6800, "USD", true)[0], String.fromCharCode(36));
});

test("suite tenants match the site config and hide prices", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  for (const slug of ["cultural-hair-care", "petal-nail-studio"]) {
    const config = JSON.parse(readFileSync(join(root, "tenant-sites", "tenants", slug + ".json"), "utf8"));
    const state = createSeedState(slug, NOW);
    assert.equal(state.tenant.showPrices, false);
    assert.equal(state.tenant.slug, slug);
    assert.equal(state.services.length, config.services.length);
    config.services.forEach((service, index) => {
      const got = state.services[index];
      assert.equal(got.name, service.name);
      assert.equal(got.slug, service.slug);
      assert.equal(got.durationMin, service.durationMin);
      if (service.price == null) assert.equal(got.amountKnown, false);
      else assert.equal(got.amountCents, Math.round(service.price * 100));
    });
    const pub = toPublic(state);
    assert.equal(JSON.stringify(pub).includes("amountCents"), false);
    assert.equal(assertNoPublicMoney(pub), true);
    assert.equal(JSON.stringify(state).includes("420-9965"), false);
    assert.ok(generateSlots(state, state.services[0], NOW).length > 0, slug);
    const next = nextOpenings(state, state.services[0].slug, NOW, 3);
    assert.equal(next.length, 3);
    assert.equal(JSON.stringify(next).includes("amountCents"), false);
  }
  const cultural = createSeedState("cultural-hair-care", NOW);
  cultural.tenant.showPrices = true;
  const shown = toPublic(cultural);
  const hydration = shown.services.find((service) => service.slug === "hair-hydration-treatment");
  assert.equal(hydration.amountCents, undefined);
  assert.equal(hydration.paymentRequired, false);
  const cut = shown.services.find((service) => service.slug === "curly-haircut");
  assert.equal(cut.amountCents, 8500);
  const booked = createSeedState("cultural-hair-care", NOW);
  const mail = confirmationEmail(booked, {
    id: "bk",
    serviceId: booked.services[0].id,
    serviceName: booked.services[0].name,
    name: "Ada",
    email: "ada@example.com",
    start: NOW,
    end: NOW,
    status: "confirmed",
    chargeCents: 0,
    timezone: "America/New_York",
  });
  assert.match(mail.text, /Book again: \/book\/cultural-hair-care\?service=curly-haircut/);
  assert.equal(mail.text.includes(String.fromCharCode(36)), false);
  const consult = booked.services.find((service) => service.slug === "new-client-consult");
  assert.equal(consult.questions.some((question) => question.type === "photo"), true);
  assert.equal(consult.depositCents, 0);
});

test("buffers from another service keep the next visit out of the gap", () => {
  const state = createDemoState(NOW);
  const color = state.services.find((service) => service.id === "svc_color");
  const start = zonedToUtc(2026, 12, 8, 9, 0, ZONE);
  state.bookings.push({
    id: "bk_color",
    serviceId: "svc_color",
    status: "confirmed",
    start,
    end: start + 150 * 60000,
    bufferBeforeMin: 15,
    bufferAfterMin: 15,
  });
  const slots = generateSlots(state, cut(state), NOW).filter((slot) => dateKeyFrom(slot.start) === "2026-12-08");
  const tooSoon = zonedToUtc(2026, 12, 8, 11, 30, ZONE);
  assert.equal(slots.some((slot) => slot.start === tooSoon), false);
  const later = slots.find((slot) => slot.start >= start + 150 * 60000 + 15 * 60000);
  assert.ok(later);
});

test("minimum notice and booking window", () => {
  const state = createDemoState(NOW);
  const service = cut(state);
  service.minNoticeMin = 60 * 24 * 5;
  service.maxDaysAhead = 3;
  const slots = generateSlots(state, service, NOW);
  assert.equal(slots.length, 0);
});

test("a cancelled visit does not hold the chair", () => {
  const state = createDemoState(NOW);
  state.bookings[0].status = "cancelled";
  const slots = generateSlots(state, cut(state), NOW);
  assert.equal(slots.some((slot) => slot.start === state.bookings[0].start), true);
});

test("time off wins over extra hours", () => {
  const schedule = {
    mode: "week",
    days: { sun: [], mon: [], tue: [{ start: "09:00", end: "12:00" }], wed: [], thu: [], fri: [], sat: [] },
    overrides: [
      { date: "2026-12-08", kind: "extra", windows: [{ start: "16:00", end: "18:00" }] },
      { date: "2026-12-08", kind: "off", windows: [{ start: "16:00", end: "17:00" }] },
    ],
  };
  const windows = windowsForDate(schedule, "2026-12-08", ZONE);
  assert.deepEqual(windows, [
    { start: "09:00", end: "12:00" },
    { start: "17:00", end: "18:00" },
  ]);
});

test("daily cap hides the rest of the day", () => {
  const state = createDemoState(NOW);
  const service = cut(state);
  service.limits = { day: 1, week: 0, month: 0, total: 0 };
  const slots = generateSlots(state, service, NOW);
  const day = dateKeyFrom(state.bookings[0].start);
  assert.equal(slots.some((slot) => slot.dateKey === day), false);
});

test("group seats stay open until the room is full", () => {
  const state = createDemoState(NOW);
  const service = state.services.find((item) => item.id === "svc_class");
  const slots = generateSlots(state, service, NOW);
  assert.ok(slots.length);
  const start = slots[0].start;
  for (let i = 0; i < 5; i++) {
    state.bookings.push({
      id: `bk_class_${i}`,
      serviceId: service.id,
      status: "confirmed",
      start,
      end: slots[0].end,
      seats: 1,
      bufferBeforeMin: 0,
      bufferAfterMin: 0,
    });
  }
  const left = generateSlots(state, service, NOW).find((slot) => slot.start === start);
  assert.equal(left.seatsLeft, 1);
});

test("book, free code, cutoff, and reschedule", () => {
  const state = createDemoState(NOW);
  const service = cut(state);
  const slot = generateSlots(state, service, NOW).find((item) => item.dateKey > "2026-12-09");
  const booked = reduce(state, "book", {
    serviceId: service.id,
    start: slot.start,
    name: "Avery Quinn",
    email: "avery@example.com",
    phone: "8435550199",
    couponCode: "HELLO",
    answers: [
      { id: "q_allergy", label: "Allergies", value: "None" },
      { id: "q_visit", label: "Visit", value: "First visit" },
      { id: "q_consent", label: "Policy", value: "I agree" },
    ],
    openedAt: NOW - 5000,
  }, NOW);
  assert.equal(booked.ok, true, booked.message);
  assert.equal(booked.booking.chargeCents, 0);
  assert.equal(booked.booking.paymentStatus, "not_required");
  assert.ok(booked.effects.some((effect) => effect.type === "email" && effect.to === "avery@example.com"));
  const soon = reduce(booked.state, "cancel", {
    id: booked.booking.id,
    token: booked.booking.manageToken,
  }, booked.booking.start - 60 * 60000);
  assert.equal(soon.ok, false);
  assert.equal(soon.error, "cutoff");
  const early = reduce(booked.state, "cancel", {
    id: booked.booking.id,
    token: booked.booking.manageToken,
  }, booked.booking.start - 48 * 3600000);
  assert.equal(early.ok, true);
  assert.equal(early.state.bookings.find((item) => item.id === booked.booking.id).status, "cancelled");
  const again = reduce(state, "book", {
    serviceId: service.id,
    start: slot.start,
    name: "Avery Quinn",
    email: "avery@example.com",
    answers: [
      { id: "q_allergy", value: "None" },
      { id: "q_visit", value: "First visit" },
      { id: "q_consent", value: "I agree" },
    ],
    openedAt: NOW - 5000,
  }, NOW);
  const other = generateSlots(again.state, service, NOW).find((item) => item.start !== slot.start);
  const moved = reduce(again.state, "reschedule", {
    id: again.booking.id,
    token: again.booking.manageToken,
    start: other.start,
  }, NOW);
  assert.equal(moved.ok, true, moved.message);
  assert.equal(moved.booking.start, other.start);
});

test("host can still cancel inside the cutoff", () => {
  const state = createDemoState(NOW);
  const result = reduce(state, "cancel", { id: "bk_demo_visit" }, state.bookings[0].start - 60000, { role: "owner" });
  assert.equal(result.ok, true);
});

test("approval waits and a blocked email cannot book", () => {
  const state = createDemoState(NOW);
  state.blocks.push("nope@example.com");
  const bridal = state.services.find((service) => service.id === "svc_bridal");
  const slot = generateSlots(state, bridal, NOW)[0];
  assert.ok(slot);
  const denied = reduce(state, "book", {
    serviceId: bridal.id,
    start: slot.start,
    name: "No Body",
    email: "nope@example.com",
    answers: [
      { id: "q_allergy", value: "None" },
      { id: "q_visit", value: "First visit" },
      { id: "q_consent", value: "I agree" },
    ],
  }, NOW);
  assert.equal(denied.ok, false);
  const pending = reduce(state, "book", {
    serviceId: bridal.id,
    start: slot.start,
    name: "Casey Drew",
    email: "casey@example.com",
    answers: [
      { id: "q_allergy", value: "None" },
      { id: "q_visit", value: "First visit" },
      { id: "q_consent", value: "I agree" },
    ],
    openedAt: NOW - 4000,
  }, NOW);
  assert.equal(pending.ok, true, pending.message);
  assert.equal(pending.booking.status, "awaiting_approval");
  const approved = reduce(pending.state, "setStatus", { id: pending.booking.id, status: "confirmed" }, NOW, { role: "owner" });
  assert.equal(approved.booking.status, "confirmed");
});

test("round robin assigns one free stylist", () => {
  const state = createDemoState(NOW);
  const service = cut(state);
  service.assignment = "round_robin";
  service.schedule = null;
  state.hosts = [
    { id: "a", name: "Ari", priority: 1, schedule: state.tenant.schedule, busy: [] },
    { id: "b", name: "Blair", priority: 2, schedule: state.tenant.schedule, busy: [] },
  ];
  const slot = generateSlots(state, service, NOW)[0];
  const booked = reduce(state, "book", {
    serviceId: service.id,
    start: slot.start,
    name: "Riley Chen",
    email: "riley@example.com",
    answers: [
      { id: "q_allergy", value: "None" },
      { id: "q_visit", value: "First visit" },
      { id: "q_consent", value: "I agree" },
    ],
    openedAt: NOW - 3000,
  }, NOW);
  assert.equal(booked.ok, true, booked.message);
  assert.equal(booked.booking.hostId, "b");
});

test("calendar file and busy feed", () => {
  const ics = buildIcs({
    uid: "visit-1",
    start: Date.UTC(2026, 11, 8, 16, 0, 0),
    end: Date.UTC(2026, 11, 8, 17, 0, 0),
    title: "Signature cut",
    description: "Suite visit",
    location: "4498 Ladson Rd",
  });
  assert.match(ics, /BEGIN:VEVENT/);
  const busy = parseIcsBusy("BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20261208T160000Z\nDTEND:20261208T170000Z\nSUMMARY:Hold\nEND:VEVENT\nEND:VCALENDAR");
  assert.equal(busy.length, 1);
  assert.equal(busy[0].start, Date.UTC(2026, 11, 8, 16, 0, 0));
});

test("live card keys are refused", async () => {
  const result = await chargeTestPayment({ STRIPE_SECRET_KEY: "sk_live_example" }, { amountCents: 100, bookingId: "bk" });
  assert.equal(result.status, "live_mode_refused");
  const stub = await chargeTestPayment({}, { amountCents: 100, bookingId: "bk" });
  assert.equal(stub.mode, "stub");
});

test("explain a closed day", () => {
  const state = createDemoState(NOW);
  const info = explainDate(state, cut(state), "2026-12-06", NOW);
  assert.ok(info.reasons.some((reason) => /Closed|Time off|window/i.test(reason)));
});

test("api health and a demo booking", async () => {
  const { onRequest } = await import("../../functions/api/booking/[[path]].js");
  const health = await onRequest({
    request: new Request("http://localhost/api/booking/health"),
    env: {},
  });
  const healthBody = await health.json();
  assert.equal(healthBody.persisted, false);
  assert.equal(healthBody.mode, "demo");
  const state = createDemoState(NOW);
  const service = cut(state);
  const slot = generateSlots(state, service, NOW).find((item) => item.dateKey > "2026-12-09");
  const response = await onRequest({
    request: new Request("http://localhost/api/booking/op", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "demo-stylist",
        op: "book",
        role: "guest",
        state,
        payload: {
          serviceId: service.id,
          start: slot.start,
          name: "Quinn Hale",
          email: "quinn@example.com",
          couponCode: "HELLO",
          openedAt: NOW - 5000,
          answers: [
            { id: "q_allergy", value: "None" },
            { id: "q_visit", value: "First visit" },
            { id: "q_consent", value: "I agree" },
          ],
        },
      }),
    }),
    env: {},
  });
  const body = await response.json();
  assert.equal(body.ok, true, body.message);
  assert.equal(body.persisted, false);
  assert.equal(body.booking.paymentStatus, "not_required");
  assert.equal(body.deliveries.some((item) => item.type === "email" && item.provider === "stub"), true);
  const refused = await onRequest({
    request: new Request("http://localhost/api/booking/op", {
      method: "POST",
      headers: { "content-type": "application/json", "x-access-code": "nope" },
      body: JSON.stringify({ slug: "demo-stylist", op: "setTenant", role: "owner", state, payload: { tenant: { bio: "x" } } }),
    }),
    env: {},
  });
  assert.equal(refused.status, 401);
});

test("new files do not print currency amounts or the other product name", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const files = [];
  walk(join(root, "booking"), files);
  walk(join(root, "functions", "api", "booking"), files);
  const dollar = /\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)/;
  const week = /\/\s*wks?\b|\/\s*weeks?\b|\bper\s+weeks?\b|\ba\s+weeks?\b|\bweekly\b/i;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.equal(dollar.test(text), false, file);
    const brand = String.fromCharCode(116, 105, 100, 121, 99, 97, 108);
    assert.equal(text.toLowerCase().includes(brand), false, file);
    const lines = text.split(/\n/);
    lines.forEach((line, index) => {
      if (week.test(line) && /\d{2,}/.test(line)) {
        assert.fail(`${file}:${index + 1} mixes a week phrase with a number`);
      }
    });
  }
});

function dateKeyFrom(ms) {
  const part = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
  return part;
}

function walk(dir, files) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
}

void dateKey;
