// Timezone helpers. Slot instants are UTC milliseconds. Wall-clock hours
// belong to the stylist's timezone. Display can use the client's timezone.

const WEEK_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const WEEK_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function partsInZone(ms, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
  });
  const map = {};
  for (const part of fmt.formatToParts(new Date(ms))) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: map.weekday,
  };
}

export function zonedToUtc(year, month, day, hour, minute, timeZone) {
  let utc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const want = utc;
  for (let i = 0; i < 4; i++) {
    const p = partsInZone(utc, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = want - asUtc;
    utc += diff;
    if (diff === 0) break;
  }
  return utc;
}

export function addDays(year, month, day, n) {
  const t = new Date(Date.UTC(year, month - 1, day + n));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

export function dateKey(year, month, day) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseDateKey(key) {
  const [year, month, day] = String(key).split("-").map(Number);
  return { year, month, day };
}

export function weekdayKeyFromParts(weekday) {
  const index = WEEK_SHORT.indexOf(weekday);
  return WEEK_KEYS[index] || "sun";
}

export function dateKeyInZone(ms, timeZone) {
  const p = partsInZone(ms, timeZone);
  return dateKey(p.year, p.month, p.day);
}

export function weekdayKeyAtNoon(key, timeZone) {
  const { year, month, day } = parseDateKey(key);
  const ms = zonedToUtc(year, month, day, 12, 0, timeZone);
  return weekdayKeyFromParts(partsInZone(ms, timeZone).weekday);
}

export function eachDateKey(startKey, endKey) {
  const keys = [];
  let cur = parseDateKey(startKey);
  for (let i = 0; i < 400; i++) {
    const key = dateKey(cur.year, cur.month, cur.day);
    keys.push(key);
    if (key >= endKey) break;
    cur = addDays(cur.year, cur.month, cur.day, 1);
  }
  return keys;
}

export function minutesToHHMM(total) {
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function hhmmToMinutes(value) {
  const [hour, minute] = String(value || "0:0").split(":").map(Number);
  return hour * 60 + minute;
}

export function formatWhen(ms, timeZone, weekday = true) {
  const options = {
    timeZone,
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  if (weekday) options.weekday = "long";
  return new Intl.DateTimeFormat("en-US", options).format(new Date(ms));
}

export function formatDay(key, timeZone) {
  const { year, month, day } = parseDateKey(key);
  const ms = zonedToUtc(year, month, day, 12, 0, timeZone);
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(ms));
}

export function formatTime(ms, timeZone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ms));
}

export function zoneLabel(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "short",
    }).formatToParts(new Date());
    const name = parts.find((part) => part.type === "timeZoneName");
    return name ? `${timeZone.replace(/_/g, " ")} (${name.value})` : timeZone;
  } catch {
    return timeZone;
  }
}

export function guessZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
  } catch {
    return "America/New_York";
  }
}

export function listZones() {
  const preferred = [
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "America/Phoenix",
    "Pacific/Honolulu",
    "America/Anchorage",
  ];
  let all = preferred;
  try {
    if (typeof Intl.supportedValuesOf === "function") {
      all = Intl.supportedValuesOf("timeZone");
    }
  } catch {
    all = preferred;
  }
  const rest = all.filter((zone) => !preferred.includes(zone));
  return preferred.concat(rest);
}
