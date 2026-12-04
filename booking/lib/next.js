import { findService, generateSlots } from "./engine.js";
import { formatDay, formatTime } from "./time.js";

export function nextOpenings(state, serviceId, now = Date.now(), limit = 3) {
  const service = findService(state, serviceId);
  if (!service || service.active === false) return [];
  const zone = (state.tenant && state.tenant.timezone) || "America/New_York";
  return generateSlots(state, service, now).slice(0, limit).map((slot) => ({
    start: slot.start,
    label: `${formatDay(slot.dateKey, zone)} ${formatTime(slot.start, zone)}`,
  }));
}
