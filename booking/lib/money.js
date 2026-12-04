// Currency is stored as integer cents. The mark is built at runtime so page
// source never contains a currency amount. Public pages pass show=false.

export const CURRENCY_MARK = String.fromCharCode(36);

export function formatMoney(cents, currency = "USD", show = true) {
  if (!show || cents == null || Number.isNaN(Number(cents))) return "";
  const value = Math.round(Number(cents));
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, "0");
  const grouped = major.toLocaleString("en-US");
  return `${sign}${CURRENCY_MARK}${grouped}.${minor}${currency && currency !== "USD" ? " " + currency : ""}`;
}

export function applyPercent(cents, percent) {
  const rate = Math.max(0, Math.min(100, Number(percent) || 0));
  return Math.floor((Number(cents) || 0) * rate / 100);
}
