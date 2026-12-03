// Availability: repeating hours and date overrides, minus bookings and busy time,
// minus notice, window, and caps, then split into slots of the service length.
// A buffer on any service pads that booking on both sides, so the next service
// cannot start inside the gap. Group seats that share a start do not pad each other.

import {
  WEEK_KEYS,
  addDays,
  dateKey,
  dateKeyInZone,
  eachDateKey,
  hhmmToMinutes,
  minutesToHHMM,
  partsInZone,
  weekdayKeyAtNoon,
  zonedToUtc,
} from "./time.js";
import { stableBucket } from "./text.js";

export const BLOCKING = new Set(["confirmed", "awaiting_approval", "deposit_due"]);

const MIN_INTERVAL = 15;

export function serviceSchedule(state, service) {
  if (service && service.schedule && (service.schedule.days || service.schedule.mode === "dates")) {
    return service.schedule;
  }
  return (state.tenant && state.tenant.schedule) || { mode: "days", days: {}, overrides: [] };
}

export function mergeWindows(windows) {
  const items = (windows || [])
    .map((window) => ({ start: hhmmToMinutes(window.start), end: hhmmToMinutes(window.end) }))
    .filter((window) => window.end > window.start)
    .sort((a, b) => a.start - b.start);
  const merged = [];
  for (const window of items) {
    const last = merged[merged.length - 1];
    if (last && window.start <= last.end) last.end = Math.max(last.end, window.end);
    else merged.push({ start: window.start, end: window.end });
  }
  return merged.map((window) => ({ start: minutesToHHMM(window.start), end: minutesToHHMM(window.end) }));
}

export function subtractWindows(base, cuts) {
  let parts = mergeWindows(base).map((window) => ({
    start: hhmmToMinutes(window.start),
    end: hhmmToMinutes(window.end),
  }));
  for (const cut of cuts || []) {
    const start = hhmmToMinutes(cut.start);
    const end = hhmmToMinutes(cut.end);
    const next = [];
    for (const part of parts) {
      if (end <= part.start || start >= part.end) {
        next.push(part);
        continue;
      }
      if (start > part.start) next.push({ start: part.start, end: start });
      if (end < part.end) next.push({ start: end, end: part.end });
    }
    parts = next;
  }
  return parts
    .filter((part) => part.end > part.start)
    .map((part) => ({ start: minutesToHHMM(part.start), end: minutesToHHMM(part.end) }));
}

export function windowsForDate(schedule, key, timeZone) {
  const source = schedule || { mode: "days", days: {}, overrides: [] };
  const weekday = weekdayKeyAtNoon(key, timeZone);
  const overrides = (source.overrides || []).filter((item) => item.date === key);
  if (overrides.some((item) => item.kind === "off" && (!item.windows || !item.windows.length))) return [];
  let base = [];
  if (source.mode === "dates") {
    const found = (source.dates || []).find((item) => item.date === key);
    base = found ? found.windows || [] : [];
  } else {
    base = (source.days && source.days[weekday]) || [];
  }
  const extra = overrides.filter((item) => item.kind === "extra").flatMap((item) => item.windows || []);
  const off = overrides.filter((item) => item.kind === "off").flatMap((item) => item.windows || []);
  return subtractWindows(mergeWindows(base.concat(extra)), off);
}

function intervalMin(service) {
  return Math.max(MIN_INTERVAL, Number(service.slotIntervalMin) || MIN_INTERVAL);
}

function buffers(service) {
  return {
    before: Math.max(0, Number(service.bufferBeforeMin) || 0),
    after: Math.max(0, Number(service.bufferAfterMin) || 0),
  };
}

export function bookingSpan(booking) {
  const before = Math.max(0, Number(booking.bufferBeforeMin) || 0) * 60000;
  const after = Math.max(0, Number(booking.bufferAfterMin) || 0) * 60000;
  return { start: booking.start - before, end: booking.end + after };
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

export function activeBookings(state) {
  return (state.bookings || []).filter((booking) => BLOCKING.has(booking.status));
}

function sameGroup(booking, service, start) {
  return booking.serviceId === service.id && booking.start === start && (service.capacity || 1) > 1;
}

export function slotBlocked(state, service, start, end, ignoreBookingId) {
  const pad = buffers(service);
  const spanStart = start - pad.before * 60000;
  const spanEnd = end + pad.after * 60000;
  for (const booking of activeBookings(state)) {
    if (booking.id === ignoreBookingId) continue;
    if (sameGroup(booking, service, start)) continue;
    const span = bookingSpan(booking);
    if (overlaps(spanStart, spanEnd, span.start, span.end)) return "booked";
  }
  if (!service.ignoreExternal) {
    const busy = []
      .concat(state.busy || [])
      .concat((state.tenant && state.tenant.busy) || []);
    for (const block of busy) {
      if (overlaps(start, end, block.start, block.end)) return "calendar";
    }
  }
  return "";
}

function seatsTaken(state, service, start, ignoreBookingId) {
  return activeBookings(state)
    .filter((booking) => booking.id !== ignoreBookingId && booking.serviceId === service.id && booking.start === start)
    .reduce((sum, booking) => sum + (Number(booking.seats) || 1), 0);
}

export function periodKey(ms, period, timeZone) {
  const p = partsInZone(ms, timeZone);
  if (period === "day") return dateKey(p.year, p.month, p.day);
  if (period === "week") {
    const noon = zonedToUtc(p.year, p.month, p.day, 12, 0, timeZone);
    const index = WEEK_KEYS.indexOf(weekdayKeyAtNoon(dateKey(p.year, p.month, p.day), timeZone));
    const mondayShift = (index + 6) % 7;
    const start = noon - mondayShift * 86400000;
    return dateKeyInZone(start, timeZone);
  }
  if (period === "month") return `${p.year}-${String(p.month).padStart(2, "0")}`;
  if (period === "total") return "total";
  return "";
}

const capCache = new WeakMap();
const periodMemo = new Map();

function memoPeriod(booking, period, timeZone) {
  const key = `${booking.id || booking.start}:${period}:${timeZone}`;
  if (!periodMemo.has(key)) periodMemo.set(key, periodKey(booking.start, period, timeZone));
  return periodMemo.get(key);
}

export function capReached(state, service, start, timeZone) {
  const limits = service.limits || {};
  const active = ["day", "week", "month", "total"].filter((period) => Number(limits[period]) > 0);
  if (!active.length) return "";
  let cache = capCache.get(state);
  if (!cache) {
    cache = new Map();
    capCache.set(state, cache);
  }
  const cacheKey = service.id + ":" + start + ":" + active.join(",");
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const counts = { day: 0, week: 0, month: 0, total: 0 };
  const want = {
    day: periodKey(start, "day", timeZone),
    week: periodKey(start, "week", timeZone),
    month: periodKey(start, "month", timeZone),
  };
  for (const booking of state.bookings || []) {
    if (booking.serviceId !== service.id) continue;
    if (booking.status === "cancelled" || booking.status === "declined") continue;
    counts.total += 1;
    if (active.includes("day") && memoPeriod(booking, "day", timeZone) === want.day) counts.day += 1;
    if (active.includes("week") && memoPeriod(booking, "week", timeZone) === want.week) counts.week += 1;
    if (active.includes("month") && memoPeriod(booking, "month", timeZone) === want.month) counts.month += 1;
  }
  let hit = "";
  for (const period of active) {
    if (counts[period] >= Number(limits[period])) {
      hit = period;
      break;
    }
  }
  cache.set(cacheKey, hit);
  return hit;
}

function hostsOf(state) {
  const hosts = (state.hosts && state.hosts.length ? state.hosts : null) || [{
    id: "owner",
    name: state.tenant.name,
    priority: 1,
    schedule: null,
  }];
  return hosts;
}

function hostBookings(state, host) {
  return {
    bookings: (state.bookings || []).filter((booking) => !booking.hostId || booking.hostId === host.id),
    busy: []
      .concat(state.busy || [])
      .concat(host.busy || [])
      .concat((state.tenant && state.tenant.busy) || []),
    tenant: state.tenant,
  };
}

export function eligibleHosts(state, service, start, end, ignoreBookingId) {
  const hosts = hostsOf(state);
  if (service.assignment !== "round_robin" && service.assignment !== "collective") {
    return hosts.slice(0, 1);
  }
  const open = [];
  for (const host of hosts) {
    const view = hostBookings(state, host);
    const schedule = host.schedule || serviceSchedule(state, service);
    const zone = state.tenant.timezone || "America/New_York";
    const key = dateKeyInZone(start, zone);
    const windows = windowsForDate(schedule, key, zone);
    const parts = partsInZone(start, zone);
    const endParts = partsInZone(end, zone);
    const startMin = parts.hour * 60 + parts.minute;
    const endMin = endParts.hour * 60 + endParts.minute + (dateKeyInZone(end, zone) === key ? 0 : 24 * 60);
    const inside = windows.some((window) => startMin >= hhmmToMinutes(window.start) && endMin <= hhmmToMinutes(window.end));
    if (!inside) continue;
    const blocked = slotBlocked(view, service, start, end, ignoreBookingId);
    if (blocked) continue;
    const count = (state.bookings || []).filter((booking) => booking.hostId === host.id && BLOCKING.has(booking.status)).length;
    open.push({ ...host, bookingCount: count });
  }
  if (service.assignment === "collective") return open.length === hosts.length ? hosts : [];
  open.sort((a, b) => {
    if (b.priority !== a.priority) return (b.priority || 0) - (a.priority || 0);
    if (a.bookingCount !== b.bookingCount) return a.bookingCount - b.bookingCount;
    return stableBucket(a.id + ":" + start, 997) - stableBucket(b.id + ":" + start, 997);
  });
  return open;
}

export function rangeKeys(service, now, timeZone, hostBypass) {
  const parts = partsInZone(now, timeZone);
  const today = dateKey(parts.year, parts.month, parts.day);
  const ahead = hostBypass ? Math.max(Number(service.maxDaysAhead) || 60, 180) : Math.max(0, Number(service.maxDaysAhead) || 0);
  const endParts = addDays(parts.year, parts.month, parts.day, ahead);
  const end = dateKey(endParts.year, endParts.month, endParts.day);
  return { today, end, keys: eachDateKey(today, end) };
}

export function generateSlots(state, service, now, options = {}) {
  if (!service || service.active === false) return [];
  const zone = state.tenant.timezone || "America/New_York";
  const schedule = serviceSchedule(state, service);
  const { keys } = rangeKeys(service, now, zone, options.hostBypass);
  const duration = Math.max(10, Number(service.durationMin) || 30) * 60000;
  const step = intervalMin(service) * 60000;
  const notice = options.hostBypass ? 0 : Math.max(0, Number(service.minNoticeMin) || 0) * 60000;
  const earliest = now + notice;
  const slots = [];
  for (const key of keys) {
    const windows = windowsForDate(schedule, key, zone);
    if (!windows.length) continue;
    const [year, month, day] = key.split("-").map(Number);
    const noonUtc = Date.UTC(year, month - 1, day, 12, 0, 0);
    const offset = zonedToUtc(year, month, day, 12, 0, zone) - noonUtc;
    const atMinute = (minutes) => noonUtc - 12 * 3600000 + offset + minutes * 60000;
    const daySlots = [];
    for (const window of windows) {
      let minute = hhmmToMinutes(window.start);
      const stop = hhmmToMinutes(window.end);
      for (let guard = 0; minute + duration / 60000 <= stop && guard < 200; guard++) {
        const cursor = atMinute(minute);
        const end = cursor + duration;
        if (cursor >= earliest) {
          const team = service.assignment === "round_robin" || service.assignment === "collective";
          const hosts = team ? eligibleHosts(state, service, cursor, end, options.ignoreBookingId) : null;
          const blocked = team ? !hosts.length : slotBlocked(state, service, cursor, end, options.ignoreBookingId);
          const cap = capReached(state, service, cursor, zone);
          const taken = seatsTaken(state, service, cursor, options.ignoreBookingId);
          const capacity = Math.max(1, Number(service.capacity) || 1);
          if (!blocked && !cap && taken < capacity) {
            daySlots.push({
              start: cursor,
              end,
              seatsLeft: capacity - taken,
              dateKey: key,
              hostId: hosts && hosts[0] ? hosts[0].id : "owner",
            });
          }
        }
        minute += step / 60000;
      }
    }
    const hideEvery = Number(service.lookBusy) || 0;
    if (hideEvery >= 2 && !options.hostBypass && !options.includeHidden && daySlots.length > 1) {
      const hidden = daySlots.filter((slot) => stableBucket(service.id + ":" + slot.start, hideEvery) === 0);
      const visible = daySlots.filter((slot) => stableBucket(service.id + ":" + slot.start, hideEvery) !== 0);
      slots.push(...(visible.length ? visible : daySlots.slice(0, 1)));
      void hidden;
    } else {
      slots.push(...daySlots);
    }
  }
  return slots;
}

export function explainDate(state, service, key, now) {
  const zone = state.tenant.timezone || "America/New_York";
  const reasons = [];
  const schedule = serviceSchedule(state, service);
  const weekday = weekdayKeyAtNoon(key, zone);
  const { today, end } = rangeKeys(service, now, zone, false);
  if (key < today) reasons.push("That day is already past.");
  if (key > end) reasons.push("That day is outside the booking window.");
  const windows = windowsForDate(schedule, key, zone);
  if (!windows.length) {
    const off = (schedule.overrides || []).some((item) => item.date === key && item.kind === "off");
    if (off) reasons.push("Time off covers this day.");
    else if (schedule.mode === "dates") reasons.push("This schedule only opens dates you added.");
    else reasons.push(`Closed on ${weekday}.`);
  }
  const slots = generateSlots(state, service, now).filter((slot) => slot.dateKey === key);
  if (windows.length && !slots.length && !reasons.length) {
    reasons.push("Open hours are covered by other visits, buffers, notice, or a daily cap.");
  }
  if (!reasons.length && slots.length) reasons.push(`${slots.length} open time${slots.length === 1 ? "" : "s"}.`);
  return { dateKey: key, windows, open: slots.length, reasons };
}

export function emailAlreadyBooked(state, service, email) {
  if (!service.onePerEmail) return false;
  const want = String(email || "").trim().toLowerCase();
  if (!want) return false;
  return (state.bookings || []).some((booking) => {
    if (booking.serviceId !== service.id) return false;
    if (booking.status === "cancelled" || booking.status === "declined") return false;
    return String(booking.email || "").trim().toLowerCase() === want;
  });
}

export function hoursUntil(start, now) {
  return (start - now) / 3600000;
}

export function clientMayCancel(booking, service, now) {
  if (!service.allowClientCancel) return { ok: false, message: "This visit cannot be cancelled online. Contact the stylist." };
  if (booking.status === "cancelled") return { ok: false, message: "This visit is already cancelled." };
  if (booking.start <= now) return { ok: false, message: "This visit has already started." };
  const cutoff = Number(service.cancelCutoffHours);
  if (cutoff > 0 && hoursUntil(booking.start, now) < cutoff) {
    return { ok: false, message: `Online cancel closes ${cutoff} hours before the visit.` };
  }
  return { ok: true };
}

export function clientMayReschedule(booking, service, now) {
  if (!service.allowClientReschedule) return { ok: false, message: "This visit cannot be moved online. Contact the stylist." };
  if (booking.status === "cancelled" || booking.status === "declined") {
    return { ok: false, message: "This visit is no longer on the book." };
  }
  if (booking.start <= now) return { ok: false, message: "This visit has already started." };
  const cutoff = Number(service.rescheduleCutoffHours);
  if (cutoff > 0 && hoursUntil(booking.start, now) < cutoff) {
    return { ok: false, message: `Online reschedule closes ${cutoff} hours before the visit.` };
  }
  return { ok: true };
}

export function findService(state, idOrSlug) {
  return (state.services || []).find((service) => service.id === idOrSlug || service.slug === idOrSlug) || null;
}

export function emptyWeek() {
  return { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] };
}
