import { esc, cleanSlug } from "./lib/text.js";
import { formatMoney } from "./lib/money.js";
import { formatWhen } from "./lib/time.js";
import { explainDate, findService } from "./lib/engine.js";
import { bookingsCsv, stats } from "./lib/actions.js";
import { commit, loadWorkspace } from "./lib/session.js";
import { clearLocal, readCode, writeCode } from "./lib/browser-state.js";
import { safeEqual } from "./lib/text.js";

const app = document.querySelector("#app");
const params = new URLSearchParams(location.search);
let slug = params.get("tenant") || "demo-stylist";
let state = null;
let tab = "bookings";
let code = readCode(slug);
let message = "";
let editing = null;

boot();

async function boot() {
  if (!code) return renderLogin();
  const loaded = await loadWorkspace(slug, code);
  state = loaded.state;
  if (!state || !safeEqual(code, state.tenant.accessCode)) {
    message = "That access code does not match this studio.";
    return renderLogin();
  }
  document.title = `${state.tenant.name} · Studio desk`;
  await captureCalendarHash();
  render();
}

async function captureCalendarHash() {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const googleRefresh = hash.get("googleRefresh");
  const outlookRefresh = hash.get("outlookRefresh");
  if (!googleRefresh && !outlookRefresh) return;
  state.tenant.calendar = { ...(state.tenant.calendar || {}) };
  if (googleRefresh) {
    state.tenant.calendar.googleRefresh = googleRefresh;
    state.tenant.calendar.google = "connected";
  }
  if (outlookRefresh) {
    state.tenant.calendar.outlookRefresh = outlookRefresh;
    state.tenant.calendar.outlook = "connected";
  }
  const saved = await commit(slug, "setTenant", { tenant: { calendar: state.tenant.calendar } }, { role: "owner", accessCode: code, state });
  if (saved.ok && saved.state) state = saved.state;
  history.replaceState(null, "", `${location.pathname}${location.search}`);
}

function renderLogin() {
  const previewSlugs = ["demo-stylist", "cultural-hair-care", "petal-nail-studio"];
  const hint = previewSlugs.includes(slug) ? `<p>Preview access code: <strong>studio-demo</strong></p>` : "";
  app.innerHTML = `
    <main class="dash">
      <h1>Studio desk</h1>
      <p>Sign in to manage services, hours, and visits. This preview does not use a live card or a live mailbox.</p>
      ${hint}
      ${message ? `<p class="alert" role="alert">${esc(message)}</p>` : ""}
      <form id="login" class="panel stack">
        <div class="field"><label for="slug">Studio link</label><input id="slug" name="slug" value="${esc(slug)}" autocomplete="username"></div>
        <div class="field"><label for="code">Access code</label><input id="code" name="code" type="password" autocomplete="current-password" required></div>
        <button class="btn primary" type="submit">Open the desk</button>
      </form>
    </main>`;
  document.querySelector("#login").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    slug = String(data.get("slug") || "").trim() || "demo-stylist";
    code = String(data.get("code") || "");
    writeCode(slug, code);
    message = "";
    await boot();
  });
}

function render() {
  const numbers = stats(state, Date.now());
  app.innerHTML = `
    <main class="dash">
      <header class="row" style="justify-content:space-between">
        <div>
          <p class="muted" style="margin:0">Suite Book</p>
          <h1>${esc(state.tenant.name)}</h1>
        </div>
        <a class="btn" href="/book/${esc(slug)}">View booking page</a>
      </header>
      <p>${numbers.upcoming} upcoming · ${numbers.cancelled} cancelled · ${numbers.reviews} notes · ${numbers.waitlist} waiting</p>
      <div class="tabs" role="tablist">
        ${["bookings", "services", "hours", "studio"].map((id) => `<button class="tab" type="button" role="tab" data-tab="${id}" aria-selected="${tab === id}">${esc(label(id))}</button>`).join("")}
      </div>
      ${message ? `<p class="alert" role="status">${esc(message)}</p>` : ""}
      <section id="panel">${panel()}</section>
    </main>`;
  app.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => { tab = button.getAttribute("data-tab"); message = ""; render(); });
  });
  bindPanel();
}

function label(id) {
  return { bookings: "Visits", services: "Services", hours: "Hours", studio: "Studio" }[id];
}

function panel() {
  if (tab === "services") return servicesPanel();
  if (tab === "hours") return hoursPanel();
  if (tab === "studio") return studioPanel();
  return bookingsPanel();
}

function bookingsPanel() {
  const rows = [...(state.bookings || [])].sort((a, b) => a.start - b.start);
  return `
    <div class="panel" style="overflow-x:auto">
      <table>
        <thead><tr><th>When</th><th>Service</th><th>Client</th><th>Status</th><th>Test amount</th><th></th></tr></thead>
        <tbody>
          ${rows.map((booking) => `<tr>
            <td>${esc(formatWhen(booking.start, state.tenant.timezone))}</td>
            <td>${esc(booking.serviceName)}</td>
            <td>${esc(booking.name)}<br><span class="muted">${esc(booking.email)}</span></td>
            <td>${esc(booking.status)}</td>
            <td>${esc(formatMoney(booking.chargeCents, booking.currency, true))}</td>
            <td>
              ${booking.status === "awaiting_approval" ? `<button class="btn" type="button" data-status="confirmed" data-id="${esc(booking.id)}">Confirm</button>` : ""}
              <button class="btn ghost" type="button" data-status="cancelled" data-id="${esc(booking.id)}">Cancel</button>
              <button class="btn ghost" type="button" data-status="no_show" data-id="${esc(booking.id)}">No-show</button>
            </td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
    <h2 style="margin:18px 0 8px">Book for a client</h2>
    <form id="host" class="panel stack">
      <div class="field"><label for="hs">Service</label><select id="hs" name="serviceId">${(state.services || []).map((service) => `<option value="${esc(service.id)}">${esc(service.name)}</option>`).join("")}</select></div>
      <div class="field"><label for="ht">Start</label><input id="ht" name="start" type="datetime-local" required></div>
      <div class="field"><label for="hn">Name</label><input id="hn" name="name" required></div>
      <div class="field"><label for="he">Email</label><input id="he" name="email" type="email" required></div>
      <button class="btn primary" type="submit">Save visit</button>
    </form>
    <h2 style="margin:18px 0 8px">Why a day looks closed</h2>
    <form id="why" class="row">
      <select name="serviceId">${(state.services || []).map((service) => `<option value="${esc(service.id)}">${esc(service.name)}</option>`).join("")}</select>
      <input name="date" type="date" required>
      <button class="btn" type="submit">Check</button>
    </form>
    <div id="whyout"></div>`;
}

function servicesPanel() {
  const rows = [...(state.services || [])].sort((a, b) => (a.sort || 0) - (b.sort || 0));
  return `
    <div class="stack">
      ${rows.map((service) => `<article class="panel row" style="justify-content:space-between">
        <div><strong>${esc(service.name)}</strong><br><span class="muted">${esc(service.durationMin)} min · ${service.active === false ? "hidden" : "on the menu"}${service.unlisted ? " · unlisted" : ""} · ${esc(formatMoney(service.amountCents, "USD", true))}</span></div>
        <div class="row">
          <button class="btn" type="button" data-edit="${esc(service.id)}">Edit</button>
          <button class="btn ghost" type="button" data-clone="${esc(service.id)}">Clone</button>
          <button class="btn ghost" type="button" data-off="${esc(service.id)}">Disable</button>
        </div>
      </article>`).join("")}
      <button class="btn primary" type="button" id="new">New service</button>
      <div id="editor">${editing ? editor(editing) : ""}</div>
    </div>`;
}

function editor(service) {
  const questions = (service.questions || []).map((question, index) => `
    <div class="row">
      <input name="qlabel" value="${esc(question.label || "")}" aria-label="Question ${index + 1}">
      <select name="qtype" aria-label="Type ${index + 1}">
        ${["short", "long", "single", "multi", "dropdown", "date", "phone", "photo"].map((type) => `<option ${question.type === type ? "selected" : ""}>${type}</option>`).join("")}
      </select>
      <label class="check"><input type="checkbox" name="qreq" ${question.required ? "checked" : ""}> Required</label>
    </div>`).join("");
  return `
    <form id="svc" class="panel stack">
      <input type="hidden" name="id" value="${esc(service.id || "")}">
      <div class="field"><label for="n">Name</label><input id="n" name="name" required value="${esc(service.name || "")}"></div>
      <div class="field"><label for="d">Description</label><textarea id="d" name="description">${esc(service.description || "")}</textarea></div>
      <div class="row">
        <div class="field"><label for="dur">Minutes</label><input id="dur" name="durationMin" type="number" min="10" value="${esc(service.durationMin || 60)}"></div>
        <div class="field"><label for="cents">Price in cents</label><input id="cents" name="amountCents" type="number" min="0" value="${esc(service.amountCents || 0)}"></div>
      </div>
      <p class="muted">Preview for you only: ${esc(formatMoney(service.amountCents || 0, "USD", true))}. Public pages stay blank until “Show prices” is on.</p>
      <div class="row">
        <div class="field"><label for="bb">Buffer before</label><input id="bb" name="bufferBeforeMin" type="number" min="0" value="${esc(service.bufferBeforeMin || 0)}"></div>
        <div class="field"><label for="ba">Buffer after</label><input id="ba" name="bufferAfterMin" type="number" min="0" value="${esc(service.bufferAfterMin || 0)}"></div>
      </div>
      <div class="row">
        <div class="field"><label for="notice">Notice in minutes</label><input id="notice" name="minNoticeMin" type="number" min="0" value="${esc(service.minNoticeMin || 120)}"></div>
        <div class="field"><label for="ahead">Days ahead</label><input id="ahead" name="maxDaysAhead" type="number" min="1" value="${esc(service.maxDaysAhead || 45)}"></div>
        <div class="field"><label for="step">Start every N minutes</label><input id="step" name="slotIntervalMin" type="number" min="15" value="${esc(service.slotIntervalMin || 15)}"></div>
      </div>
      <div class="row">
        <div class="field"><label for="cap">Seats</label><input id="cap" name="capacity" type="number" min="1" value="${esc(service.capacity || 1)}"></div>
        <div class="field"><label for="cut">Cancel cutoff hours</label><input id="cut" name="cancelCutoffHours" type="number" min="0" value="${esc(service.cancelCutoffHours || 24)}"></div>
        <div class="field"><label for="rcut">Move cutoff hours</label><input id="rcut" name="rescheduleCutoffHours" type="number" min="0" value="${esc(service.rescheduleCutoffHours || 24)}"></div>
      </div>
      <div class="row">
        <div class="field"><label for="daycap">Cap each day</label><input id="daycap" name="day" type="number" min="0" value="${esc((service.limits && service.limits.day) || 0)}"></div>
        <div class="field"><label for="weekcap">Cap each week</label><input id="weekcap" name="week" type="number" min="0" value="${esc((service.limits && service.limits.week) || 0)}"></div>
        <div class="field"><label for="monthcap">Cap each month</label><input id="monthcap" name="month" type="number" min="0" value="${esc((service.limits && service.limits.month) || 0)}"></div>
      </div>
      <label class="check"><input type="checkbox" name="active" ${service.active === false ? "" : "checked"}> On the menu</label>
      <label class="check"><input type="checkbox" name="unlisted" ${service.unlisted ? "checked" : ""}> Unlisted, direct link only</label>
      <label class="check"><input type="checkbox" name="requiresApproval" ${service.requiresApproval ? "checked" : ""}> Wait for your confirmation</label>
      <label class="check"><input type="checkbox" name="allowGuests" ${service.allowGuests ? "checked" : ""}> Allow extra guests</label>
      <label class="check"><input type="checkbox" name="onePerEmail" ${service.onePerEmail ? "checked" : ""}> One visit per email</label>
      <label class="check"><input type="checkbox" name="allowClientCancel" ${service.allowClientCancel === false ? "" : "checked"}> Clients can cancel online</label>
      <div class="field"><label for="fee">Late-cancel fee in cents (test mode)</label><input id="fee" name="cancelFeeCents" type="number" min="0" value="${esc(service.cancelFeeCents || 0)}"></div>
      <div class="field"><label for="noshow">No-show fee in cents (test mode)</label><input id="noshow" name="noShowFeeCents" type="number" min="0" value="${esc(service.noShowFeeCents || 0)}"></div>
      <div class="field"><label for="deposit">Deposit in cents, or 0 for the full test amount</label><input id="deposit" name="depositCents" type="number" min="0" value="${esc(service.depositCents || 0)}"></div>
      <div class="field"><label for="look">Hide about 1 open time in N (0 off, 3 / 5 / 10)</label><input id="look" name="lookBusy" type="number" min="0" value="${esc(service.lookBusy || 0)}"></div>
      <div class="field"><label for="assign">Assignment</label><select id="assign" name="assignment"><option ${service.assignment !== "round_robin" && service.assignment !== "collective" ? "selected" : ""}>solo</option><option ${service.assignment === "round_robin" ? "selected" : ""}>round_robin</option><option ${service.assignment === "collective" ? "selected" : ""}>collective</option></select></div>
      <h3>Questions</h3>
      <div id="qs" class="stack">${questions}</div>
      <button class="btn ghost" type="button" id="addq">Add question</button>
      <button class="btn primary" type="submit">Save service</button>
    </form>`;
}

function hoursPanel() {
  const schedule = state.tenant.schedule || { mode: "days", days: {}, overrides: [] };
  const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return `
    <form id="hours" class="panel stack">
      ${days.map((day) => {
        const windows = ((schedule.days || {})[day] || []).map((window) => `${window.start}-${window.end}`).join(", ");
        return `<div class="field"><label for="h-${day}">${day}</label><input id="h-${day}" name="${day}" value="${esc(windows)}" placeholder="09:00-13:00, 14:00-18:00"></div>`;
      }).join("")}
      <div class="field"><label for="off">Time off date</label><input id="off" name="off" type="date"></div>
      <div class="field"><label for="extra">Extra hours date and window</label><input id="extra" name="extra" placeholder="2026-12-20 16:00-19:00"></div>
      <button class="btn primary" type="submit">Save hours</button>
    </form>
    <ul>${(schedule.overrides || []).map((item) => `<li>${esc(item.date)} · ${esc(item.kind)}</li>`).join("")}</ul>`;
}

function studioPanel() {
  const origin = location.origin;
  const inline = `<div class="suite-book-inline" data-path="/book/${slug}"></div>\n<script src="${origin}/booking/embed.js" async></script>`;
  const popup = `<button type="button" data-suite-book-popup="/book/${slug}">Book now</button>\n<script src="${origin}/booking/embed.js" async></script>`;
  return `
    <div class="stack">
      <form id="settings" class="panel stack">
        <label class="check"><input type="checkbox" name="showPrices" ${state.tenant.showPrices ? "checked" : ""}> Show prices on the public page</label>
        <div class="field"><label for="tz">Studio timezone</label><input id="tz" name="timezone" value="${esc(state.tenant.timezone)}"></div>
        <div class="field"><label for="bio">Bio</label><textarea id="bio" name="bio">${esc(state.tenant.bio || "")}</textarea></div>
        <div class="field"><label for="accent">Accent color</label><input id="accent" name="accent" value="${esc((state.tenant.theme && state.tenant.theme.accent) || "#5D1A3A")}"></div>
        <div class="field"><label for="lang">Booking page language (en or es, other codes fall back to English)</label><input id="lang" name="language" value="${esc(state.tenant.language || "en")}"></div>
        <div class="field"><label for="tax">Sales tax basis points (0 off). Not shown on the public page.</label><input id="tax" name="taxRateBps" type="number" min="0" value="${esc(state.tenant.taxRateBps || 0)}"></div>
        <button class="btn primary" type="submit">Save studio</button>
      </form>
      <section class="panel">
        <h2>Book now embed</h2>
        <p>Inline</p>
        <pre id="inline">${esc(inline)}</pre>
        <p>Popup button</p>
        <pre id="popup">${esc(popup)}</pre>
        <p>Direct link: <a href="/book/${esc(slug)}">${esc(origin)}/book/${esc(slug)}</a></p>
      </section>
      <section class="panel stack">
        <h2>Codes</h2>
        ${(state.coupons || []).map((coupon) => `<p><strong>${esc(coupon.code)}</strong> · ${esc(coupon.kind)} · used ${esc(coupon.used || 0)}</p>`).join("")}
        <form id="coupon" class="row">
          <input name="code" placeholder="Code" required aria-label="Code">
          <select name="kind" aria-label="Kind"><option>free</option><option>percent</option><option>amount</option></select>
          <input name="percent" type="number" min="0" placeholder="Percent" aria-label="Percent">
          <input name="amountCents" type="number" min="0" placeholder="Cents off" aria-label="Cents off">
          <button class="btn" type="submit">Add code</button>
        </form>
      </section>
      <section class="panel stack">
        <h2>Clients</h2>
        ${(state.contacts || []).map((contact) => `<div class="row" style="justify-content:space-between"><span>${esc(contact.name)} · ${esc(contact.email)}</span><button class="btn ghost" type="button" data-block="${esc(contact.email)}">Block</button></div>`).join("") || "<p>No clients yet.</p>"}
        <button class="btn" type="button" id="csv">Download visits CSV</button>
        <form id="erase" class="row"><input name="email" type="email" placeholder="Email to erase" aria-label="Email to erase" required><button class="btn ghost" type="submit">Erase guest</button></form>
      </section>
      <section class="panel stack">
        <h2>Reminders and calendars</h2>
        <p>Email, text, Google, and Outlook run in stub mode until the keys in the setup notes are saved on the Pages project. Nothing here sends a live charge.</p>
        <p>Google: ${esc(state.tenant.calendar && state.tenant.calendar.google || "stub")} · Outlook: ${esc(state.tenant.calendar && state.tenant.calendar.outlook || "stub")}</p>
        <p><a href="/api/booking/oauth/google/start?slug=${esc(slug)}">Connect Google Calendar</a> · <a href="/api/booking/oauth/outlook/start?slug=${esc(slug)}">Connect Outlook</a></p>
        <p class="muted">Connect stays on the stub until the calendar app keys from the setup notes are saved on the Pages project.</p>
        <button class="btn" type="button" id="remind">Run reminder check</button>
        <form id="busy" class="row">
          <input name="start" type="datetime-local" aria-label="Busy start" required>
          <input name="end" type="datetime-local" aria-label="Busy end" required>
          <button class="btn" type="submit">Block personal time</button>
        </form>
        ${(state.busy || []).map((item) => `<p>${esc(item.title || "Busy")} <button class="btn ghost" type="button" data-busy="${esc(item.id)}">Remove</button></p>`).join("")}
      </section>
      <section class="panel stack">
        <h2>Private link</h2>
        <form id="once" class="row">
          <select name="serviceId">${(state.services || []).map((service) => `<option value="${esc(service.id)}">${esc(service.name)}</option>`).join("")}</select>
          <button class="btn" type="submit">Create one-time link</button>
        </form>
        <div id="onceout"></div>
        <p>API demo token (not a production secret): <code>${esc(state.tenant.apiToken || "")}</code></p>
      </section>
      <section class="panel">
        <h2>Waiting and notes</h2>
        <ul>${(state.waitlist || []).map((item) => `<li>${esc(item.name)} · ${esc(item.email)}</li>`).join("") || "<li>Nobody is waiting.</li>"}</ul>
        <ul>${(state.reviews || []).map((item) => `<li>${esc(item.name)} · ${esc(item.stars)} · ${esc(item.text || "")}</li>`).join("")}</ul>
      </section>
      <button class="btn ghost" type="button" id="reset">Reset demo data on this browser</button>
    </div>`;
}

function bindPanel() {
  app.querySelectorAll("[data-status]").forEach((button) => {
    button.addEventListener("click", () => act("setStatus", { id: button.getAttribute("data-id"), status: button.getAttribute("data-status") }));
  });
  const host = document.querySelector("#host");
  if (host) host.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(host);
    const start = new Date(data.get("start")).getTime();
    act("hostBook", { serviceId: data.get("serviceId"), start, name: data.get("name"), email: data.get("email") });
  });
  const why = document.querySelector("#why");
  if (why) why.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(why);
    const service = findService(state, data.get("serviceId"));
    const info = explainDate(state, service, data.get("date"), Date.now());
    document.querySelector("#whyout").innerHTML = `<p>${info.reasons.map(esc).join(" ")} Open times that day: ${info.open}.</p>`;
  });
  app.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => {
      editing = findService(state, button.getAttribute("data-edit"));
      render();
    });
  });
  app.querySelectorAll("[data-clone]").forEach((button) => button.addEventListener("click", () => act("cloneService", { id: button.getAttribute("data-clone") })));
  app.querySelectorAll("[data-off]").forEach((button) => button.addEventListener("click", () => act("deleteService", { id: button.getAttribute("data-off") })));
  const newer = document.querySelector("#new");
  if (newer) newer.addEventListener("click", () => { editing = { name: "New service", durationMin: 60, amountCents: 0, active: true, questions: [] }; render(); });
  const addq = document.querySelector("#addq");
  if (addq) addq.addEventListener("click", () => {
    document.querySelector("#qs").insertAdjacentHTML("beforeend", `<div class="row"><input name="qlabel" aria-label="Question"><select name="qtype"><option>short</option><option>long</option><option>single</option><option>photo</option><option>phone</option></select><label class="check"><input type="checkbox" name="qreq"> Required</label></div>`);
  });
  const svc = document.querySelector("#svc");
  if (svc) svc.addEventListener("submit", (event) => saveService(event));
  const hours = document.querySelector("#hours");
  if (hours) hours.addEventListener("submit", (event) => saveHours(event));
  const settings = document.querySelector("#settings");
  if (settings) settings.addEventListener("submit", (event) => saveSettings(event));
  const coupon = document.querySelector("#coupon");
  if (coupon) coupon.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(coupon);
    act("upsertCoupon", { coupon: { code: data.get("code"), kind: data.get("kind"), percent: Number(data.get("percent") || 0), amountCents: Number(data.get("amountCents") || 0), active: true } });
  });
  app.querySelectorAll("[data-block]").forEach((button) => button.addEventListener("click", () => act("blockEmail", { email: button.getAttribute("data-block") })));
  const csv = document.querySelector("#csv");
  if (csv) csv.addEventListener("click", () => {
    const blob = new Blob([bookingsCsv(state)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}-visits.csv`;
    link.click();
    URL.revokeObjectURL(url);
  });
  const erase = document.querySelector("#erase");
  if (erase) erase.addEventListener("submit", (event) => {
    event.preventDefault();
    act("erase", { email: new FormData(erase).get("email") });
  });
  const remind = document.querySelector("#remind");
  if (remind) remind.addEventListener("click", () => act("runReminders", {}));
  const busy = document.querySelector("#busy");
  if (busy) busy.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(busy);
    act("addBusy", { start: new Date(data.get("start")).getTime(), end: new Date(data.get("end")).getTime(), title: "Personal hold" });
  });
  app.querySelectorAll("[data-busy]").forEach((button) => button.addEventListener("click", () => act("removeBusy", { id: button.getAttribute("data-busy") })));
  const once = document.querySelector("#once");
  if (once) once.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(once);
    const result = await act("createOnceLink", { serviceId: data.get("serviceId") }, true);
    if (result && result.ok && result.path) {
      const box = document.querySelector("#onceout");
      if (box) box.textContent = `${location.origin}${result.path}`;
    }
  });
  const reset = document.querySelector("#reset");
  if (reset) reset.addEventListener("click", () => {
    clearLocal(slug);
    location.reload();
  });
}

async function act(op, payload, silent) {
  const result = await commit(slug, op, payload, { role: "owner", accessCode: code, state });
  if (!result.ok) {
    message = result.message || "That change did not save.";
    render();
    return result;
  }
  state = result.state || state;
  message = silent ? "" : "Saved.";
  if (op === "runReminders") {
    const count = (result.deliveries || result.effects || []).length;
    message = count ? `Reminder check queued ${count} message${count === 1 ? "" : "s"} in test mode.` : "No reminders are due.";
  }
  if (!silent) render();
  return result;
}

function saveService(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const labels = data.getAll("qlabel");
  const types = data.getAll("qtype");
  const reqs = [...form.querySelectorAll('input[name="qreq"]')].map((input) => input.checked);
  const previous = (editing && editing.questions) || [];
  const questions = labels.map((label, index) => ({
    id: (previous[index] && previous[index].id) || `q_${index}_${cleanSlug(label).slice(0, 12)}`,
    label,
    type: types[index] || "short",
    required: !!reqs[index],
    options: (previous[index] && previous[index].options) || (types[index] === "single" ? ["Yes", "No"] : []),
  })).filter((question) => String(question.label).trim());
  const service = {
    id: data.get("id") || undefined,
    name: data.get("name"),
    description: data.get("description"),
    durationMin: Number(data.get("durationMin")),
    amountCents: Number(data.get("amountCents")),
    bufferBeforeMin: Number(data.get("bufferBeforeMin")),
    bufferAfterMin: Number(data.get("bufferAfterMin")),
    minNoticeMin: Number(data.get("minNoticeMin")),
    maxDaysAhead: Number(data.get("maxDaysAhead")),
    slotIntervalMin: Number(data.get("slotIntervalMin")),
    capacity: Number(data.get("capacity")),
    cancelCutoffHours: Number(data.get("cancelCutoffHours")),
    rescheduleCutoffHours: Number(data.get("rescheduleCutoffHours")),
    limits: { day: Number(data.get("day") || 0), week: Number(data.get("week") || 0), month: Number(data.get("month") || 0), total: 0 },
    active: data.get("active") === "on",
    unlisted: data.get("unlisted") === "on",
    requiresApproval: data.get("requiresApproval") === "on",
    allowGuests: data.get("allowGuests") === "on",
    onePerEmail: data.get("onePerEmail") === "on",
    allowClientCancel: data.get("allowClientCancel") === "on",
    allowClientReschedule: true,
    cancelFeeCents: Number(data.get("cancelFeeCents") || 0),
    noShowFeeCents: Number(data.get("noShowFeeCents") || 0),
    depositCents: Number(data.get("depositCents") || 0),
    lookBusy: Number(data.get("lookBusy") || 0),
    assignment: data.get("assignment"),
    questions,
  };
  editing = null;
  act("upsertService", { service });
}

function saveHours(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const days = {};
  for (const day of ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]) {
    days[day] = String(data.get(day) || "").split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
      const [start, end] = part.split("-");
      return { start: (start || "").trim(), end: (end || "").trim() };
    }).filter((window) => window.start && window.end);
  }
  const schedule = { mode: "days", days, overrides: [...((state.tenant.schedule && state.tenant.schedule.overrides) || [])] };
  if (data.get("off")) schedule.overrides.push({ date: data.get("off"), kind: "off", windows: [] });
  const extra = String(data.get("extra") || "");
  const match = extra.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})-(\d{2}:\d{2})$/);
  if (match) schedule.overrides.push({ date: match[1], kind: "extra", windows: [{ start: match[2], end: match[3] }] });
  act("setSchedule", { schedule });
}

function saveSettings(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  act("setTenant", {
    tenant: {
      showPrices: data.get("showPrices") === "on",
      timezone: data.get("timezone"),
      bio: data.get("bio"),
      language: data.get("language"),
      taxRateBps: Number(data.get("taxRateBps") || 0),
      theme: { ...(state.tenant.theme || {}), accent: data.get("accent") },
    },
  });
}
