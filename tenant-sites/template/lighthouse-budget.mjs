import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadTenants } from "./load.mjs";

const repo = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const budgets = {
  performance: 0.95,
  accessibility: 1,
  "best-practices": 1,
  cls: 0.02,
  // Simulated mobile Lighthouse. 2.5s is the "good" LCP line.
  lcpMs: 2500,
};

const port = 8899;

function startServer() {
  return spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
    cwd: repo,
    stdio: ["ignore", "ignore", "pipe"],
  });
}

function waitForServer() {
  const url = `http://127.0.0.1:${port}/tenant-preview/cultural-hair-care/index.html`;
  const started = Date.now();
  while (Date.now() - started < 10000) {
    const probe = spawnSync("python3", ["-c", `import urllib.request; urllib.request.urlopen(${JSON.stringify(url)}, timeout=2)`], { encoding: "utf8" });
    if (probe.status === 0) return;
  }
  throw new Error("Preview server did not start.");
}

function report(slug, json) {
  const categories = json.categories || {};
  const audits = json.audits || {};
  const scores = {
    performance: categories.performance && categories.performance.score,
    accessibility: categories.accessibility && categories.accessibility.score,
    "best-practices": categories["best-practices"] && categories["best-practices"].score,
    cls: audits["cumulative-layout-shift"] && audits["cumulative-layout-shift"].numericValue,
    lcpMs: audits["largest-contentful-paint"] && audits["largest-contentful-paint"].numericValue,
    fcp: audits["first-contentful-paint"] && audits["first-contentful-paint"].displayValue,
    tbt: audits["total-blocking-time"] && audits["total-blocking-time"].displayValue,
    si: audits["speed-index"] && audits["speed-index"].displayValue,
  };
  const problems = [];
  if (scores.performance == null || scores.performance < budgets.performance) problems.push(`performance ${scores.performance}`);
  if (scores.accessibility !== budgets.accessibility) problems.push(`accessibility ${scores.accessibility}`);
  if (scores["best-practices"] !== budgets["best-practices"]) problems.push(`best practices ${scores["best-practices"]}`);
  if (scores.cls == null || scores.cls > budgets.cls) problems.push(`CLS ${scores.cls}`);
  if (scores.lcpMs == null || scores.lcpMs > budgets.lcpMs) problems.push(`LCP ${Math.round(scores.lcpMs)}ms`);
  const line = `${slug} perf ${Math.round((scores.performance || 0) * 100)} a11y ${Math.round((scores.accessibility || 0) * 100)} bp ${Math.round((scores["best-practices"] || 0) * 100)} FCP ${scores.fcp || "?"} TBT ${scores.tbt || "?"} SI ${scores.si || "?"} CLS ${scores.cls} LCP ${Math.round(scores.lcpMs || 0)}ms`;
  return { line, problems };
}

const server = startServer();
let failed = 0;
try {
  waitForServer();
  const passes = [
    { name: "mobile", args: ["--form-factor=mobile", "--screenEmulation.mobile"] },
    { name: "desktop", args: ["--preset=desktop"] },
  ];
  for (const pass of passes) {
  for (const config of loadTenants()) {
    const out = join(repo, "tenant-preview", config.slug, "index.html");
    if (!existsSync(out)) {
      console.error(`${config.slug}: preview is missing. Run npm run build-tenants first.`);
      failed += 1;
      continue;
    }
    const destination = join("/tmp", `lh-${config.slug}.json`);
    const url = `http://127.0.0.1:${port}/tenant-preview/${config.slug}/`;
    let result = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const run = spawnSync("npx", [
        "--yes",
        "lighthouse@12.6.0",
        url,
        "--quiet",
        "--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage",
        "--only-categories=performance,accessibility,best-practices",
        ...pass.args,
        "--output=json",
        `--output-path=${destination}`,
      ], { encoding: "utf8", timeout: 180000 });
      if (run.status !== 0) {
        result = { line: `${config.slug}: Lighthouse failed to run (status ${run.status}, signal ${run.signal || "none"})\n${(run.stderr || run.stdout || "").slice(-2000)}`, problems: ["lighthouse"] };
        break;
      }
      result = report(`${pass.name} ${config.slug}`, JSON.parse(readFileSync(destination, "utf8")));
      console.log(`${result.line} attempt ${attempt}`);
      const noisySample = result.problems.every((problem) => problem.startsWith("performance") || problem.startsWith("LCP"));
      if (!result.problems.length || !noisySample) break;
    }
    if (result.problems.length) {
      failed += 1;
      for (const problem of result.problems) console.error(`- ${pass.name} ${config.slug} ${problem}`);
    }
  }
  }
} finally {
  server.kill("SIGKILL");
}
process.exit(failed ? 1 : 0);
