import { createDemoState } from "./seed.js";
import { emptyWeek } from "./engine.js";

const ZONE = "America/New_York";
const ADDRESS = "4498 Ladson Rd, Summerville, SC";
const PREVIEW_CODE = "studio-demo";
const PREVIEW_TOKEN = "demo-token-studio";

const DAY = {
  Monday: "mon",
  Tuesday: "tue",
  Wednesday: "wed",
  Thursday: "thu",
  Friday: "fri",
  Saturday: "sat",
  Sunday: "sun",
};

const QUESTIONS = [
  {
    id: "q_visit",
    type: "single",
    label: "Have you been to this suite before?",
    required: true,
    options: ["First visit", "I have been in before"],
  },
];

const PHOTO = {
  id: "q_photo",
  type: "photo",
  label: "A photo of your hair, if you have one",
  required: false,
};

// Kept in step with tenant-sites/tenants/*.json. The site build reads the JSON.
// This module stays plain JavaScript so the booking worker can bundle it.
const TENANTS = [
  {
    slug: "cultural-hair-care",
    name: "Fer Cevallos",
    business: "Cultural Hair Care",
    suite: "12",
    bio: "Cultural Hair Care is Fer Cevallos's curly-hair studio inside Oh La La Salon & Studios. She specializes in haircuts for curly hair of all textures, teaches women how to style and care for their natural curls, and offers hair-care products to help them maintain healthy hair at home.",
    phone: "(843) 934-5000",
    email: "culturalhaircare@gmail.com",
    photo: "/tenant-preview/cultural-hair-care/assets/face.webp",
    smsReminders: false,
    theme: { bg: "#F4EFE8", ink: "#1B1916", accent: "#6E2F2A", blush: "#E7DDD2" },
    hours: [
      ["Monday", "09:00", "18:00"],
      ["Tuesday", "09:00", "18:00"],
      ["Wednesday", "09:00", "18:00"],
      ["Thursday", "09:00", "18:00"],
      ["Friday", "09:00", "18:00"],
      ["Saturday", "09:00", "15:00"],
    ],
    services: [
      ["curly-haircut", "Curly Haircut", 60, 85, "A haircut for curly or textured hair."],
      ["curly-haircut-and-styling", "Curly Haircut & Styling", 90, 110, "A curly haircut and styling."],
      ["curly-hair-wash-and-style", "Curly Hair Wash & Style", 60, 65, "A wash and style for curly hair."],
      ["curl-definition-treatment", "Curl Definition Treatment", 45, 55, "A treatment to define curls."],
      ["hair-hydration-treatment", "Hair Hydration Treatment", 45, null, "A hydration treatment for curly hair."],
      ["new-client-consult", "New client? Start with a consult", 20, null, "A short first conversation about your hair. Fer has not confirmed this visit yet."],
    ],
  },
  {
    slug: "petal-nail-studio",
    name: "Nina Cho",
    business: "Petal Nail Studio",
    suite: "18",
    bio: "Petal Nail Studio is a made-up nail studio used to show this template in a second brand. Nina Cho is not a real person and does not rent a suite at Oh La La Salon & Studios.",
    phone: "(843) 555-0144",
    email: "hello@petalnails-example.com",
    photo: "/tenant-preview/petal-nail-studio/assets/favicon.svg",
    smsReminders: false,
    theme: { bg: "#F3F6F3", ink: "#12241C", accent: "#1C5C40", blush: "#E3EFE6" },
    hours: [
      ["Tuesday", "10:00", "19:00"],
      ["Wednesday", "10:00", "19:00"],
      ["Thursday", "10:00", "19:00"],
      ["Friday", "10:00", "19:00"],
      ["Saturday", "09:00", "16:00"],
    ],
    services: [
      ["gel-manicure", "Gel manicure", 60, 48, "Demo service. Gel color on the nails.", 0, 6],
      ["gel-pedicure", "Gel pedicure", 75, 62, "Demo service. Gel color on the toes."],
      ["gel-removal", "Gel removal", 30, 15, "Demo service. Gel taken off."],
      ["nail-art", "Nail art", 45, 25, "Demo service. Art on a set."],
      ["new-client-consult", "New client? Start with a consult", 20, null, "Demo service. A short first visit in this made-up menu."],
    ],
  },
];

function schedule(rows) {
  const days = emptyWeek();
  for (const [day, start, end] of rows) days[DAY[day]] = [{ start, end }];
  return { mode: "days", days, overrides: [] };
}

function service(row, suite) {
  const [slug, name, durationMin, price, description, depositCents, rebookWeeks] = row;
  const known = price != null;
  const weeks = Number(rebookWeeks) || 0;
  return {
    id: "svc_" + slug.replace(/-/g, "_"),
    slug,
    name,
    description: description || "",
    durationMin,
    amountCents: known ? Math.round(price * 100) : 0,
    amountKnown: known,
    currency: "USD",
    active: true,
    unlisted: false,
    sort: 0,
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
    allowGuests: false,
    requiresApproval: false,
    cancelCutoffHours: 24,
    rescheduleCutoffHours: 24,
    allowClientCancel: true,
    allowClientReschedule: true,
    cancelFeeCents: 0,
    noShowFeeCents: 0,
    depositCents: Number(depositCents) || 0,
    questions: slug === "new-client-consult" ? QUESTIONS.concat([PHOTO]) : QUESTIONS,
    location: { kind: "in_person", address: `${ADDRESS}, Suite ${suite}` },
    reminders: [
      { channel: "email", minutesBefore: 1440 },
      { channel: "email", minutesBefore: 60 },
    ],
    followups: weeks > 0 ? [{ kind: "rebook", minutesAfter: weeks * 7 * 24 * 60, enabled: true }] : [],
    addons: [],
    confirmationNote: "",
  };
}

function tenantState(spec) {
  const services = spec.services.map((row, index) => {
    const item = service(row, spec.suite);
    item.sort = index + 1;
    if (spec.smsReminders) item.reminders.push({ channel: "sms", minutesBefore: 120 });
    return item;
  });
  return {
    tenant: {
      slug: spec.slug,
      name: spec.name,
      business: spec.business,
      bio: spec.bio,
      photo: spec.photo,
      timezone: ZONE,
      address: `${ADDRESS}, Suite ${spec.suite}`,
      email: spec.email,
      phone: spec.phone,
      showPrices: false,
      smsReminders: spec.smsReminders === true,
      accessCode: PREVIEW_CODE,
      apiToken: PREVIEW_TOKEN,
      language: "en",
      replyTo: spec.email,
      ccEmails: [],
      taxRateBps: 0,
      theme: spec.theme,
      schedule: schedule(spec.hours),
      calendar: { google: "stub", outlook: "stub", icsUrl: "" },
      paymentMode: "test",
    },
    services,
    bookings: [],
    reviews: [],
    waitlist: [],
    coupons: [],
    blocks: [],
    onceLinks: [],
    polls: [],
    packs: [],
    packOffers: [],
    webhooks: [],
    busy: [],
    notifications: [],
    contacts: [],
    hosts: [],
  };
}

export function createSeedState(slug, now = Date.now()) {
  if (slug === "demo-stylist") return createDemoState(now);
  const spec = TENANTS.find((item) => item.slug === slug);
  if (!spec) return null;
  return tenantState(spec);
}
