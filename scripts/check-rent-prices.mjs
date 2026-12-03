#!/usr/bin/env node
// Fails when page source or build output contains a rent price.
//
// A hit is:
//   - a dollar sign followed by a number ($ plus digits, commas, or cents)
//   - /week, /wk, "per week", "a week", or "weekly" on the same line as a number
//   - 200, 300, 310, 400, 420, or 500 on the same line as a dollar sign or one of those week phrases
//
// Hours of operation are not prices. A number in "N days a week", "N hours a day",
// or "N hours, N days a week" does not count when that phrase has no dollar sign.
//
// "Same line" and within NEAR characters. A dollar sign that starts a ${ template is not a price.
// Week phrases match inside WEEKLY_RENT (the underscore does not hide the word).
//
// Allowlist: scripts/rent-price-allowlist.txt
// Each real entry is a repo path, or path:line, then a reason comment. No entries ship in this file.

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");
const ALLOWLIST_PATH = join(HERE, "rent-price-allowlist.txt");
const NEAR = 40;
const CHAIN = 16;
const MAX_SPAN = 80;
const SKIP_DIRS = new Set([".git", "node_modules"]);
const BINARY_EXT = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "avif", "pdf",
  "woff", "woff2", "ttf", "eot", "mp4", "webm", "zip", "gz", "br",
]);

const DOLLAR_RE = new RegExp(
  "\\$\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?",
  "g",
);
const WEEK_RE = new RegExp(
  [
    "\\/\\s*wks?\\b",
    "\\/\\s*weeks?\\b",
    "\\bper\\s+weeks?\\b",
    "\\ba\\s+weeks?\\b",
    "weekly",
  ].join("|"),
  "gi",
);
const NUMBER_RE = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
const HOURS_RE = new RegExp(
  [
    "\\b\\d+\\s+hours?\\s*,\\s*\\d+\\s+days?\\s+a\\s+weeks?\\b",
    "\\b\\d+\\s+days?\\s+a\\s+weeks?\\b",
    "\\b\\d+\\s+hours?\\s+a\\s+days?\\b",
  ].join("|"),
  "gi",
);
const WATCH = new Set(["200", "300", "310", "400", "420", "500"]);

export function loadAllowlist(filePath) {
  if (!existsSync(filePath)) return [];
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  const entries = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^(\S+)\s+#\s*(\S(?:.*\S)?)\s*$/.exec(trimmed);
    if (!match) {
      throw new Error(
        `${relative(REPO_ROOT, filePath)}:${i + 1}: allowlist entry needs a reason comment.\n` +
          "Use: path or path:line, then spaces, #, and the reason.",
      );
    }
    const token = match[1].replace(/\\/g, "/").replace(/^\.\//, "");
    const lineMatch = /^(.*):(\d+)$/.exec(token);
    const path = lineMatch && lineMatch[1] ? lineMatch[1] : token;
    const line = lineMatch && lineMatch[1] ? Number(lineMatch[2]) : null;
    if (!path || path.endsWith(":")) {
      throw new Error(`${relative(REPO_ROOT, filePath)}:${i + 1}: allowlist path is empty.`);
    }
    entries.push({ path, line, reason: match[2] });
  }
  return entries;
}

function gap(a, b) {
  if (a.end <= b.start) return b.start - a.end;
  if (b.end <= a.start) return a.start - b.end;
  return 0;
}

function isHeadingDigit(line, start, end) {
  if (end - start !== 1) return false;
  return /<\/?h$/i.test(line.slice(Math.max(0, start - 3), start));
}

function numbersIn(line) {
  const found = [];
  for (const match of line.matchAll(NUMBER_RE)) {
    const start = match.index;
    const end = start + match[0].length;
    if (isHeadingDigit(line, start, end)) continue;
    found.push({ start, end, text: match[0] });
  }
  return found;
}

function weekPhrases(line) {
  const found = [];
  for (const match of line.matchAll(WEEK_RE)) {
    if (/^weekly$/i.test(match[0])) {
      const before = match.index > 0 ? line[match.index - 1] : "";
      const after = line[match.index + match[0].length] || "";
      if (/[A-Za-z]/.test(before) || /[A-Za-z]/.test(after)) continue;
    }
    found.push({ start: match.index, end: match.index + match[0].length, text: match[0] });
  }
  return found;
}

function hoursSpans(line) {
  const found = [];
  for (const match of line.matchAll(HOURS_RE)) {
    if (match[0].includes("$")) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (found.some((span) => start < span.end && end > span.start)) continue;
    found.push({ start, end });
  }
  return found;
}

function isHoursNumber(number, hours) {
  return hours.some((span) => number.start >= span.start && number.end <= span.end);
}

function isHoursPhrase(phrase, hours) {
  return hours.some((span) => phrase.start >= span.start && phrase.end <= span.end);
}

function countsForPhrase(phrase, number, hours) {
  if (isHoursNumber(number, hours)) return false;
  if (/^weekly$/i.test(phrase.text)) {
    const digits = number.text.replace(/[^\d]/g, "");
    if (digits.length < 2) return false;
  }
  return true;
}

function currencyDollars(line) {
  const found = [];
  for (let i = 0; i < line.length; i++) {
    if (line[i] !== "$" || line[i + 1] === "{") continue;
    found.push(i);
  }
  return found;
}

function tightSpan(anchor, extras) {
  const sorted = [...extras].sort((a, b) => gap(anchor, a) - gap(anchor, b));
  let start = anchor.start;
  let end = anchor.end;
  for (const extra of sorted) {
    const distance = gap({ start, end }, extra);
    if (distance > CHAIN) continue;
    const nextStart = Math.min(start, extra.start);
    const nextEnd = Math.max(end, extra.end);
    if (nextEnd - nextStart > MAX_SPAN) continue;
    start = nextStart;
    end = nextEnd;
  }
  return { start, end };
}

export function findRentPrices(text) {
  const hits = [];
  const lines = String(text).split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const spans = [];
    const numbers = numbersIn(line);
    const phrases = weekPhrases(line);
    const hours = hoursSpans(line);
    const pricePhrases = phrases.filter((phrase) => !isHoursPhrase(phrase, hours));

    for (const match of line.matchAll(DOLLAR_RE)) {
      const span = { start: match.index, end: match.index + match[0].length };
      const phrase = pricePhrases.find((item) => gap(span, item) <= 8);
      if (phrase) {
        span.start = Math.min(span.start, phrase.start);
        span.end = Math.max(span.end, phrase.end);
      }
      spans.push(span);
    }

    for (const phrase of pricePhrases) {
      const near = numbers.filter((item) => gap(phrase, item) <= NEAR && countsForPhrase(phrase, item, hours));
      if (!near.length) continue;
      const span = tightSpan(phrase, near);
      const coversNumber = near.some((item) => item.start < span.end && item.end > span.start);
      if (!coversNumber) continue;
      spans.push(span);
    }

    for (const number of numbers) {
      const bare = number.text.replace(/,/g, "").replace(/\.\d+$/, "");
      if (!WATCH.has(bare)) continue;
      const dollars = currencyDollars(line).map((start) => ({ start, end: start + 1 }));
      const triggers = [...dollars, ...pricePhrases].filter((item) => gap(number, item) <= NEAR);
      if (!triggers.length) continue;
      spans.push(tightSpan(number, triggers));
    }

    const merged = mergeSpans(spans);
    for (const span of merged) {
      hits.push({
        line: index + 1,
        column: span.start + 1,
        text: line.slice(span.start, span.end).trim(),
      });
    }
  }
  return hits;
}

function mergeSpans(spans) {
  const ordered = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const span of ordered) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end + 1) {
      last.end = Math.max(last.end, span.end);
      continue;
    }
    merged.push({ start: span.start, end: span.end });
  }
  return merged;
}

function isBinary(filePath) {
  const ext = filePath.includes(".") ? filePath.split(".").pop().toLowerCase() : "";
  if (BINARY_EXT.has(ext)) return true;
  const fd = readFileSync(filePath);
  return fd.subarray(0, 8000).includes(0);
}

function walk(dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name), files);
      continue;
    }
    if (!entry.isFile()) continue;
    files.push(join(dir, entry.name));
  }
}

export function isSuppressed(entries, file, line) {
  return entries.some((entry) => entry.path === file && (entry.line === null || entry.line === line));
}

function scanRoots(roots, entries) {
  const seen = new Set();
  const files = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const info = statSync(root);
    if (info.isFile()) files.push(root);
    else walk(root, files);
  }
  const findings = [];
  let scanned = 0;
  for (const filePath of files) {
    let real = filePath;
    try {
      real = resolve(filePath);
    } catch {
      continue;
    }
    if (seen.has(real)) continue;
    seen.add(real);
    if (isBinary(filePath)) continue;
    scanned += 1;
    const rel = relative(REPO_ROOT, filePath).split("\\").join("/");
    let text;
    try {
      text = readFileSync(filePath, "utf8");
    } catch {
      continue;
    }
    for (const hit of findRentPrices(text)) {
      if (isSuppressed(entries, rel, hit.line)) continue;
      findings.push({ file: rel, ...hit });
    }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
  return { findings, scanned };
}

function main() {
  let entries;
  try {
    entries = loadAllowlist(ALLOWLIST_PATH);
  } catch (error) {
    console.error("RENT PRICE CHECK FAILED");
    console.error(error.message);
    process.exit(1);
  }

  const extras = process.argv.slice(2).filter((arg) => !arg.startsWith("-")).map((arg) => resolve(arg));
  const missing = extras.filter((dir) => !existsSync(dir));
  const roots = [REPO_ROOT, ...extras];
  const { findings, scanned } = scanRoots(roots, entries);
  const allowlistLabel = relative(REPO_ROOT, ALLOWLIST_PATH).split("\\").join("/");

  if (!findings.length) {
    console.log(`Rent price check passed. Scanned ${scanned} files. Allowlist entries: ${entries.length}.`);
    if (missing.length) {
      console.log(`No build output at: ${missing.map((dir) => relative(REPO_ROOT, dir)).join(", ")}.`);
    }
    process.exit(0);
  }

  console.error("RENT PRICE CHECK FAILED");
  console.error("");
  console.error(`${findings.length} rent-price match${findings.length === 1 ? "" : "es"}.`);
  console.error("Each line is file:line: matched text.");
  console.error("");
  for (const hit of findings) {
    console.error(`${hit.file}:${hit.line}: ${hit.text}`);
  }
  console.error("");
  if (missing.length) {
    console.error(`No build output at: ${missing.map((dir) => relative(REPO_ROOT, dir)).join(", ")}.`);
  }
  console.error(`Scanned ${scanned} files. Allowlist entries: ${entries.length} (${allowlistLabel}).`);
  console.error("No match is ignored unless that file adds a path and a reason comment:");
  console.error("  path/to/file.html:12  # reason this is not a rent price");
  process.exit(1);
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
