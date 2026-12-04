import { addDays, partsInZone, zonedToUtc } from "./time.js";
import { applyPercent } from "./money.js";
import { cleanSlug, clip, isEmail, isUsCaPhone, uid } from "./text.js";
import {
  clientMayCancel,
  clientMayReschedule,
  eligibleHosts,
  emailAlreadyBooked,
  findService,
  generateSlots,
  slotBlocked,
} from "./engine.js";
import { bookAgainPath, changeEmail, confirmationEmail, hostEmail, reminderEffect } from "./messages.js";

function fail(code, message) {
  const error = new Error(message || code);
  error.code = code;
  throw error;
}

function addWeeks(ms, weeks, timeZone) {
  const part = partsInZone(ms, timeZone);
  const next = addDays(part.year, part.month, part.day, weeks * 7);
  return zonedToUtc(next.year, next.month, next.day, part.hour, part.minute, timeZone);
}

function ensure(state) {
  state.services ||= [];
  state.bookings ||= [];
  state.reviews ||= [];
  state.waitlist ||= [];
  state.coupons ||= [];
  state.blocks ||= [];
  state.onceLinks ||= [];
  state.polls ||= [];
  state.packs ||= [];
  state.packOffers ||= [];
  state.webhooks ||= [];
  state.busy ||= [];
  state.notifications ||= [];
  state.contacts ||= [];
  state.hosts ||= [];
  state.tenant ||= {};
  return state;
}

function pushNote(state, now, type, detail) {
  state.notifications.unshift({ id: uid("ntf"), at: now, type, detail: clip(detail, 240) });
  state.notifications = state.notifications.slice(0, 80);
}

function touchContact(state, booking, now) {
  const email = String(booking.email || "").toLowerCase();
  if (!email) return;
  let contact = state.contacts.find((item) => item.email === email);
  if (!contact) {
    contact = { id: uid("ct"), email, name: booking.name, phone: booking.phone || "", createdAt: now, visits: 0 };
    state.contacts.push(contact);
  }
  contact.name = booking.name || contact.name;
  if (booking.phone) contact.phone = booking.phone;
  contact.visits = (state.bookings || []).filter((item) => String(item.email).toLowerCase() === email && item.status !== "cancelled").length;
  contact.lastVisit = booking.start;
}

function reminderPlan(service) {
  const plan = (service.reminders && service.reminders.length)
    ? service.reminders
    : [
      { channel: "email", minutesBefore: 1440 },
      { channel: "email", minutesBefore: 60 },
    ];
  return plan.slice(0, 4).map((item) => ({
    channel: item.channel === "sms" ? "sms" : "email",
    minutesBefore: Math.max(5, Number(item.minutesBefore) || 60),
    subject: item.subject || "",
    template: item.template || "",
    sent: false,
  }));
}

function followPlan(service) {
  return (service.followups || []).filter((item) => item.enabled !== false).slice(0, 3).map((item) => ({
    kind: item.kind || "note",
    minutesAfter: Number(item.minutesAfter) || 0,
    sent: false,
  }));
}

function findCoupon(state, code, service) {
  const want = String(code || "").trim().toLowerCase();
  if (!want) return null;
  const coupon = state.coupons.find((item) => item.active !== false && String(item.code).toLowerCase() === want);
  if (!coupon) fail("bad_coupon", "That code is not active.");
  if (coupon.serviceIds && coupon.serviceIds.length && !coupon.serviceIds.includes(service.id)) {
    fail("bad_coupon", "That code does not apply to this service.");
  }
  return coupon;
}

function couponAllowed(coupon, email, now) {
  if (coupon.starts && now < coupon.starts) fail("bad_coupon", "That code is not active yet.");
  if (coupon.ends && now > coupon.ends) fail("bad_coupon", "That code has expired.");
  if (coupon.maxUses && (coupon.used || 0) >= coupon.maxUses) fail("bad_coupon", "That code has been used up.");
  const key = String(email || "").toLowerCase();
  const per = coupon.perEmail || 0;
  if (per && key && (coupon.usesByEmail?.[key] || 0) >= per) fail("bad_coupon", "That code was already used for this email.");
}

function quote(state, service, payload, now) {
  const addons = (service.addons || []).filter((item) => (payload.addonIds || []).includes(item.id));
  let catalog = Number(service.amountCents) || 0;
  for (const addon of addons) catalog += Number(addon.amountCents) || 0;
  const deposit = Number(service.depositCents) || 0;
  let charge = catalog;
  let balance = 0;
  if (deposit > 0 && deposit < catalog) {
    charge = deposit;
    balance = catalog - deposit;
  }
  let discount = 0;
  let coupon = null;
  if (payload.couponCode) {
    coupon = findCoupon(state, payload.couponCode, service);
    couponAllowed(coupon, payload.email, now);
    if (coupon.kind === "percent") discount = applyPercent(charge, coupon.percent);
    else if (coupon.kind === "amount") discount = Math.min(charge, Number(coupon.amountCents) || 0);
    else if (coupon.kind === "free") discount = charge;
    else if (coupon.kind === "balance") discount = Math.min(charge, Number(coupon.remainingCents) || 0);
    charge -= discount;
  }
  const pack = payload.packCode
    ? state.packs.find((item) => item.code === payload.packCode && item.remaining > 0 && item.email.toLowerCase() === String(payload.email || "").toLowerCase())
    : null;
  if (payload.packCode && !pack) fail("bad_pack", "That visit pack is not available for this email.");
  if (pack) {
    if (pack.serviceId && pack.serviceId !== service.id) fail("bad_pack", "That pack is for a different service.");
    if (pack.expires && now > pack.expires) fail("bad_pack", "That pack has expired.");
    charge = 0;
    balance = 0;
    discount = catalog;
  }
  const tax = Math.round(charge * (Number(state.tenant.taxRateBps) || 0) / 10000);
  charge += tax;
  return { catalog, charge, balance, tax, discount, coupon, addons, pack };
}

function defaultRemindersSent(booking) {
  return booking;
}

function assertOpen(state, service, start, now, payload) {
  const duration = Math.max(10, Number(service.durationMin) || 30) * 60000;
  const end = start + duration;
  if (!payload.hostBypass) {
    const slots = generateSlots(state, service, now, { ignoreBookingId: payload.ignoreBookingId });
    if (!slots.some((slot) => slot.start === start)) {
      const blocked = slotBlocked(state, service, start, end, payload.ignoreBookingId);
      if (blocked === "calendar") fail("conflict", "That time overlaps a personal hold on the calendar.");
      if (blocked === "booked") fail("conflict", "That time was just taken. Pick another.");
      fail("closed", "That time is not open. Pick another.");
    }
  } else if (slotBlocked(state, service, start, end, payload.ignoreBookingId)) {
    fail("conflict", "That time overlaps another visit.");
  }
  return end;
}

function placeOne(state, service, payload, now, effects, start) {
  const end = assertOpen(state, service, start, now, payload);
  const priced = quote(state, service, payload, now);
  let hostId = payload.hostId || "owner";
  if (!payload.hostId && (service.assignment === "round_robin" || service.assignment === "collective")) {
    const open = eligibleHosts(state, service, start, end);
    if (!open.length) fail("conflict", "No stylist is free at that time.");
    hostId = service.assignment === "collective" ? open.map((host) => host.id).join(",") : open[0].id;
  }
  const booking = {
    id: uid("bk"),
    manageToken: uid("tk"),
    serviceId: service.id,
    serviceName: service.name,
    hostId,
    name: clip(payload.name, 80),
    email: String(payload.email || "").trim().toLowerCase(),
    phone: clip(payload.phone, 30),
    guests: (payload.guests || []).filter(isEmail).slice(0, 8),
    answers: payload.answers || [],
    photo: payload.photo || "",
    start,
    end,
    timezone: payload.timezone || state.tenant.timezone,
    location: (service.location && service.location.address) || state.tenant.address || "",
    videoUrl: (service.location && service.location.videoUrl) || "",
    status: service.requiresApproval && !payload.hostBypass ? "awaiting_approval" : (priced.balance > 0 ? "deposit_due" : "confirmed"),
    seats: 1,
    bufferBeforeMin: Number(service.bufferBeforeMin) || 0,
    bufferAfterMin: Number(service.bufferAfterMin) || 0,
    currency: service.currency || "USD",
    catalogCents: priced.catalog,
    chargeCents: priced.charge,
    balanceCents: priced.balance,
    taxCents: priced.tax,
    discountCents: priced.discount,
    couponCode: priced.coupon ? priced.coupon.code : "",
    packCode: priced.pack ? priced.pack.code : "",
    addons: priced.addons.map((item) => ({ id: item.id, name: item.name, amountCents: item.amountCents })),
    paymentStatus: priced.charge > 0 ? "test_paid" : "not_required",
    paymentMode: "test",
    reminders: reminderPlan(service),
    followups: followPlan(service),
    seriesId: payload.seriesId || "",
    createdAt: now,
    note: clip(payload.note, 500),
  };
  if (priced.charge > 0) {
    effects.push({
      type: "payment",
      provider: "stripe",
      mode: "test",
      amountCents: priced.charge,
      currency: booking.currency,
      bookingId: booking.id,
    });
  }
  if (priced.coupon) {
    priced.coupon.used = (priced.coupon.used || 0) + 1;
    if (priced.coupon.kind === "balance") {
      priced.coupon.remainingCents = Math.max(0, (priced.coupon.remainingCents || 0) - priced.discount);
    }
    const key = booking.email;
    priced.coupon.usesByEmail ||= {};
    priced.coupon.usesByEmail[key] = (priced.coupon.usesByEmail[key] || 0) + 1;
  }
  if (priced.pack) priced.pack.remaining -= 1;
  state.bookings.push(booking);
  touchContact(state, booking, now);
  if (booking.status === "confirmed" || booking.status === "deposit_due") {
    effects.push({ type: "calendar", action: "upsert", bookingId: booking.id });
  }
  effects.push(confirmationEmail(state, booking));
  for (const guest of booking.guests) {
    effects.push({ ...confirmationEmail(state, booking), to: guest, kind: "guest" });
  }
  if (state.tenant.email) effects.push(hostEmail(state, booking));
  effects.push({
    type: "webhook",
    event: "booking.created",
    data: { id: booking.id, service: booking.serviceName, start: booking.start, status: booking.status },
  });
  return booking;
}

function book(state, payload, now, effects) {
  if (payload.company) fail("spam", "That booking could not be saved.");
  const service = findService(state, payload.serviceId);
  if (!service || service.active === false) fail("missing", "That service is not bookable.");
  let onceLink = null;
  if (payload.once) {
    onceLink = state.onceLinks.find((item) => item.token === payload.once && item.serviceId === service.id);
    if (!onceLink || onceLink.used) fail("once", "This private link has already been used.");
  }
  const name = clip(payload.name, 80);
  const email = String(payload.email || "").trim().toLowerCase();
  if (name.length < 2) fail("name", "Add the name for this visit.");
  if (!isEmail(email)) fail("email", "Add a valid email so we can send the confirmation.");
  if (state.blocks.map((item) => item.toLowerCase()).includes(email)) {
    fail("blocked", "This stylist is not taking online bookings for that email.");
  }
  if (!payload.hostBypass && emailAlreadyBooked(state, service, email)) {
    fail("once_email", "This email already has a booking for that service.");
  }
  if (service.questions) {
    payload.answers = (payload.answers || []).map((answer) => ({
      id: answer.id,
      label: clip(answer.label, 160),
      value: clip(Array.isArray(answer.value) ? answer.value.join(", ") : answer.value, 2000),
    }));
    for (const question of service.questions) {
      if (!question.required) continue;
      const found = payload.answers.find((answer) => answer.id === question.id && String(answer.value).trim());
      if (!found) fail("question", `Please answer: ${question.label}`);
    }
  }
  if (payload.photo && String(payload.photo).length > 120000) fail("photo", "That photo is too large. Use one under about 80 KB.");
  const count = Math.max(1, Math.min(12, Number(payload.repeatCount) || 1));
  const seriesId = count > 1 ? uid("series") : "";
  const starts = [Number(payload.start)];
  const zone = state.tenant.timezone || "America/New_York";
  for (let i = 1; i < count; i++) starts.push(addWeeks(starts[0], i, zone));
  const made = [];
  for (const start of starts) {
    if (!Number.isFinite(start)) fail("time", "Pick a time.");
    try {
      made.push(placeOne(state, service, { ...payload, name, email, seriesId, hostBypass: payload.hostBypass }, now, effects, start));
    } catch (error) {
      if (count === 1) throw error;
    }
  }
  if (!made.length) fail("closed", "None of those repeat times are open.");
  if (onceLink) onceLink.used = true;
  pushNote(state, now, "booking", `${name} booked ${service.name}`);
  return { booking: made[0], bookings: made };
}

function requireBooking(state, payload, owner) {
  const booking = state.bookings.find((item) => item.id === payload.id);
  if (!booking) fail("not_found", "That visit was not found.");
  if (!owner && (!payload.token || payload.token !== booking.manageToken)) fail("bad_token", "This link does not match the visit.");
  return booking;
}

function cancel(state, payload, now, effects, owner) {
  const booking = requireBooking(state, payload, owner);
  const service = findService(state, booking.serviceId) || {};
  const targets = payload.series && booking.seriesId
    ? state.bookings.filter((item) => item.seriesId === booking.seriesId && item.status !== "cancelled")
    : [booking];
  for (const item of targets) {
    if (!owner) {
      const allowed = clientMayCancel(item, service, now);
      if (!allowed.ok) fail("cutoff", allowed.message);
    }
    item.status = "cancelled";
    item.cancelledAt = now;
    item.cancelReason = clip(payload.reason, 300);
    if (!owner && Number(service.cancelFeeCents) > 0) {
      item.feeCents = Number(service.cancelFeeCents);
      effects.push({ type: "payment", provider: "stripe", mode: "test", amountCents: item.feeCents, currency: item.currency, bookingId: item.id, kind: "cancel_fee" });
    }
    effects.push({ type: "calendar", action: "delete", bookingId: item.id });
    effects.push(changeEmail(state, item, "cancel"));
    effects.push({ type: "webhook", event: "booking.cancelled", data: { id: item.id, start: item.start } });
  }
  pushNote(state, now, "cancel", `${booking.serviceName} cancelled`);
  return { booking };
}

function reschedule(state, payload, now, effects, owner) {
  const booking = requireBooking(state, payload, owner);
  const service = findService(state, booking.serviceId);
  if (!service) fail("missing", "That service no longer exists.");
  if (!owner) {
    const allowed = clientMayReschedule(booking, service, now);
    if (!allowed.ok) fail("cutoff", allowed.message);
  }
  const start = Number(payload.start);
  const end = assertOpen(state, service, start, now, { hostBypass: owner, ignoreBookingId: booking.id });
  booking.start = start;
  booking.end = end;
  booking.rescheduledAt = now;
  if (service.requiresApproval && !owner) booking.status = "awaiting_approval";
  booking.reminders.forEach((item) => { item.sent = false; });
  effects.push({ type: "calendar", action: "upsert", bookingId: booking.id });
  effects.push(changeEmail(state, booking, "reschedule"));
  effects.push({ type: "webhook", event: "booking.rescheduled", data: { id: booking.id, start } });
  pushNote(state, now, "reschedule", `${booking.serviceName} moved`);
  return { booking };
}

function setStatus(state, payload, now, effects) {
  const booking = requireBooking(state, payload, true);
  const service = findService(state, booking.serviceId) || {};
  const next = payload.status;
  const allowed = new Set(["confirmed", "declined", "no_show", "completed", "cancelled"]);
  if (!allowed.has(next)) fail("status", "That status is not available.");
  booking.status = next;
  booking.statusAt = now;
  if (next === "confirmed") effects.push({ type: "calendar", action: "upsert", bookingId: booking.id });
  if (next === "declined" || next === "cancelled") effects.push({ type: "calendar", action: "delete", bookingId: booking.id });
  if (next === "no_show" && Number(service.noShowFeeCents) > 0 && !booking.noShowCharged) {
    booking.noShowCharged = true;
    booking.feeCents = Number(service.noShowFeeCents);
    effects.push({ type: "payment", provider: "stripe", mode: "test", amountCents: booking.feeCents, currency: booking.currency, bookingId: booking.id, kind: "no_show_fee" });
  }
  if (next === "declined" || next === "cancelled") effects.push(changeEmail(state, booking, "cancel"));
  if (next === "confirmed") effects.push(changeEmail(state, booking, "reschedule"));
  effects.push({ type: "webhook", event: "booking." + (next === "confirmed" ? "approved" : next), data: { id: booking.id, status: next } });
  pushNote(state, now, "status", `${booking.serviceName} marked ${next}`);
  return { booking };
}

function upsertService(state, payload) {
  const incoming = payload.service || payload;
  if (!incoming.name) fail("name", "Name the service.");
  const slug = cleanSlug(incoming.slug || incoming.name);
  const clash = state.services.find((item) => item.slug === slug && item.id !== incoming.id);
  if (clash) fail("slug", "Another service already uses that link.");
  let service = state.services.find((item) => item.id === incoming.id);
  if (!service) {
    service = { id: uid("svc"), sort: state.services.length + 1 };
    state.services.push(service);
  }
  const fields = [
    "name", "description", "durationMin", "amountCents", "currency", "active", "unlisted",
    "bufferBeforeMin", "bufferAfterMin", "minNoticeMin", "maxDaysAhead", "slotIntervalMin",
    "capacity", "allowGuests", "requiresApproval", "cancelCutoffHours", "rescheduleCutoffHours",
    "allowClientCancel", "allowClientReschedule", "cancelFeeCents", "noShowFeeCents", "depositCents",
    "onePerEmail", "ignoreExternal", "lookBusy", "assignment", "redirectUrl", "confirmationNote",
  ];
  for (const field of fields) {
    if (incoming[field] !== undefined) service[field] = incoming[field];
  }
  service.slug = slug;
  service.name = clip(service.name, 80);
  service.description = clip(incoming.description ?? service.description ?? "", 600);
  service.durationMin = Math.max(10, Math.min(480, Number(service.durationMin) || 30));
  service.slotIntervalMin = Math.max(15, Number(service.slotIntervalMin) || 15);
  service.amountCents = Math.max(0, Math.round(Number(service.amountCents) || 0));
  service.questions = incoming.questions || service.questions || [];
  service.addons = incoming.addons || service.addons || [];
  service.reminders = incoming.reminders || service.reminders || [];
  service.followups = incoming.followups || service.followups || [];
  service.location = incoming.location || service.location || { kind: "in_person", address: state.tenant.address || "" };
  service.limits = incoming.limits || service.limits || { day: 0, week: 0, month: 0, total: 0 };
  if (incoming.schedule !== undefined) service.schedule = incoming.schedule;
  service.templates = incoming.templates || service.templates || {};
  return { service };
}

function cloneService(state, payload) {
  const service = findService(state, payload.id);
  if (!service) fail("missing", "Service not found.");
  const copy = structuredClone(service);
  copy.id = uid("svc");
  copy.name = `${service.name} copy`;
  copy.slug = cleanSlug(`${service.slug}-copy`);
  copy.sort = state.services.length + 1;
  state.services.push(copy);
  return { service: copy };
}

function runReminders(state, now, effects) {
  const sent = [];
  for (const booking of state.bookings) {
    if (booking.status !== "confirmed" && booking.status !== "deposit_due") continue;
    for (const reminder of booking.reminders || []) {
      if (reminder.sent) continue;
      const due = booking.start - reminder.minutesBefore * 60000;
      if (now < due || now >= booking.start) continue;
      if (reminder.channel === "sms" && !isUsCaPhone(booking.phone)) {
        reminder.sent = true;
        reminder.skipped = "sms_region";
        continue;
      }
      reminder.sent = true;
      effects.push(reminderEffect(state, booking, reminder));
      sent.push(booking.id);
    }
    for (const follow of booking.followups || []) {
      if (follow.sent) continue;
      const due = booking.end + (Number(follow.minutesAfter) || 0) * 60000;
      if (now < due) continue;
      if (follow.kind === "rebook") {
        const again = state.bookings.some((item) => item.email === booking.email && item.start > booking.start && item.status !== "cancelled");
        if (again) {
          follow.sent = true;
          follow.skipped = "already_rebooked";
          continue;
        }
      }
      follow.sent = true;
      const again = bookAgainPath(state, booking);
      effects.push({
        type: "email",
        to: booking.email,
        subject: follow.kind === "review" ? "How was your visit?" : "Ready to book the next visit?",
        text: follow.kind === "review"
          ? `Hi ${booking.name}, if you have a minute, leave a note for ${state.tenant.name}.`
          : `Hi ${booking.name}, book ${booking.serviceName} again: ${again}`,
        kind: follow.kind,
      });
    }
  }
  return { sent };
}

export function reduce(state, op, payload = {}, now = Date.now(), ctx = {}) {
  const next = ensure(structuredClone(state));
  const effects = [];
  const owner = ctx.role === "owner";
  try {
    let extra = {};
    switch (op) {
      case "book":
      case "hostBook":
        extra = book(next, { ...payload, hostBypass: op === "hostBook" || payload.hostBypass }, now, effects);
        break;
      case "cancel":
        extra = cancel(next, payload, now, effects, owner);
        break;
      case "reschedule":
        extra = reschedule(next, payload, now, effects, owner);
        break;
      case "setStatus":
        if (!owner) fail("auth", "Only the stylist can change that.");
        extra = setStatus(next, payload, now, effects);
        break;
      case "upsertService":
      case "deleteService":
      case "cloneService":
      case "reorderServices":
      case "setSchedule":
      case "setTenant":
      case "blockEmail":
      case "unblockEmail":
      case "upsertCoupon":
      case "deleteCoupon":
      case "createOnceLink":
      case "createPoll":
      case "confirmPoll":
      case "upsertWebhook":
      case "deleteWebhook":
      case "addBusy":
      case "removeBusy":
      case "purchasePack":
      case "addHost":
        if (!owner) fail("auth", "Sign in to change the studio page.");
        extra = ownerOp(next, op, payload, now, effects);
        break;
      case "addReview":
        extra = addReview(next, payload, now, effects);
        break;
      case "deleteReview":
        if (!owner) fail("auth", "Sign in to change reviews.");
        next.reviews = next.reviews.filter((item) => item.id !== payload.id);
        extra = {};
        break;
      case "replyReview":
        if (!owner) fail("auth", "Sign in to reply.");
        {
          const review = next.reviews.find((item) => item.id === payload.id);
          if (!review) fail("not_found", "Review not found.");
          review.reply = clip(payload.reply, 600);
        }
        break;
      case "joinWaitlist":
        extra = joinWaitlist(next, payload, now, effects);
        break;
      case "votePoll":
        extra = votePoll(next, payload, now);
        break;
      case "runReminders":
        if (!owner && ctx.role !== "job") fail("auth", "Not allowed.");
        extra = runReminders(next, now, effects);
        break;
      case "erase":
        extra = erase(next, payload, now);
        break;
      case "getBooking":
        extra = { booking: publicBooking(requireBooking(next, payload, owner), owner) };
        break;
      default:
        fail("unknown", "Unknown action.");
    }
    return { ok: true, state: next, effects, ...extra };
  } catch (error) {
    return {
      ok: false,
      error: error.code || "error",
      message: error.message || "Something went wrong.",
      state,
    };
  }
}

function publicBooking(booking, owner) {
  if (owner) return booking;
  const copy = { ...booking };
  delete copy.manageToken;
  return copy;
}

function addReview(state, payload, now, effects) {
  const booking = payload.id ? requireBooking(state, payload, false) : null;
  if (booking && booking.end > now) fail("early", "You can leave a note after the visit.");
  if (booking && state.reviews.some((item) => item.bookingId === booking.id)) fail("once", "A note is already saved for this visit.");
  const stars = Math.max(1, Math.min(5, Number(payload.stars) || 0));
  if (!stars) fail("stars", "Choose a star rating.");
  const review = {
    id: uid("rv"),
    bookingId: booking ? booking.id : "",
    serviceId: booking ? booking.serviceId : payload.serviceId || "",
    name: clip(payload.name || (booking && booking.name) || "Guest", 60),
    stars,
    text: clip(payload.text, 800),
    at: now,
    reply: "",
  };
  state.reviews.push(review);
  effects.push({ type: "webhook", event: "review.created", data: { id: review.id, stars } });
  pushNote(state, now, "review", `${review.name} left ${stars} stars`);
  return { review };
}

function joinWaitlist(state, payload, now, effects) {
  const service = findService(state, payload.serviceId);
  if (!service) fail("missing", "Service not found.");
  const slots = generateSlots(state, service, now);
  if (slots.length) fail("open", "There are still open times. Pick one of those.");
  if (!isEmail(payload.email)) fail("email", "Add an email for the waitlist.");
  const row = {
    id: uid("wl"),
    serviceId: service.id,
    name: clip(payload.name, 80),
    email: String(payload.email).trim().toLowerCase(),
    at: now,
  };
  state.waitlist.push(row);
  touchContact(state, row, now);
  effects.push({ type: "email", to: state.tenant.email, subject: "Waitlist signup", text: `${row.name} wants ${service.name}.`, kind: "waitlist" });
  pushNote(state, now, "waitlist", `${row.name} joined the waitlist for ${service.name}`);
  return { waitlist: row };
}

function votePoll(state, payload, now) {
  const poll = state.polls.find((item) => item.id === payload.id);
  if (!poll || poll.status === "closed") fail("missing", "That poll is closed.");
  if (!isEmail(payload.email)) fail("email", "Add your email to vote.");
  poll.votes = (poll.votes || []).filter((item) => item.email !== String(payload.email).toLowerCase());
  poll.votes.push({
    name: clip(payload.name, 80),
    email: String(payload.email).toLowerCase(),
    choices: payload.choices || [],
    at: now,
  });
  return { poll };
}

function erase(state, payload, now) {
  const email = String(payload.email || "").toLowerCase();
  if (!isEmail(email)) fail("email", "Add the email to erase.");
  for (const booking of state.bookings) {
    if (booking.email === email) {
      booking.name = "Erased guest";
      booking.email = "erased@example.com";
      booking.phone = "";
      booking.answers = [];
      booking.photo = "";
      booking.guests = [];
      booking.erased = true;
    }
  }
  state.contacts = state.contacts.filter((item) => item.email !== email);
  state.waitlist = state.waitlist.filter((item) => item.email !== email);
  state.reviews = state.reviews.map((item) => (String(item.email || "").toLowerCase() === email ? { ...item, name: "Guest" } : item));
  pushNote(state, now, "erase", "A guest asked to erase their email.");
  return { erased: email };
}

function ownerOp(state, op, payload, now, effects) {
  if (op === "upsertService") return upsertService(state, payload);
  if (op === "cloneService") return cloneService(state, payload);
  if (op === "deleteService") {
    const service = findService(state, payload.id);
    if (!service) fail("missing", "Service not found.");
    service.active = false;
    return { service };
  }
  if (op === "reorderServices") {
    const ids = payload.ids || [];
    state.services.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    state.services.forEach((service, index) => { service.sort = index + 1; });
    return {};
  }
  if (op === "setSchedule") {
    if (payload.serviceId) {
      const service = findService(state, payload.serviceId);
      if (!service) fail("missing", "Service not found.");
      service.schedule = payload.schedule;
    } else {
      state.tenant.schedule = payload.schedule;
    }
    return {};
  }
  if (op === "setTenant") {
    const patch = payload.tenant || payload;
    const blocked = new Set(["apiToken"]);
    for (const [key, value] of Object.entries(patch)) {
      if (blocked.has(key)) continue;
      if (key === "accessCode" && value) state.tenant.accessCode = String(value);
      else if (key === "showPrices") state.tenant.showPrices = !!value;
      else if (typeof value === "string") state.tenant[key] = clip(value, 500);
      else state.tenant[key] = value;
    }
    if (patch.theme) state.tenant.theme = patch.theme;
    if (patch.schedule) state.tenant.schedule = patch.schedule;
    if (patch.ccEmails) state.tenant.ccEmails = patch.ccEmails.map((item) => String(item).trim()).filter(isEmail).slice(0, 5);
    return { tenant: state.tenant };
  }
  if (op === "blockEmail") {
    const email = String(payload.email || "").toLowerCase();
    if (!isEmail(email)) fail("email", "Add an email to block.");
    if (!state.blocks.includes(email)) state.blocks.push(email);
    return {};
  }
  if (op === "unblockEmail") {
    state.blocks = state.blocks.filter((item) => item !== String(payload.email || "").toLowerCase());
    return {};
  }
  if (op === "upsertCoupon") {
    const coupon = payload.coupon || payload;
    if (!coupon.code) fail("name", "Add a code.");
    let row = state.coupons.find((item) => item.id === coupon.id);
    if (!row) {
      row = { id: uid("cp"), used: 0, usesByEmail: {} };
      state.coupons.push(row);
    }
    Object.assign(row, coupon, { id: row.id, used: row.used, usesByEmail: row.usesByEmail });
    return { coupon: row };
  }
  if (op === "deleteCoupon") {
    state.coupons = state.coupons.filter((item) => item.id !== payload.id);
    return {};
  }
  if (op === "createOnceLink") {
    const service = findService(state, payload.serviceId);
    if (!service) fail("missing", "Service not found.");
    const link = { token: uid("once"), serviceId: service.id, used: false, createdAt: now };
    state.onceLinks.push(link);
    return { link, path: `/book/${state.tenant.slug}/${service.slug}?once=${link.token}` };
  }
  if (op === "createPoll") {
    const poll = {
      id: uid("poll"),
      serviceId: payload.serviceId,
      title: clip(payload.title || "Which time works?", 80),
      options: payload.options || [],
      votes: [],
      status: "open",
      createdAt: now,
    };
    state.polls.push(poll);
    return { poll };
  }
  if (op === "confirmPoll") {
    const poll = state.polls.find((item) => item.id === payload.id);
    if (!poll) fail("missing", "Poll not found.");
    poll.status = "closed";
    poll.chosen = Number(payload.start);
    if (payload.book) {
      return book(state, { ...payload.book, start: poll.chosen, serviceId: poll.serviceId, hostBypass: true }, now, effects);
    }
    return { poll };
  }
  if (op === "upsertWebhook") {
    if (state.webhooks.length >= 10 && !payload.id) fail("limit", "Ten webhooks is the maximum.");
    let hook = state.webhooks.find((item) => item.id === payload.id);
    if (!hook) {
      hook = { id: uid("wh"), secret: uid("sec") };
      state.webhooks.push(hook);
    }
    hook.url = clip(payload.url, 300);
    hook.active = payload.active !== false;
    return { webhook: { id: hook.id, url: hook.url, active: hook.active } };
  }
  if (op === "deleteWebhook") {
    state.webhooks = state.webhooks.filter((item) => item.id !== payload.id);
    return {};
  }
  if (op === "addBusy") {
    state.busy.push({
      id: uid("busy"),
      start: Number(payload.start),
      end: Number(payload.end),
      title: clip(payload.title || "Busy", 80),
    });
    return {};
  }
  if (op === "removeBusy") {
    state.busy = state.busy.filter((item) => item.id !== payload.id);
    return {};
  }
  if (op === "addHost") {
    state.hosts.push({
      id: uid("host"),
      name: clip(payload.name || "Stylist", 80),
      priority: Number(payload.priority) || 1,
      schedule: payload.schedule || null,
      busy: [],
    });
    return {};
  }
  if (op === "purchasePack") {
    const offer = state.packOffers.find((item) => item.id === payload.offerId);
    if (!offer) fail("missing", "That pack is not for sale.");
    if (!isEmail(payload.email)) fail("email", "Add an email for the pack.");
    const pack = {
      id: uid("pack"),
      code: uid("packcode").slice(0, 16),
      offerId: offer.id,
      serviceId: offer.serviceId,
      email: String(payload.email).toLowerCase(),
      name: clip(payload.name, 80),
      remaining: offer.credits,
      credits: offer.credits,
      expires: now + (Number(offer.expiryDays) || 90) * 86400000,
      createdAt: now,
    };
    state.packs.push(pack);
    effects.push({
      type: "payment",
      provider: "stripe",
      mode: "test",
      amountCents: Number(offer.amountCents) || 0,
      currency: "USD",
      bookingId: pack.id,
      kind: "pack",
    });
    effects.push({
      type: "email",
      to: pack.email,
      subject: "Your visit pack",
      text: `Your pack code is ${pack.code}. Use it when you book. It expires with unused visits still on it.`,
      kind: "pack",
    });
    pushNote(state, now, "pack", `${pack.name} bought a visit pack`);
    return { pack };
  }
  fail("unknown", "Unknown action.");
}

export function bookingsCsv(state) {
  const header = ["id", "service", "name", "email", "phone", "start", "end", "status", "amount_cents", "payment"];
  const lines = [header.join(",")];
  for (const booking of state.bookings || []) {
    const cells = [
      booking.id,
      booking.serviceName,
      booking.name,
      booking.email,
      booking.phone,
      new Date(booking.start).toISOString(),
      new Date(booking.end).toISOString(),
      booking.status,
      booking.chargeCents,
      booking.paymentStatus,
    ].map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`);
    lines.push(cells.join(","));
  }
  return lines.join("\n");
}

export function stats(state, now) {
  const upcoming = (state.bookings || []).filter((item) => item.start >= now && item.status !== "cancelled" && item.status !== "declined");
  const byService = {};
  for (const booking of state.bookings || []) {
    if (booking.status === "cancelled" || booking.status === "declined") continue;
    byService[booking.serviceName] = (byService[booking.serviceName] || 0) + 1;
  }
  return {
    upcoming: upcoming.length,
    cancelled: (state.bookings || []).filter((item) => item.status === "cancelled").length,
    reviews: (state.reviews || []).length,
    waitlist: (state.waitlist || []).length,
    byService,
  };
}

void defaultRemindersSent;
