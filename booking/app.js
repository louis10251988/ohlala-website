import { esc, isEmail } from "./lib/text.js";
import { formatMoney } from "./lib/money.js";
import {
  WEEK_KEYS,
  addDays,
  dateKey,
  dateKeyInZone,
  formatDay,
  formatTime,
  formatWhen,
  guessZone,
  listZones,
  partsInZone,
  weekdayKeyAtNoon,
  zoneLabel,
} from "./lib/time.js";
import { findService, generateSlots } from "./lib/engine.js";
import { buildIcs, googleCalendarUrl, outlookCalendarUrl, yahooCalendarUrl } from "./lib/ics.js";
import { t, weekStart } from "./lib/i18n.js";
import { commit, loadWorkspace } from "./lib/session.js";
import { recallBooking, rememberBooking } from "./lib/browser-state.js";

const params = new URLSearchParams(location.search);
const route = parseRoute(location.pathname);
const embed = params.get("embed") === "1" || params.get("embed") === "popup";
if (embed) document.body.classList.add("is-embed");

const app = document.querySelector("#app");
let state = null;
let bookerTz = params.get("tz") || guessZone();
let monthCursor = "";
let monthLocked = false;
let selectedDay = "";
let selectedStart = Number(params.get("start")) || 0;
let step = "time";
let photoData = "";
let busy = false;
let message = "";
let openedAt = Date.now();

boot();

async function boot() {
  app.innerHTML = `<div class="frame"><p>Loading the book…</p></div>`;
  if (!route.slug) {
    location.replace("/booking/");
    return;
  }
  const loaded = await loadWorkspace(route.slug);
  state = loaded.state;
  if (!state) {
    app.innerHTML = `<div class="frame"><h1>Page not found</h1><p>That booking page is not on this preview.</p></div>`;
    return;
  }
  applyTheme(state.tenant.theme);
  await mergeBusy(route.slug);
  document.documentElement.lang = state.tenant.language === "es" ? "es" : "en";
  document.title = `${state.tenant.name} · Book`;
  const today = dateKeyInZone(Date.now(), state.tenant.timezone);
  monthCursor = today.slice(0, 7);
  if (route.view === "confirm") return renderConfirm();
  if (route.view === "manage") return renderManage();
  if (route.view === "poll") return renderPoll();
  if (route.view === "service") return renderService();
  renderMenu();
}

function parseRoute(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "book") return { slug: params.get("slug") || "" };
  const slug = parts[1] || "";
  const rest = parts[2] || "";
  if (rest === "confirm") return { slug, view: "confirm" };
  if (rest === "manage") return { slug, view: "manage" };
  if (rest === "poll") return { slug, view: "poll", pollId: parts[3] || "" };
  if (rest) return { slug, view: "service", serviceSlug: rest };
  const picked = params.get("service") || "";
  if (picked) return { slug, view: "service", serviceSlug: picked };
  return { slug, view: "menu" };
}

async function mergeBusy(slug) {
  try {
    const response = await fetch(`/api/booking/t/${slug}/busy`);
    if (!response.ok) return;
    const data = await response.json();
    state.busy = state.busy || [];
    const known = new Set(state.busy.map((item) => `${item.start}:${item.end}`));
    for (const block of data.busy || []) {
      const key = `${block.start}:${block.end}`;
      if (!known.has(key)) state.busy.push(block);
    }
  } catch {
    /* saved holds still apply */
  }
}

function applyTheme(theme = {}) {
  const root = document.documentElement;
  if (theme.bg) root.style.setProperty("--bg", theme.bg);
  if (theme.ink) root.style.setProperty("--ink", theme.ink);
  if (theme.accent) root.style.setProperty("--accent", theme.accent);
  if (theme.blush) root.style.setProperty("--blush", theme.blush);
}

function lang() {
  return state && state.tenant.language === "es" ? "es" : "en";
}

function tt(key) {
  return t(lang(), key);
}

function money(cents) {
  return formatMoney(cents, "USD", !!(state && state.tenant.showPrices));
}

function postHeight() {
  if (!embed || !window.parent) return;
  const height = Math.max(document.body.scrollHeight, 520);
  window.parent.postMessage({ type: "suite-book-height", height }, "*");
}

function shell(inner) {
  const tenant = state.tenant;
  app.innerHTML = `
    <div class="frame">
      <header class="top">
        ${tenant.photo ? `<img class="avatar" src="${esc(tenant.photo)}" alt="">` : ""}
        <div>
          <p class="muted" style="margin:0">${esc(tenant.business || "Suite")}</p>
          <h1>${esc(tenant.name)}</h1>
        </div>
      </header>
      ${inner}
      <p class="foot">Suite Book · Oh La La Salon &amp; Studios · ${esc(tenant.address || "Summerville, SC")}</p>
    </div>`;
  postHeight();
}

function renderMenu() {
  const services = (state.services || [])
    .filter((service) => service.active !== false && !service.unlisted)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const reviews = state.reviews || [];
  const average = reviews.length
    ? (reviews.reduce((sum, review) => sum + Number(review.stars || 0), 0) / reviews.length).toFixed(1)
    : "";
  shell(`
    <p>${esc(state.tenant.bio || "")}</p>
    <h2>${esc(tt("choose"))}</h2>
    <div class="stack" style="margin-top:10px">
      ${services.map((service) => `
        <a class="svc" href="/book/${esc(state.tenant.slug)}/${esc(service.slug)}${embed ? "?embed=1" : ""}">
          <span>
            <strong>${esc(service.name)}</strong>
            <span class="muted" style="display:block">${esc(service.description || "")}</span>
          </span>
          <span class="chip">${esc(String(service.durationMin))} min${money(service.amountCents) ? ` · ${esc(money(service.amountCents))}` : ""}</span>
        </a>`).join("")}
    </div>
    ${reviews.length ? `<h2 style="margin-top:22px">${esc(tt("reviews"))}</h2><p class="stars" aria-label="${esc(average)} out of 5">${"★".repeat(Math.round(Number(average)))} ${esc(average)}</p>
      <div class="stack">${reviews.slice(0, 4).map((review) => `<article class="card"><strong>${esc(review.name)}</strong> <span class="stars">${"★".repeat(review.stars || 0)}</span><p>${esc(review.text || "")}</p>${review.reply ? `<p class="muted">${esc(review.reply)}</p>` : ""}</article>`).join("")}</div>` : ""}
  `);
}

function renderService() {
  const service = findService(state, route.serviceSlug);
  if (!service || service.active === false) {
    shell(`<h2>That service is not bookable.</h2><p><a href="/book/${esc(state.tenant.slug)}">See the menu</a></p>`);
    return;
  }
  const slots = generateSlots(state, service, Date.now());
  const days = [...new Set(slots.map((slot) => slot.dateKey))];
  if (!selectedDay || !days.includes(selectedDay)) selectedDay = days[0] || "";
  if (!monthLocked && selectedDay) monthCursor = selectedDay.slice(0, 7);
  if (selectedStart && !slots.some((slot) => slot.start === selectedStart)) selectedStart = 0;
  const hostTz = state.tenant.timezone;
  const sameZone = bookerTz === hostTz;
  const daySlots = slots.filter((slot) => slot.dateKey === selectedDay);
  const offer = (state.packOffers || []).find((item) => item.serviceId === service.id);
  shell(`
    <p><a href="/book/${esc(state.tenant.slug)}${embed ? "?embed=1" : ""}">${esc(tt("back"))}</a></p>
    <h2>${esc(service.name)}</h2>
    <p>${esc(service.description || "")}</p>
    <p><span class="chip">${esc(String(service.durationMin))} min</span>
      ${money(service.amountCents) ? `<span class="chip">${esc(money(service.amountCents))}</span>` : ""}
      ${service.requiresApproval ? `<span class="chip">Confirms after review</span>` : ""}
    </p>
    ${step === "time" ? timeStep(service, days, daySlots, hostTz, sameZone) : ""}
    ${step === "details" ? detailStep(service, offer) : ""}
    <div id="msg">${message ? `<p class="alert" role="alert">${esc(message)}</p>` : ""}</div>
  `);
  bindService(service, slots);
}

function timeStep(service, days, daySlots, hostTz, sameZone) {
  if (!days.length) {
    return `
      <p class="alert">${esc(tt("none"))}</p>
      <form id="wait">
        <div class="field"><label for="wname">${esc(tt("name"))}</label><input id="wname" name="name" required autocomplete="name"></div>
        <div class="field"><label for="wemail">${esc(tt("email"))}</label><input id="wemail" name="email" type="email" required autocomplete="email"></div>
        <button class="btn primary" type="submit">${esc(tt("wait"))}</button>
      </form>`;
  }
  return `
    <div class="field">
      <label for="tz">${esc(tt("zone"))}</label>
      <select id="tz">${zoneOptions()}</select>
      <p class="muted">${sameZone ? esc(zoneLabel(hostTz)) : `Studio clock: ${esc(zoneLabel(hostTz))}`}</p>
    </div>
    ${monthHtml(days, hostTz)}
    <h2 style="margin:14px 0 8px">${esc(selectedDay ? formatDay(selectedDay, hostTz) : tt("time"))}</h2>
    ${bands(daySlots, hostTz)}
    <div class="bar"><button class="btn primary" id="continue" type="button" ${selectedStart ? "" : "disabled"}>${esc(tt("details"))}</button></div>
    <p class="muted">${esc(policyLine(service))}</p>`;
}

function zoneOptions() {
  const preferred = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Phoenix"];
  const zones = listZones();
  const head = [bookerTz, ...preferred].filter((zone, index, list) => zone && list.indexOf(zone) === index);
  const rest = zones.filter((zone) => !head.includes(zone)).slice(0, 24);
  return head.concat(rest).map((zone) => `<option value="${esc(zone)}" ${zone === bookerTz ? "selected" : ""}>${esc(zoneLabel(zone))}</option>`).join("");
}

function monthHtml(openDays, hostTz) {
  const [year, month] = monthCursor.split("-").map(Number);
  const first = dateKey(year, month, 1);
  const firstIndex = WEEK_KEYS.indexOf(weekdayKeyAtNoon(first, hostTz));
  const startPad = (firstIndex - weekStart(lang()) + 7) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const ordered = labels.slice(weekStart(lang())).concat(labels.slice(0, weekStart(lang())));
  let cells = ordered.map((label) => `<span class="dow">${label.slice(0, 1)}</span>`).join("");
  for (let i = 0; i < startPad; i++) cells += `<span class="empty"></span>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const key = dateKey(year, month, day);
    const open = openDays.includes(key);
    cells += `<button type="button" data-day="${key}" ${open ? "" : "disabled"} aria-pressed="${key === selectedDay}" aria-label="${esc(formatDay(key, hostTz))}">${day}</button>`;
  }
  const title = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: hostTz }).format(new Date(Date.UTC(year, month - 1, 15)));
  return `
    <div class="row" style="justify-content:space-between">
      <button class="btn ghost" type="button" id="prev" aria-label="Previous month">←</button>
      <strong>${esc(title)}</strong>
      <button class="btn ghost" type="button" id="next" aria-label="Next month">→</button>
    </div>
    <div class="month" role="grid" aria-label="Choose a day">${cells}</div>`;
}

function bands(slots, hostTz) {
  const groups = { Morning: [], Afternoon: [], Evening: [] };
  for (const slot of slots) {
    const hour = partsInZone(slot.start, bookerTz).hour;
    const name = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
    groups[name].push(slot);
  }
  return Object.entries(groups).filter(([, list]) => list.length).map(([name, list]) => `
    <h3>${name}</h3>
    <div class="times">${list.map((slot) => {
      const yours = formatTime(slot.start, bookerTz);
      const studio = formatTime(slot.start, hostTz);
      const text = bookerTz === hostTz ? yours : `${yours}`;
      const extra = slot.seatsLeft > 1 ? ` · ${slot.seatsLeft} seats` : "";
      return `<button type="button" class="time" data-start="${slot.start}" aria-pressed="${slot.start === selectedStart}" aria-label="${esc(yours)} ${bookerTz === hostTz ? "" : esc(studio) + " studio"}">${esc(text)}${esc(extra)}</button>`;
    }).join("")}</div>`).join("");
}

function detailStep(service, offer) {
  const when = selectedStart ? formatWhen(selectedStart, bookerTz) : "";
  const pay = !!(service.paymentRequired || (service.amountCents || 0) > 0);
  const questions = (service.questions || []).map((question) => questionField(question)).join("");
  const addons = (service.addons || []).map((addon) => `
    <label class="check"><input type="checkbox" name="addon" value="${esc(addon.id)}"> ${esc(addon.name)}${money(addon.amountCents) ? ` (${esc(money(addon.amountCents))})` : ""}</label>`).join("");
  return `
    <p><strong>${esc(when)}</strong></p>
    <form id="book">
      <div class="hp"><label>Company website<input name="company" tabindex="-1" autocomplete="off"></label></div>
      <div class="field"><label for="name">${esc(tt("name"))}</label><input id="name" name="name" required autocomplete="name" value="${esc(params.get("name") || "")}"></div>
      <div class="field"><label for="email">${esc(tt("email"))}</label><input id="email" name="email" type="email" required autocomplete="email" value="${esc(params.get("email") || "")}"></div>
      <div class="field"><label for="phone">${esc(tt("phone"))}</label><input id="phone" name="phone" type="tel" autocomplete="tel" inputmode="tel"></div>
      ${service.allowGuests ? `<div class="field"><label for="guests">${esc(tt("guests"))}</label><input id="guests" name="guests"></div>` : ""}
      ${questions}
      ${addons}
      ${(state.coupons || []).length || state.tenant ? `<div class="field"><label for="code">${esc(tt("code"))}</label><input id="code" name="code" autocapitalize="characters"></div>` : ""}
      <div class="field"><label for="note">${esc(tt("note"))}</label><textarea id="note" name="note"></textarea></div>
      ${offer ? `<p class="muted">${esc(offer.name)}. ${esc(tt("testpay"))}</p><button class="btn ghost" type="button" id="pack">${esc(offer.name)}</button>` : ""}
      <p class="muted">${esc(tt("policy"))} ${esc(policyLine(service))} ${pay ? esc(tt("testpay")) : ""}</p>
      <div class="bar">
        <button class="btn ghost" type="button" id="back">${esc(tt("back"))}</button>
        <button class="btn primary" type="submit">${esc(pay ? tt("pay") : tt("book"))}</button>
      </div>
    </form>`;
}

function questionField(question) {
  const id = `q_${question.id}`;
  const required = question.required ? "required" : "";
  if (question.type === "long") {
    return `<div class="field"><label for="${id}">${esc(question.label)}</label><textarea id="${id}" name="${id}" ${required}></textarea></div>`;
  }
  if (question.type === "single" || question.type === "dropdown") {
    const options = (question.options || []).map((option) => `<option value="${esc(option)}">${esc(option)}</option>`).join("");
    return `<div class="field"><label for="${id}">${esc(question.label)}</label><select id="${id}" name="${id}" ${required}><option value="">Choose</option>${options}</select></div>`;
  }
  if (question.type === "multi") {
    const options = (question.options || []).map((option) => `<label class="check"><input type="checkbox" name="${id}" value="${esc(option)}"> ${esc(option)}</label>`).join("");
    return `<fieldset class="field"><legend>${esc(question.label)}</legend>${options}</fieldset>`;
  }
  if (question.type === "photo") {
    return `<div class="field"><label for="${id}">${esc(question.label)}</label><input id="${id}" name="${id}" type="file" accept="image/*"></div>`;
  }
  const type = question.type === "date" ? "date" : question.type === "phone" ? "tel" : "text";
  return `<div class="field"><label for="${id}">${esc(question.label)}</label><input id="${id}" name="${id}" type="${type}" ${required}></div>`;
}

function policyLine(service) {
  const hours = Number(service.cancelCutoffHours) || 0;
  const lines = [];
  if (!service.allowClientCancel) lines.push("Online cancel is turned off for this service.");
  else if (!hours) lines.push("You can cancel online before the visit starts.");
  else lines.push(`Online changes close ${hours} hours before the visit.`);
  if (Number(service.depositCents) > 0) lines.push("A test card hold is part of this booking. No live card is charged.");
  if (state.tenant && state.tenant.smsReminders) lines.push("A text reminder is queued in test mode until texting keys are added.");
  return lines.join(" ");
}

function bindService(service, slots) {
  const tz = document.querySelector("#tz");
  if (tz) tz.addEventListener("change", () => { bookerTz = tz.value; renderService(); });
  const prev = document.querySelector("#prev");
  const next = document.querySelector("#next");
  if (prev) prev.addEventListener("click", () => shiftMonth(-1));
  if (next) next.addEventListener("click", () => shiftMonth(1));
  app.querySelectorAll("[data-day]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedDay = button.getAttribute("data-day");
      selectedStart = 0;
      renderService();
    });
  });
  app.querySelectorAll("[data-start]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedStart = Number(button.getAttribute("data-start"));
      renderService();
    });
  });
  const cont = document.querySelector("#continue");
  if (cont) cont.addEventListener("click", () => { step = "details"; openedAt = Date.now(); message = ""; renderService(); });
  const back = document.querySelector("#back");
  if (back) back.addEventListener("click", () => { step = "time"; message = ""; renderService(); });
  const wait = document.querySelector("#wait");
  if (wait) wait.addEventListener("submit", (event) => onWait(event, service));
  const form = document.querySelector("#book");
  if (form) {
    const file = form.querySelector('input[type="file"]');
    if (file) file.addEventListener("change", () => readPhoto(file));
    form.addEventListener("submit", (event) => onBook(event, service));
  }
  const pack = document.querySelector("#pack");
  if (pack) pack.addEventListener("click", () => onPack(service));
  void slots;
}

function shiftMonth(delta) {
  monthLocked = true;
  const [year, month] = monthCursor.split("-").map(Number);
  const next = addDays(year, month, 1, delta > 0 ? 32 : -1);
  monthCursor = dateKey(next.year, next.month, 1).slice(0, 7);
  renderService();
}

function readPhoto(input) {
  const file = input.files && input.files[0];
  photoData = "";
  if (!file) return;
  if (file.size > 90000) {
    message = "That photo is too large. Choose a smaller one.";
    input.value = "";
    renderService();
    return;
  }
  const reader = new FileReader();
  reader.onload = () => { photoData = String(reader.result || ""); };
  reader.readAsDataURL(file);
}

async function onBook(event, service) {
  event.preventDefault();
  if (busy) return;
  const form = event.currentTarget;
  const data = new FormData(form);
  const guests = String(data.get("guests") || "").split(/[,\s]+/).filter(isEmail);
  const answers = (service.questions || []).map((question) => {
    if (question.type === "multi") {
      return { id: question.id, label: question.label, value: data.getAll(`q_${question.id}`) };
    }
    if (question.type === "photo") return { id: question.id, label: question.label, value: photoData ? "photo attached" : "" };
    return { id: question.id, label: question.label, value: data.get(`q_${question.id}`) || "" };
  });
  busy = true;
  message = "";
  const result = await commit(state.tenant.slug, "book", {
    serviceId: service.id,
    start: selectedStart,
    name: data.get("name"),
    email: data.get("email"),
    phone: data.get("phone"),
    guests,
    answers,
    photo: photoData,
    couponCode: data.get("code"),
    addonIds: data.getAll("addon"),
    note: data.get("note"),
    company: data.get("company"),
    timezone: bookerTz,
    once: params.get("once") || "",
    openedAt,
  }, { state });
  busy = false;
  if (!result.ok) {
    message = result.message || "That time could not be booked.";
    const box = document.querySelector("#msg");
    if (box) box.innerHTML = `<p class="alert" role="alert">${esc(message)}</p>`;
    return;
  }
  state = result.state || state;
  rememberBooking(result.booking);
  const redirect = service.redirectUrl;
  if (redirect && !embed) {
    location.assign(redirect);
    return;
  }
  location.assign(`/book/${state.tenant.slug}/confirm?id=${encodeURIComponent(result.booking.id)}${embed ? "&embed=1" : ""}`);
}

async function onWait(event, service) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const result = await commit(state.tenant.slug, "joinWaitlist", {
    serviceId: service.id,
    name: data.get("name"),
    email: data.get("email"),
  }, { state });
  message = result.ok ? "You are on the list. The stylist will email you if time opens." : (result.message || "Could not join the list.");
  if (result.ok) state = result.state || state;
  renderService();
}

async function onPack(service) {
  const offer = (state.packOffers || []).find((item) => item.serviceId === service.id);
  if (!offer) return;
  const name = window.prompt("Name for the visit pack");
  if (!name) return;
  const email = window.prompt("Email for the visit pack");
  if (!email) return;
  const result = await commit(state.tenant.slug, "purchasePack", { offerId: offer.id, name, email }, { state });
  if (!result.ok) {
    message = result.message || "The pack could not be saved.";
    renderService();
    return;
  }
  state = result.state || state;
  message = `Pack ready. Your code is ${result.pack.code}. Use it in the code field when you book. ${tt("testpay")}`;
  renderService();
}

function renderConfirm() {
  const id = params.get("id");
  const booking = (state.bookings || []).find((item) => item.id === id) || recallBooking(id);
  if (!booking) {
    shell(`<h2>Confirmation</h2><p>This browser does not have that visit saved. Open the link on the device you booked from, or check your email when reminders are connected.</p>`);
    return;
  }
  const manage = `/book/${state.tenant.slug}/manage?id=${encodeURIComponent(booking.id)}&token=${encodeURIComponent(booking.manageToken || "")}`;
  const booked = (state.services || []).find((item) => item.id === booking.serviceId);
  const again = booked && booked.slug ? `/book/${state.tenant.slug}?service=${encodeURIComponent(booked.slug)}` : "";
  const links = calendarLinks(booking, manage);
  const pending = booking.status === "awaiting_approval";
  shell(`
    <p class="okbox" role="status">${esc(pending ? tt("pending") : tt("done"))}</p>
    <h2>${esc(booking.serviceName)}</h2>
    <p>${esc(formatWhen(booking.start, booking.timezone || bookerTz))}</p>
    <p>${esc(booking.location || state.tenant.address || "")}</p>
    ${booking.videoUrl ? `<p><a href="${esc(booking.videoUrl)}">Video link</a></p>` : ""}
    ${pending ? `<p>Demo Stylist still needs to confirm this visit.</p>` : ""}
    <p>${esc(tt("testpay"))}</p>
    <h2>${esc(tt("calendar"))}</h2>
    <div class="stack">
      <a class="btn" href="${esc(links.google)}">Google Calendar</a>
      <a class="btn" href="${esc(links.outlook)}">Outlook</a>
      <a class="btn" href="${esc(links.yahoo)}">Yahoo</a>
      <button class="btn primary" type="button" id="ics">Download calendar file</button>
      <a class="btn" href="${esc(manage)}">${esc(tt("manage"))}</a>
      ${again ? `<a class="btn primary" href="${esc(again)}">Book again</a>` : ""}
    </div>
  `);
  document.querySelector("#ics").addEventListener("click", () => downloadIcs(booking, manage));
}

function calendarLinks(booking, manage) {
  const details = {
    title: `${booking.serviceName} with ${state.tenant.name}`,
    start: booking.start,
    end: booking.end,
    details: `Manage: ${location.origin}${manage}`,
    location: booking.location || state.tenant.address || "",
  };
  return {
    google: googleCalendarUrl(details),
    outlook: outlookCalendarUrl(details),
    yahoo: yahooCalendarUrl(details),
  };
}

function downloadIcs(booking, manage) {
  const text = buildIcs({
    uid: booking.id,
    start: booking.start,
    end: booking.end,
    title: `${booking.serviceName} with ${state.tenant.name}`,
    description: `Manage this visit: ${location.origin}${manage}`,
    location: booking.location || state.tenant.address || "",
    url: `${location.origin}${manage}`,
  });
  const blob = new Blob([text], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "visit.ics";
  link.click();
  URL.revokeObjectURL(url);
}

async function renderManage() {
  const id = params.get("id");
  const token = params.get("token");
  let booking = (state.bookings || []).find((item) => item.id === id && item.manageToken === token);
  if (!booking) {
    const result = await commit(state.tenant.slug, "getBooking", { id, token }, { state });
    booking = result.booking;
    if (result.state) state = result.state;
  }
  if (!booking) {
    shell(`<h2>Visit not found</h2><p>This link does not match a visit saved here.</p>`);
    return;
  }
  booking.manageToken = booking.manageToken || token;
  const service = findService(state, booking.serviceId) || {};
  const ended = booking.status === "cancelled";
  shell(`
    <h2>${esc(booking.serviceName)}</h2>
    <p>${esc(formatWhen(booking.start, booking.timezone || bookerTz))}</p>
    <p>Status: ${esc(booking.status)}</p>
    ${message ? `<p class="alert" role="alert">${esc(message)}</p>` : ""}
    ${ended ? "" : `
      <div class="stack">
        <button class="btn" type="button" id="move">${esc(tt("reschedule"))}</button>
        <button class="btn ghost" type="button" id="cancel">${esc(tt("cancel"))}</button>
      </div>
      <div id="mover"></div>`}
    ${booking.end < Date.now() && booking.status !== "cancelled" ? reviewForm(booking) : ""}
  `);
  const move = document.querySelector("#move");
  const cancel = document.querySelector("#cancel");
  if (move) move.addEventListener("click", () => showMover(booking, service));
  if (cancel) cancel.addEventListener("click", () => onCancel(booking));
  const review = document.querySelector("#review");
  if (review) review.addEventListener("submit", (event) => onReview(event, booking));
  void service;
}

function showMover(booking, service) {
  const slots = generateSlots({ ...state, bookings: state.bookings }, service, Date.now(), { ignoreBookingId: booking.id }).slice(0, 12);
  const box = document.querySelector("#mover");
  box.innerHTML = `<div class="times" style="margin-top:12px">${slots.map((slot) => `<button type="button" class="time" data-move="${slot.start}">${esc(formatTime(slot.start, bookerTz))}</button>`).join("") || `<p>${esc(tt("none"))}</p>`}</div>`;
  box.querySelectorAll("[data-move]").forEach((button) => {
    button.addEventListener("click", async () => {
      const result = await commit(state.tenant.slug, "reschedule", {
        id: booking.id,
        token: booking.manageToken,
        start: Number(button.getAttribute("data-move")),
      }, { state });
      if (!result.ok) {
        message = result.message || "That time is not open.";
        renderManage();
        return;
      }
      state = result.state || state;
      message = "This visit was moved.";
      renderManage();
    });
  });
}

async function onCancel(booking) {
  const reason = window.prompt("Optional reason") || "";
  const result = await commit(state.tenant.slug, "cancel", {
    id: booking.id,
    token: booking.manageToken,
    reason,
  }, { state });
  message = result.ok ? "This visit is cancelled." : (result.message || "It could not be cancelled.");
  if (result.ok) state = result.state || state;
  renderManage();
}

function reviewForm(booking) {
  return `
    <h2 style="margin-top:18px">Leave a note</h2>
    <form id="review">
      <div class="field"><label for="stars">Stars</label><select id="stars" name="stars"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>
      <div class="field"><label for="text">What should the next client know?</label><textarea id="text" name="text"></textarea></div>
      <button class="btn primary" type="submit">Save note</button>
    </form>`;
}

async function onReview(event, booking) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const result = await commit(state.tenant.slug, "addReview", {
    id: booking.id,
    token: booking.manageToken,
    stars: data.get("stars"),
    text: data.get("text"),
  }, { state });
  message = result.ok ? "Thank you. The note is on the booking page." : (result.message || "Could not save the note.");
  if (result.ok) state = result.state || state;
  renderManage();
}

function renderPoll() {
  const poll = (state.polls || []).find((item) => item.id === route.pollId);
  if (!poll) {
    shell(`<h2>That poll is closed.</h2>`);
    return;
  }
  const hostTz = state.tenant.timezone;
  shell(`
    <h2>${esc(poll.title || "Which time works?")}</h2>
    <form id="poll">
      <div class="field"><label for="pname">${esc(tt("name"))}</label><input id="pname" name="name" required></div>
      <div class="field"><label for="pemail">${esc(tt("email"))}</label><input id="pemail" name="email" type="email" required></div>
      ${(poll.options || []).map((start) => `<label class="check"><input type="checkbox" name="choice" value="${start}"> ${esc(formatWhen(Number(start), bookerTz || hostTz))}</label>`).join("")}
      <button class="btn primary" type="submit" style="margin-top:12px">Vote</button>
    </form>
    ${message ? `<p class="okbox" role="status">${esc(message)}</p>` : ""}
  `);
  document.querySelector("#poll").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = await commit(state.tenant.slug, "votePoll", {
      id: poll.id,
      name: data.get("name"),
      email: data.get("email"),
      choices: data.getAll("choice").map(Number),
    }, { state });
    message = result.ok ? "Vote saved. The stylist will pick a time." : (result.message || "Could not save the vote.");
    if (result.ok) state = result.state || state;
    renderPoll();
  });
}
