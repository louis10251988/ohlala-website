import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const baselineDir = join(dirname(fileURLToPath(import.meta.url)), "visual");
const save = process.argv.includes("--save");
const port = 8765;
const slugs = ["cultural-hair-care", "petal-nail-studio", "marigold-lash"];

function chrome() {
  return spawn("/usr/bin/google-chrome", [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    "--remote-debugging-port=9341",
    "--user-data-dir=/tmp/chrome-visual",
  ], { stdio: "ignore" });
}

async function waitJson() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch("http://127.0.0.1:9341/json/version");
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Chrome did not open");
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    ws.addEventListener("open", () => resolve({
      send(method, params = {}, sessionId) {
        const messageId = ++id;
        const payload = { id: messageId, method, params };
        if (sessionId) payload.sessionId = sessionId;
        ws.send(JSON.stringify(payload));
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

async function shoot(slug) {
  const url = `http://127.0.0.1:${port}/tenant-preview/${slug}/`;
  const tab = await (await fetch(`http://127.0.0.1:9341/json/new?${encodeURIComponent(url)}`, { method: "PUT" })).json();
  const cdp = await connect(tab.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      const fixed = Date.parse("2026-12-02T20:00:00.000Z");
      const Original = Date;
      function FixedDate(...args) {
        if (args.length === 0) return new Original(fixed);
        return new Original(...args);
      }
      FixedDate.prototype = Original.prototype;
      FixedDate.now = () => fixed;
      FixedDate.parse = Original.parse;
      FixedDate.UTC = Original.UTC;
      window.Date = FixedDate;
      const orig = window.setInterval;
      window.setInterval = function(fn, ms) {
        if (ms === 4000) return 0;
        return orig.apply(this, arguments);
      };
    })();`,
  });
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 412, height: 900, deviceScaleFactor: 1, mobile: true,
  });
  await cdp.send("Page.navigate", { url });
  await new Promise((r) => setTimeout(r, 900));
  const layout = await cdp.send("Page.getLayoutMetrics");
  const height = Math.ceil(layout.cssContentSize.height);
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: 412, height, scale: 1 },
  });
  const boxes = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.floor(r.left + window.scrollX), y: Math.floor(r.top + window.scrollY), w: Math.ceil(r.width), h: Math.ceil(r.height) };
      };
      return JSON.stringify({
        location: box(document.querySelector("#location")),
        faq: box(document.querySelector("#faq")),
        slider: box(document.querySelector(".hero .ba-track")),
        topbar: box(document.querySelector(".topbar")),
      });
    })()`,
    returnByValue: true,
  });
  await cdp.close();
  await fetch(`http://127.0.0.1:9341/json/close/${tab.id}`);
  return { png: Buffer.from(shot.data, "base64"), boxes: JSON.parse(boxes.result.value), height };
}

const browser = chrome();
try {
  await waitJson();
  mkdirSync(baselineDir, { recursive: true });
  const current = {};
  for (const slug of slugs) {
    const shot = await shoot(slug);
    current[slug] = shot;
    if (save) writeFileSync(join(baselineDir, `${slug}.png`), shot.png);
  }
  if (save) {
    const meta = {};
    for (const slug of slugs) meta[slug] = current[slug].boxes;
    writeFileSync(join(baselineDir, "boxes.json"), JSON.stringify(meta, null, 2));
    console.log("saved baselines");
    process.exit(0);
  }
  const script = `
import json, sys
from PIL import Image, ImageChops
base_dir, current_path = sys.argv[1], sys.argv[2]
current = json.load(open(current_path))
failed = 0
for slug, info in current.items():
    before = Image.open(f"{base_dir}/{slug}.png").convert("RGB")
    after = Image.open(info["file"]).convert("RGB")
    boxes = json.load(open(f"{base_dir}/boxes.json"))[slug]
    masks = []
    if boxes.get("location"):
        top = min(boxes["location"]["y"], info["boxes"]["location"]["y"] if info["boxes"].get("location") else boxes["location"]["y"])
        masks.append({"x": 0, "y": top, "w": before.width, "h": max(before.height, after.height) - top, "name": "location-through-end"})
    if slug == "cultural-hair-care" and boxes.get("slider"):
        s = boxes["slider"]
        masks.append({"x": s["x"], "y": s["y"], "w": s["w"], "h": s["h"], "name": "fer-slider"})
    w = min(before.width, after.width)
    h = max(before.height, after.height)
    bar = info["boxes"].get("topbar")
    if bar:
        masks.append({"x": 0, "y": 0, "w": w, "h": max(1, bar["y"] + bar["h"]), "name": "topbar"})
    canvas_b = Image.new("RGB", (w, h), (244, 239, 232))
    canvas_a = Image.new("RGB", (w, h), (244, 239, 232))
    canvas_b.paste(before.crop((0, 0, w, min(h, before.height))), (0, 0))
    canvas_a.paste(after.crop((0, 0, w, min(h, after.height))), (0, 0))
    diff = 0
    pb = canvas_b.load(); pa = canvas_a.load()
    def covered(x, y):
        for m in masks:
            if m["x"] <= x < m["x"] + m["w"] and m["y"] <= y < m["y"] + m["h"]:
                return True
        return False
    for y in range(h):
        for x in range(w):
            if covered(x, y):
                continue
            if pb[x, y] != pa[x, y]:
                diff += 1
    print(slug, "unmasked-diff", diff)
    for m in masks:
        print(f"  mask {m['name']} x={m['x']} y={m['y']} w={m['w']} h={m['h']}")
    if diff:
        failed = 1
print("FAIL" if failed else "PASS")
sys.exit(failed)
`;
  const payload = {};
  mkdirSync("/tmp/visual-now", { recursive: true });
  for (const slug of slugs) {
    const file = `/tmp/visual-now/${slug}.png`;
    writeFileSync(file, current[slug].png);
    payload[slug] = { file, boxes: current[slug].boxes };
  }
  writeFileSync("/tmp/visual-now/current.json", JSON.stringify(payload));
  writeFileSync("/tmp/visual-diff.py", script);
  const py = spawn("python3", ["/tmp/visual-diff.py", baselineDir, "/tmp/visual-now/current.json"], { stdio: "inherit" });
  const code = await new Promise((resolve) => py.on("exit", resolve));
  process.exit(code || 0);
} finally {
  browser.kill("SIGKILL");
}
