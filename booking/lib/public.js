import { activeBookings } from "./engine.js";

function serviceView(service, show) {
  const known = service.amountKnown !== false;
  const cents = known ? Number(service.amountCents) || 0 : 0;
  const deposit = Number(service.depositCents) || 0;
  const paymentRequired = known && (cents > 0 || deposit > 0);
  const view = {
    id: service.id,
    slug: service.slug,
    name: service.name,
    description: service.description || "",
    durationMin: service.durationMin,
    active: service.active !== false,
    unlisted: !!service.unlisted,
    sort: service.sort || 0,
    paymentRequired,
    depositRequired: (Number(service.depositCents) || 0) > 0,
    currency: service.currency || "USD",
    bufferBeforeMin: service.bufferBeforeMin || 0,
    bufferAfterMin: service.bufferAfterMin || 0,
    minNoticeMin: service.minNoticeMin || 0,
    maxDaysAhead: service.maxDaysAhead || 60,
    slotIntervalMin: service.slotIntervalMin || 15,
    capacity: service.capacity || 1,
    limits: service.limits || {},
    onePerEmail: !!service.onePerEmail,
    ignoreExternal: !!service.ignoreExternal,
    lookBusy: service.lookBusy || 0,
    allowGuests: !!service.allowGuests,
    requiresApproval: !!service.requiresApproval,
    cancelCutoffHours: service.cancelCutoffHours || 0,
    rescheduleCutoffHours: service.rescheduleCutoffHours || 0,
    allowClientCancel: service.allowClientCancel !== false,
    allowClientReschedule: service.allowClientReschedule !== false,
    questions: service.questions || [],
    location: service.location || null,
    schedule: service.schedule || null,
    assignment: service.assignment || "solo",
    addons: (service.addons || []).map((item) => ({
      id: item.id,
      name: item.name,
      paymentRequired: (Number(item.amountCents) || 0) > 0,
      amountCents: show ? item.amountCents : undefined,
    })),
    confirmationNote: service.confirmationNote || "",
    redirectUrl: service.redirectUrl || "",
  };
  if (show && known) {
    view.amountCents = cents;
    view.depositCents = deposit;
  }
  return view;
}

export function toPublic(state, opts = {}) {
  const show = !!(state.tenant && state.tenant.showPrices);
  const direct = opts.serviceSlug || "";
  const tenant = state.tenant || {};
  const services = (state.services || [])
    .filter((service) => service.active !== false)
    .filter((service) => !service.unlisted || service.slug === direct || service.id === direct)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map((service) => serviceView(service, show));
  return {
    tenant: {
      slug: tenant.slug,
      name: tenant.name,
      business: tenant.business || "",
      bio: tenant.bio || "",
      photo: tenant.photo || "",
      timezone: tenant.timezone || "America/New_York",
      address: tenant.address || "",
      phone: tenant.phone || "",
      email: tenant.email || "",
      showPrices: show,
      language: tenant.language || "en",
      theme: tenant.theme || {},
      schedule: tenant.schedule || null,
      paymentMode: "test",
    },
    services,
    occupancy: activeBookings(state).map((booking) => ({
      id: booking.id,
      serviceId: booking.serviceId,
      hostId: booking.hostId || "owner",
      start: booking.start,
      end: booking.end,
      status: booking.status,
      seats: booking.seats || 1,
      bufferBeforeMin: booking.bufferBeforeMin || 0,
      bufferAfterMin: booking.bufferAfterMin || 0,
    })),
    busy: state.busy || [],
    hosts: (state.hosts || []).map((host) => ({
      id: host.id,
      name: host.name,
      priority: host.priority || 1,
      schedule: host.schedule || null,
      busy: host.busy || [],
    })),
    reviews: (state.reviews || []).map((review) => ({
      id: review.id,
      serviceId: review.serviceId,
      name: review.name,
      stars: review.stars,
      text: review.text,
      reply: review.reply || "",
    })),
    polls: (state.polls || []).filter((poll) => poll.status !== "closed").map((poll) => ({
      id: poll.id,
      serviceId: poll.serviceId,
      title: poll.title,
      options: poll.options,
      votes: (poll.votes || []).length,
    })),
    packOffers: (state.packOffers || []).map((offer) => ({
      id: offer.id,
      serviceId: offer.serviceId,
      name: offer.name,
      credits: offer.credits,
      expiryDays: offer.expiryDays,
      paymentRequired: true,
      amountCents: show ? offer.amountCents : undefined,
    })),
    couponsAccepted: (state.coupons || []).some((coupon) => coupon.active !== false),
  };
}

export function publicToState(view) {
  return {
    tenant: view.tenant,
    services: (view.services || []).map((service) => ({
      ...service,
      amountCents: service.amountCents || 0,
      active: service.active !== false,
    })),
    bookings: (view.occupancy || []).map((item) => ({ ...item, status: item.status || "confirmed" })),
    busy: view.busy || [],
    hosts: view.hosts || [],
    reviews: view.reviews || [],
    polls: view.polls || [],
    packOffers: view.packOffers || [],
    coupons: view.couponsAccepted ? [{ id: "listed", code: "", active: true }] : [],
    blocks: [],
    onceLinks: [],
    packs: [],
    webhooks: [],
    notifications: [],
    contacts: [],
    waitlist: [],
  };
}

export function assertNoPublicMoney(payload) {
  const text = JSON.stringify(payload);
  if (text.includes(String.fromCharCode(36))) return false;
  if (/"amountCents"/.test(text) && payload.tenant && payload.tenant.showPrices) return true;
  if (/"amountCents"/.test(text)) return false;
  return true;
}
