import { loadProfiles } from "./pros-data.js";

export const STATIC_URLS = [
  ["https://ohlalasalonstudio.com/", "weekly", "1.0"],
  ["https://ohlalasalonstudio.com/launch-package", "monthly", "0.8"],
  ["https://ohlalasalonstudio.com/why-us", "monthly", "0.7"],
  ["https://ohlalasalonstudio.com/suites", "monthly", "0.6"],
  ["https://ohlalasalonstudio.com/faq", "monthly", "0.5"],
  ["https://ohlalasalonstudio.com/earnings", "monthly", "0.5"],
  ["https://ohlalasalonstudio.com/locations", "weekly", "0.8"],
  ["https://ohlalasalonstudio.com/locations/summerville", "weekly", "0.7"],
  ["https://ohlalasalonstudio.com/services", "monthly", "0.4"],
];

export async function approvedProfiles(env) {
  try {
    const rows = await loadProfiles(env || {}, "");
    return Array.isArray(rows) ? rows.filter((pro) => pro && pro.profilePath && pro.consentApproved && !pro.isSample) : [];
  } catch (err) {
    console.error("Approved profile index failed", err && err.message);
    return [];
  }
}
