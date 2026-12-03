import { dateKeyInZone, partsInZone } from "./time.js";

function stamp(ms) {
  const p = partsInZone(ms, "UTC");
  const pad = (n) => String(n).padStart(2, "0");
  return `${p.year}${pad(p.month)}${pad(p.day)}T${pad(p.hour)}${pad(p.minute)}${pad(p.second)}Z`;
}

function fold(line) {
  return line.replace(/[\r\n]+/g, " ").replace(/[,;\\]/g, (ch) => `\\${ch}`);
}

export function buildIcs({ uid, start, end, title, description, location, url }) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Oh La La Salon and Studios//Suite Book//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${fold(uid)}`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${fold(title)}`,
    `DESCRIPTION:${fold(description)}`,
    `LOCATION:${fold(location || "")}`,
  ];
  if (url) lines.push(`URL:${fold(url)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

export function googleCalendarUrl({ title, start, end, details, location }) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${stamp(start)}/${stamp(end)}`,
    details: details || "",
    location: location || "",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function outlookCalendarUrl({ title, start, end, details, location }) {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: title,
    startdt: new Date(start).toISOString(),
    enddt: new Date(end).toISOString(),
    body: details || "",
    location: location || "",
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

export function yahooCalendarUrl({ title, start, end, details, location }) {
  const params = new URLSearchParams({
    v: "60",
    title,
    st: stamp(start),
    et: stamp(end),
    desc: details || "",
    in_loc: location || "",
  });
  return `https://calendar.yahoo.com/?${params.toString()}`;
}

function unfold(text) {
  return String(text || "").replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
}

function parseIcsDate(raw, params) {
  const value = raw.trim();
  if (/^\d{8}$/.test(value)) {
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(4, 6));
    const day = Number(value.slice(6, 8));
    return Date.UTC(year, month - 1, day, 12, 0, 0);
  }
  const match = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss, z] = match;
  if (z === "Z" || !params.TZID) {
    return Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  }
  return null;
}

export function parseIcsBusy(text) {
  const events = [];
  const blocks = unfold(text).split(/BEGIN:VEVENT/i).slice(1);
  for (const block of blocks) {
    const body = block.split(/END:VEVENT/i)[0];
    const lines = body.split(/\r?\n/);
    let start = null;
    let end = null;
    let transparent = false;
    let summary = "";
    for (const line of lines) {
      const split = line.split(":");
      if (split.length < 2) continue;
      const left = split[0];
      const value = split.slice(1).join(":");
      const [name, ...paramParts] = left.split(";");
      const params = {};
      for (const part of paramParts) {
        const [k, v] = part.split("=");
        params[k.toUpperCase()] = v;
      }
      const key = name.toUpperCase();
      if (key === "DTSTART") start = parseIcsDate(value, params);
      if (key === "DTEND") end = parseIcsDate(value, params);
      if (key === "TRANSP" && /TRANSPARENT/i.test(value)) transparent = true;
      if (key === "SUMMARY") summary = value;
    }
    if (transparent || start == null) continue;
    events.push({ start, end: end || start + 60 * 60 * 1000, title: summary || "Busy" });
  }
  return events;
}

export function icsDateKey(ms, timeZone) {
  return dateKeyInZone(ms, timeZone);
}
