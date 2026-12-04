import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const port = 8771;
const slugs = ["cultural-hair-care", "petal-nail-studio", "marigold-lash"];
const widths = [1440, 1024];

function chromePath() {
  const named = [process.env.CHROME_PATH, process.env.CHROME_BIN].filter(Boolean);
  const known = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  for (const path of [...named, ...known]) {
    if (existsSync(path)) return path;
  }
  const found = spawnSync("bash", ["-lc", "command -v chrome || command -v google-chrome || command -v chromium || true"], { encoding: "utf8" });
  const path = (found.stdout || "").trim().split("\n").pop();
  if (path) return path;
  throw new Error("Chrome was not found. Set CHROME_PATH.");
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
        ws.send(JSON.stringify({ id: messageId, method, params }));
        return new Promise((res, rej) => pending.set(messageId, { res, rej }));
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
      const tab = await (await fetch(`http://127.0.0.1:9349/json/new?${encodeURIComponent(url)}`, { method: "PUT" })).json();
      const cdp = await connect(tab.webSocketDebuggerUrl);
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
      await fetch(`http://127.0.0.1:9349/json/close/${tab.id}`);
    }
  }
  return failures;
}

const browserBin = chromePath();
const browser = spawn(browserBin, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars",
  "--remote-debugging-port=9349", "--user-data-dir=/tmp/chrome-desktop-book",
], { stdio: ["ignore", "ignore", "pipe"] });
let chromeError = "";
browser.on("error", (err) => { chromeError = err.message; });
browser.stderr.on("data", (chunk) => { chromeError = `${chromeError}${chunk}`.slice(-500); });
const server = startServer();
try {
  await waitServer();
  let chromeReady = false;
  for (let i = 0; i < 40; i += 1) {
    try {
      if ((await fetch("http://127.0.0.1:9349/json/version")).ok) {
        chromeReady = true;
        break;
      }
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!chromeReady) throw new Error(`Chrome did not open (${browserBin}). ${chromeError}`);
  const failures = await check(browser);
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("desktop book check: one Book Now at 1440 and 1024");
} finally {
  browser.kill("SIGKILL");
  server.kill("SIGKILL");
}
