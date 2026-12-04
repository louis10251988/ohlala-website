import { formatWhen } from "./time.js";
import { formatMoney } from "./money.js";

function fill(template, vars) {
  return String(template || "").replace(/\{(\w+)\}/g, (_, key) => (vars[key] == null ? "" : String(vars[key])));
}

export function bookAgainPath(state, booking) {
  const service = (state.services || []).find((item) => item.id === booking.serviceId);
  const slug = state.tenant && state.tenant.slug;
  if (!slug || !service || !service.slug) return "";
  return `/book/${slug}?service=${service.slug}`;
}

export function visitVars(state, booking) {
  const zone = booking.timezone || state.tenant.timezone;
  return {
    client: booking.name,
    service: booking.serviceName,
    stylist: state.tenant.name,
    business: state.tenant.business || state.tenant.name,
    time: formatWhen(booking.start, zone),
    address: booking.location || state.tenant.address || "",
    manage: booking.manageUrl || "",
    bookAgain: bookAgainPath(state, booking),
  };
}

export function confirmationEmail(state, booking) {
  const vars = visitVars(state, booking);
  const service = (state.services || []).find((item) => item.id === booking.serviceId);
  const custom = service && service.templates && service.templates.confirmBody;
  const subject = fill(
    (service && service.templates && service.templates.confirmSubject) || "Your visit with {stylist} is booked",
    vars,
  );
  const priceLine = state.tenant.showPrices && booking.chargeCents
    ? `Test payment recorded: ${formatMoney(booking.chargeCents, booking.currency, true)}.`
    : "A test payment record was stored. No live card was charged.";
  const body = custom
    ? fill(custom, vars)
    : [
      `Hi ${vars.client},`,
      "",
      `${vars.service} with ${vars.stylist} is on the book.`,
      vars.time,
      vars.address,
      booking.status === "awaiting_approval" ? "The stylist still needs to confirm this visit." : "",
      booking.chargeCents ? priceLine : "",
      vars.manage ? `Change or cancel: ${vars.manage}` : "",
      vars.bookAgain ? `Book again: ${vars.bookAgain}` : "",
    ].filter(Boolean).join("\n");
  return {
    type: "email",
    to: booking.email,
    cc: state.tenant.ccEmails || [],
    replyTo: state.tenant.replyTo || state.tenant.email || "",
    subject,
    text: body,
    kind: "confirmation",
  };
}

export function hostEmail(state, booking) {
  const vars = visitVars(state, booking);
  return {
    type: "email",
    to: state.tenant.email,
    subject: `New booking: ${vars.service}`,
    text: `${vars.client} booked ${vars.service} for ${vars.time}.`,
    kind: "host",
  };
}

export function changeEmail(state, booking, kind) {
  const vars = visitVars(state, booking);
  const subject = kind === "cancel" ? `Cancelled: ${vars.service}` : `Updated: ${vars.service}`;
  const line = kind === "cancel"
    ? `${vars.service} on ${vars.time} was cancelled.`
    : `${vars.service} is now ${vars.time}.`;
  return {
    type: "email",
    to: booking.email,
    cc: state.tenant.ccEmails || [],
    replyTo: state.tenant.replyTo || "",
    subject,
    text: `Hi ${vars.client},\n\n${line}\n${vars.manage || ""}`.trim(),
    kind,
  };
}

export function reminderEffect(state, booking, reminder) {
  const vars = visitVars(state, booking);
  if (reminder.channel === "sms") {
    const text = fill(reminder.template || "{service} with {stylist} is coming up: {time}. {manage}", vars).slice(0, 320);
    return { type: "sms", to: booking.phone, text, bookingId: booking.id, kind: "reminder" };
  }
  return {
    type: "email",
    to: booking.email,
    subject: fill(reminder.subject || "Reminder: {service}", vars),
    text: fill(reminder.template || `Hi {client}, this is a reminder for {service} at {time}. {manage}${vars.bookAgain ? " Book again: {bookAgain}" : ""}`, vars),
    kind: "reminder",
    bookingId: booking.id,
  };
}
