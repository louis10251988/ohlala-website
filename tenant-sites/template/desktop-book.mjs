import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const port = 8771;
const slugs = ["cultural-hair-care", "petal-nail-studio", "marigold-lash"];
const widths = [1440, 1024];

function chromeCandidates() {
  const listed = [];
  const push = (path) => {
    if (path && existsSync(path) && !listed.includes(path)) listed.push(path);
  };
  push(process.env.CHROME_PATH);
  push(process.env.CHROME_BIN);
  const found = spawnSync("bash", ["-lc", "command -v chrome || true"], { encoding: "utf8" });
  push((found.stdout || "").trim());
  for (const path of ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) push(path);
  if (!listed.length) throw new Error("Chrome was not found. Set CHROME_PATH.");
  return listed;
}

async function debuggerWorks() {
  try {
    const res = await fetch("http://127.0.0.1:9349/json/new?about:blank", { method: "PUT", signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
    const tab = await res.json();
    await fetch(`http://127.0.0.1:9349/json/close/${tab.id}`, { signal: AbortSignal.timeout(2000) });
    return Boolean(tab.webSocketDebuggerUrl);
  } catch {
    return false;
  }
}

async function chromePortOpen() {
  try {
    return (await fetch("http://127.0.0.1:9349/json/version", { signal: AbortSignal.timeout(250) })).ok;
  } catch {
    return false;
  }
}

async function launchChrome() {
  const errors = [];
  for (const [index, bin] of chromeCandidates().entries()) {
    const child = spawn(bin, [
      "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars",
      "--remote-debugging-port=9349", `--user-data-dir=/tmp/chrome-desktop-book-${index}`,
    ], {
      env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: "" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let note = "";
    child.on("error", (err) => { note = err.message; });
    child.stderr.on("data", (chunk) => { note = `${note}${chunk}`.slice(-400); });
    for (let i = 0; i < 12; i += 1) {
      if (await chromePortOpen()) {
        if (await debuggerWorks()) return child;
        break;
      }
      if (child.exitCode != null) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    child.kill("SIGKILL");
    errors.push(`${bin}: ${note || "debugging port stayed closed"}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Chrome did not open. ${errors.join(" | ")}`);
}

function startServer() {
  return spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
    cwd: root,
    stdio: ["ignore", "ignore", "pipe"],
  });
}

async function waitServer() {
  const url = `http://127.0.0.1:${port}/tenant-preview/cultural-hair-care/`;
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Preview server did not start");
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    ws.addEventListener("open", () => resolve({
      send(method, params = {}) {
        const messageId = ++id;
        const promise = new Promise((res, rej) => pending.set(messageId, { res, rej }));
        ws.send(JSON.stringify({ id: messageId, method, params }));
        return promise;
      },
      close() { ws.close(); },
    }));
    ws.addEventListener("message", (event) => {
      const data = JSON.parse(event.data);
      if (!data.id || !pending.has(data.id)) return;
      const { res, rej } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) rej(new Error(JSON.stringify(data.error)));
      else res(data.result);
    });
    ws.addEventListener("error", () => reject(new Error("websocket failed")));
  });
}

const countScript = `(() => {
  const viewH = window.innerHeight;
  const nodes = [...document.querySelectorAll("a, button")].filter((el) => {
    if ((el.textContent || "").trim() !== "Book Now") return false;
    if (el.closest(".svc")) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    if (el.hidden || el.closest("[hidden]")) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    return rect.bottom > 0 && rect.top < viewH;
  });
  return nodes.length;
})()`;

async function check(browser) {
  const failures = [];
  for (const slug of slugs) {
    for (const width of widths) {
      const url = `http://127.0.0.1:${port}/tenant-preview/${slug}/`;
      const tab = await (await fetch(`http://127.0.0.1:9349/json/new?${encodeURIComponent(url)}`, { method: "PUT", signal: AbortSignal.timeout(8000) })).json();
      const cdp = await Promise.race([
        connect(tab.webSocketDebuggerUrl),
        new Promise((_, reject) => setTimeout(() => reject(new Error("debugger socket timed out")), 8000)),
      ]);
      await cdp.send("Page.enable");
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await cdp.send("Page.navigate", { url });
      await new Promise((r) => setTimeout(r, 700));
      const height = await cdp.send("Runtime.evaluate", {
        expression: "document.documentElement.scrollHeight",
        returnByValue: true,
      });
      const page = Number(height.result.value) || 900;
      const spots = [0, Math.max(0, Math.round(page / 2 - 450)), Math.max(0, page - 900)];
      for (const y of spots) {
        await cdp.send("Runtime.evaluate", { expression: `window.scrollTo(0, ${y})` });
        await new Promise((r) => setTimeout(r, 80));
        const count = await cdp.send("Runtime.evaluate", { expression: countScript, returnByValue: true });
        const n = Number(count.result.value);
        if (n !== 1) failures.push(`${slug} ${width}px y=${y} book-now=${n}`);
      }
      await cdp.close();
      await fetch(`http://127.0.0.1:9349/json/close/${tab.id}`, { signal: AbortSignal.timeout(4000) });
    }
  }
  return failures;
}

const server = startServer();
let browser;
try {
  await waitServer();
  browser = await launchChrome();
  const failures = await check(browser);
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("desktop book check: one Book Now at 1440 and 1024");
} finally {
  if (browser) browser.kill("SIGKILL");
  server.kill("SIGKILL");
}
