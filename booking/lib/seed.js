import { addDays, dateKey, partsInZone, weekdayKeyAtNoon, zonedToUtc } from "./time.js";
import { emptyWeek } from "./engine.js";

const ZONE = "America/New_York";
const ADDRESS = "4498 Ladson Rd, Summerville, SC";

function upcoming(now, weekday, hour, minute) {
  const part = partsInZone(now, ZONE);
  let cursor = { year: part.year, month: part.month, day: part.day };
  for (let i = 1; i <= 21; i++) {
    cursor = addDays(cursor.year, cursor.month, cursor.day, 1);
    const key = dateKey(cursor.year, cursor.month, cursor.day);
    if (weekdayKeyAtNoon(key, ZONE) === weekday) {
      return zonedToUtc(cursor.year, cursor.month, cursor.day, hour, minute, ZONE);
    }
  }
  return now + 86400000;
}

function dayWork() {
  return [
    { start: "09:00", end: "13:00" },
    { start: "14:00", end: "18:00" },
  ];
}

const questions = [
  { id: "q_history", type: "long", label: "What are we doing with your hair, and what have you tried lately?", required: false },
  { id: "q_allergy", type: "short", label: "Any allergies or sensitivities?", required: true },
  { id: "q_visit", type: "single", label: "Have you been to this suite before?", required: true, options: ["First visit", "I have been in before"] },
  { id: "q_photo", type: "photo", label: "Reference photo", required: false },
  { id: "q_consent", type: "single", label: "I understand online changes close 24 hours before the visit.", required: true, options: ["I agree"] },
];

export function createDemoState(now = Date.now()) {
  const days = emptyWeek();
  days.tue = dayWork();
  days.wed = dayWork();
  days.thu = dayWork();
  days.fri = [{ start: "09:00", end: "15:00" }];
  days.sat = [{ start: "09:00", end: "14:00" }];

  const part = partsInZone(now, ZONE);
  const off = addDays(part.year, part.month, part.day, 1);
  const offKey = dateKey(off.year, off.month, off.day);
  const visitStart = upcoming(now, "tue", 11, 0);
  const fridayHold = upcoming(now, "fri", 12, 0);

  const schedule = {
    mode: "days",
    days,
    overrides: [{ date: offKey, kind: "off", windows: [] }],
  };

  const saturday = emptyWeek();
  saturday.sat = [{ start: "11:00", end: "14:00" }];

  return {
    tenant: {
      slug: "demo-stylist",
      name: "Demo Stylist",
      business: "Demo Color Studio",
      bio: "Cuts, color, and brows in a private suite at Oh La La Salon & Studios.",
      photo: "/images/real/tenant-hair-1.webp",
      timezone: ZONE,
      address: ADDRESS,
      email: "demo-stylist@example.com",
      phone: "(843) 555-0148",
      showPrices: false,
      accessCode: "studio-demo",
      apiToken: "demo-token-studio",
      language: "en",
      replyTo: "demo-stylist@example.com",
      ccEmails: [],
      taxRateBps: 0,
      theme: {
        bg: "#FDFAF8",
        ink: "#2A1720",
        accent: "#5D1A3A",
        blush: "#EFD9CE",
      },
      schedule,
      calendar: { google: "stub", outlook: "stub", icsUrl: "" },
      paymentMode: "test",
    },
    services: [
      {
        id: "svc_cut",
        slug: "signature-cut",
        name: "Signature cut",
        description: "A consult, cut, and finish in the suite.",
        durationMin: 45,
        amountCents: 6800,
        currency: "USD",
        active: true,
        unlisted: false,
        sort: 1,
        bufferBeforeMin: 10,
        bufferAfterMin: 10,
        minNoticeMin: 120,
        maxDaysAhead: 45,
        slotIntervalMin: 15,
        capacity: 1,
        limits: { day: 0, week: 0, month: 0, total: 0 },
        onePerEmail: false,
        ignoreExternal: false,
        lookBusy: 0,
        allowGuests: true,
        requiresApproval: false,
        cancelCutoffHours: 24,
        rescheduleCutoffHours: 24,
        allowClientCancel: true,
        allowClientReschedule: true,
        cancelFeeCents: 0,
        noShowFeeCents: 0,
        depositCents: 0,
        questions,
        location: { kind: "in_person", address: ADDRESS },
        reminders: [
          { channel: "email", minutesBefore: 1440 },
          { channel: "email", minutesBefore: 60 },
          { channel: "sms", minutesBefore: 120 },
        ],
        followups: [
          { kind: "review", minutesAfter: 60, enabled: true },
          { kind: "rebook", minutesAfter: 20160, enabled: true },
        ],
        addons: [{ id: "add_gloss", name: "Add a gloss", amountCents: 2800 }],
        confirmationNote: "Come in with dry hair if you can.",
      },
      {
        id: "svc_gloss",
        slug: "gloss-and-style",
        name: "Gloss and style",
        description: "Shine treatment and a blowout. Plan on a little extra chair time.",
        durationMin: 75,
        amountCents: 9200,
        currency: "USD",
        active: true,
        unlisted: false,
        sort: 2,
        bufferBeforeMin: 10,
        bufferAfterMin: 15,
        minNoticeMin: 180,
        maxDaysAhead: 45,
        slotIntervalMin: 15,
        capacity: 1,
        limits: { day: 0, week: 0, month: 0, total: 0 },
        allowClientCancel: true,
        allowClientReschedule: true,
        cancelCutoffHours: 24,
        rescheduleCutoffHours: 24,
        questions: questions.slice(0, 3),
        location: { kind: "in_person", address: ADDRESS },
      },
      {
        id: "svc_color",
        slug: "full-color",
        name: "Full color",
        description: "All-over color with a finish. Book a consult first if this is a big change.",
        durationMin: 150,
        amountCents: 18500,
        currency: "USD",
        active: true,
        unlisted: false,
        sort: 3,
        bufferBeforeMin: 15,
        bufferAfterMin: 15,
        minNoticeMin: 1440,
        maxDaysAhead: 60,
        slotIntervalMin: 30,
        capacity: 1,
        limits: { day: 2, week: 0, month: 0, total: 0 },
        allowClientCancel: true,
        allowClientReschedule: true,
        cancelCutoffHours: 48,
        rescheduleCutoffHours: 48,
        questions,
        location: { kind: "in_person", address: ADDRESS },
      },
      {
        id: "svc_brow",
        slug: "brow-shape",
        name: "Brow shape",
        description: "Map, shape, and a clean finish.",
        durationMin: 30,
        amountCents: 3800,
        currency: "USD",
        active: true,
        unlisted: false,
        sort: 4,
        bufferBeforeMin: 5,
        bufferAfterMin: 5,
        minNoticeMin: 60,
        maxDaysAhead: 30,
        slotIntervalMin: 15,
        capacity: 1,
        limits: { day: 0, week: 0, month: 0, total: 0 },
        allowClientCancel: true,
        allowClientReschedule: true,
        cancelCutoffHours: 24,
        rescheduleCutoffHours: 24,
        questions: [
          { id: "q_brow", type: "single", label: "I agree to a brow shape today.", required: true, options: ["I agree"] },
        ],
        location: { kind: "in_person", address: ADDRESS },
      },
      {
        id: "svc_consult",
        slug: "color-consult",
        name: "Color consult",
        description: "A private consult before a first color. This link is unlisted.",
        durationMin: 30,
        amountCents: 0,
        currency: "USD",
        active: true,
        unlisted: true,
        sort: 5,
        bufferBeforeMin: 0,
        bufferAfterMin: 10,
        minNoticeMin: 240,
        maxDaysAhead: 30,
        slotIntervalMin: 30,
        capacity: 1,
        limits: { day: 0, week: 0, month: 0, total: 0 },
        allowClientCancel: true,
        allowClientReschedule: true,
        cancelCutoffHours: 24,
        rescheduleCutoffHours: 24,
        questions: questions.slice(0, 2),
        location: { kind: "in_person", address: ADDRESS },
      },
      {
        id: "svc_class",
        slug: "saturday-brow-studio",
        name: "Saturday brow studio",
        description: "A small group. Each person books their own seat.",
        durationMin: 90,
        amountCents: 5500,
        currency: "USD",
        active: true,
        unlisted: false,
        sort: 6,
        bufferBeforeMin: 0,
        bufferAfterMin: 15,
        minNoticeMin: 720,
        maxDaysAhead: 40,
        slotIntervalMin: 90,
        capacity: 6,
        limits: { day: 0, week: 0, month: 0, total: 0 },
        allowClientCancel: true,
        allowClientReschedule: true,
        cancelCutoffHours: 24,
        rescheduleCutoffHours: 24,
        schedule: { mode: "days", days: saturday, overrides: [] },
        location: { kind: "in_person", address: ADDRESS },
        questions: [],
      },
      {
        id: "svc_bridal",
        slug: "bridal-trial",
        name: "Bridal trial",
        description: "Trial style. The stylist confirms the visit before it is final.",
        durationMin: 90,
        amountCents: 12000,
        currency: "USD",
        active: true,
        unlisted: false,
        sort: 7,
        bufferBeforeMin: 15,
        bufferAfterMin: 15,
        minNoticeMin: 2880,
        maxDaysAhead: 90,
        slotIntervalMin: 30,
        capacity: 1,
        limits: { day: 1, week: 0, month: 0, total: 0 },
        requiresApproval: true,
        allowClientCancel: true,
        allowClientReschedule: true,
        cancelCutoffHours: 72,
        rescheduleCutoffHours: 72,
        questions,
        location: { kind: "in_person", address: ADDRESS },
      },
    ],
    bookings: [
      {
        id: "bk_demo_visit",
        manageToken: "tk_demo_visit",
        serviceId: "svc_cut",
        serviceName: "Signature cut",
        hostId: "owner",
        name: "Jordan Lee",
        email: "jordan.lee@example.com",
        phone: "8435550148",
        guests: [],
        answers: [],
        photo: "",
        start: visitStart,
        end: visitStart + 45 * 60000,
        timezone: ZONE,
        location: ADDRESS,
        status: "confirmed",
        seats: 1,
        bufferBeforeMin: 10,
        bufferAfterMin: 10,
        currency: "USD",
        catalogCents: 6800,
        chargeCents: 6800,
        balanceCents: 0,
        paymentStatus: "test_paid",
        paymentMode: "test",
        reminders: [
          { channel: "email", minutesBefore: 1440, sent: false },
          { channel: "sms", minutesBefore: 120, sent: false },
        ],
        followups: [],
        createdAt: now,
      },
    ],
    reviews: [
      {
        id: "rv_demo",
        bookingId: "",
        serviceId: "svc_cut",
        name: "Sam P.",
        stars: 5,
        text: "Quiet suite and an easy way to book the next cut.",
        at: now - 86400000 * 6,
        reply: "Thank you, Sam. See you next time.",
      },
    ],
    waitlist: [],
    coupons: [
      { id: "cp_hello", code: "HELLO", kind: "free", active: true, used: 0, usesByEmail: {}, perEmail: 1 },
      { id: "cp_gift", code: "GIFTDEMO", kind: "balance", remainingCents: 2500, active: true, used: 0, usesByEmail: {} },
    ],
    blocks: [],
    onceLinks: [],
    polls: [
      {
        id: "poll_demo",
        serviceId: "svc_consult",
        title: "Which consult time works?",
        options: [upcoming(now, "wed", 10, 0), upcoming(now, "thu", 15, 0)],
        votes: [],
        status: "open",
      },
    ],
    packs: [],
    packOffers: [
      { id: "offer_gloss", serviceId: "svc_gloss", name: "Gloss club, four visits", credits: 4, expiryDays: 90, amountCents: 32000 },
    ],
    webhooks: [],
    busy: [
      { id: "busy_demo", start: fridayHold, end: fridayHold + 60 * 60000, title: "Personal hold" },
    ],
    notifications: [
      { id: "ntf_demo", at: now, type: "hello", detail: "Demo studio is ready." },
    ],
    contacts: [
      { id: "ct_jordan", email: "jordan.lee@example.com", name: "Jordan Lee", phone: "8435550148", visits: 1, createdAt: now },
    ],
    hosts: [],
  };
}
