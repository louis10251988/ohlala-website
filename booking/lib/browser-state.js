const keyFor = (slug) => `suite-book:${slug}`;

export function readLocal(slug) {
  try {
    const raw = localStorage.getItem(keyFor(slug));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeLocal(slug, state) {
  localStorage.setItem(keyFor(slug), JSON.stringify(state));
}

export function clearLocal(slug) {
  localStorage.removeItem(keyFor(slug));
}

export function readCode(slug) {
  try {
    return sessionStorage.getItem(`suite-book-code:${slug}`) || "";
  } catch {
    return "";
  }
}

export function writeCode(slug, code) {
  sessionStorage.setItem(`suite-book-code:${slug}`, code);
}

export function rememberBooking(booking) {
  try {
    sessionStorage.setItem("suite-book-last", JSON.stringify(booking));
  } catch {
    /* ignore quota */
  }
}

export function recallBooking(id) {
  try {
    const raw = sessionStorage.getItem("suite-book-last");
    if (!raw) return null;
    const booking = JSON.parse(raw);
    return booking && booking.id === id ? booking : null;
  } catch {
    return null;
  }
}
