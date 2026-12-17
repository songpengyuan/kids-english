#!/usr/bin/env node
/**
 * 动效成本量尺：回答"这些无限循环动画到底要不要砍"。
 *
 * 为什么需要它：`docs/GAME-DESIGN-REVIEW.md` 第五节一直挂着
 * "SongStage 的 7 个无限动画是否该减（需真机帧率）"。凭感觉砍会删掉场景的辨识度
 * （海浪、云、聚光都是这节课的"故事"），不砍又怕 iPad 上掉帧。所以先量再决定：
 *
 * 量什么
 * - `document.getAnimations()` 里正在跑（playState === "running"）的动画，按名字聚合；
 * - 2.5 秒的 rAF 帧间隔：p50 / p95 / 最大 / 慢帧数（>20ms 记一次）；
 * - 两档对照：常态 vs 安静模式（家长侧 `kids-english-calm-v1=on`）；
 * - 再加一次 **4× CPU 降速**（`Emulation.setCPUThrottlingRate`）当作 iPad 的悲观代理——
 *   本机无头 Chrome 是桌面 CPU，不降速永远是 60fps，量了等于没量。
 *
 * 两个必须踩过的坑（写在这里省下下一次的半小时）：
 * 1. **只改 hash 不会重载文档**。安静模式是启动时 `initCalm()` 读一次 localStorage 写
 *    `html[data-calm]`，从 `/app/` 直接跳到 `/app/#/course/l15/song` 是同一个文档，
 *    属性还是上一次的——必须先去 `about:blank` 再进目标地址，否则"安静模式没效果"是假的。
 * 2. **动画舞台只在"没有视频的课"上出现**（`SongView` 的 `mode === "stage"`，
 *    有 mp4 的课默认进视频档）。dist 里各课的 song.mp4 只有 l15 缺，
 *    所以默认拿 l15 量舞台；换课要自己传 `--url`。
 *
 * 用法：
 *   node scripts/audit-anim-cost.mjs                  # 默认量 l15 的动画舞台
 *   node scripts/audit-anim-cost.mjs --dist dist --out /tmp/anim
 *   node scripts/audit-anim-cost.mjs --url '/app/#/course/l15/song'
 *
 * 退出码：0 = 量完（看输出判断）；2 = 环境不具备（Chrome 起不来 / 产物缺失）
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..");
const argOf = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > -1 ? process.argv[i + 1] : d;
};
const DIST = path.resolve(argOf("--dist", path.join(FRONTEND, "dist")));
const OUT = path.resolve(argOf("--out", "/tmp/kids-anim-cost"));
const TARGET = argOf("--url", "/app/#/course/l15/song");
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

if (!fs.existsSync(path.join(DIST, "app/index.html"))) {
  console.log(`⏭️  ${DIST}/app/index.html 不存在 —— 先构建（BASE_PATH=/ pnpm build:ci）`);
  process.exit(2);
}

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".json": "application/json",
};

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  let file = path.join(DIST, url);
  if (!file.startsWith(DIST)) {
    res.writeHead(403);
    return res.end();
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = url.startsWith("/app") ? path.join(DIST, "app/index.html") : path.join(DIST, "index.html");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
const port = await new Promise((resolve) => {
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1", () => {
    const p = probe.address().port;
    probe.close(() => resolve(p));
  });
});
await new Promise((r) => server.listen(port, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${port}`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kids-anim-"));
const cdpPort = port + 1;
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);
const cleanup = () => {
  try { chrome.kill("SIGKILL"); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
};
process.on("exit", cleanup);
setTimeout(() => {
  console.log("⏭️  180s 内没跑完（Chrome 可能起不来）——按环境不具备跳过");
  cleanup();
  process.exit(2);
}, 180000);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target = null;
for (let i = 0; i < 60 && !target; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    target = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
  } catch {}
  if (!target) await sleep(250);
}
if (!target) {
  console.log("⏭️  Chrome 调试端口没起来 —— 按环境不具备跳过");
  process.exit(2);
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
try {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("CDP WebSocket 握手超时")), 10000);
    ws.addEventListener("open", () => { clearTimeout(t); resolve(); }, { once: true });
    ws.addEventListener("error", () => reject(new Error("CDP 连接失败")), { once: true });
  });
} catch (e) {
  console.log(`⏭️  ${e.message} —— 无头 Chrome 在本机跑不起来`);
  cleanup();
  process.exit(2);
}

let nextId = 1;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    const t = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP ${method} 超时`));
    }, 20000);
    pending.set(id, {
      resolve: (v) => { clearTimeout(t); resolve(v); },
      reject: (e) => { clearTimeout(t); reject(e); },
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

/** 页面内探针：先数运行中的动画，再采 2.5s 帧间隔 */
const PROBE = `
  const running = document.getAnimations().filter((a) => a.playState === "running");
  const byName = {};
  for (const a of running) {
    let n = a.animationName || "transition";
    const cls = typeof a.effect?.target?.className === "string" ? a.effect.target.className.trim() : "";
    if (cls) n += "@" + cls.split(/\\s+/).slice(0, 2).join(".");
    byName[n] = (byName[n] || 0) + 1;
  }
  return await new Promise((done) => {
    const deltas = [];
    let last = performance.now();
    const t0 = last;
    const tick = (now) => {
      deltas.push(now - last);
      last = now;
      if (now - t0 < 2500) requestAnimationFrame(tick);
      else {
        const sorted = [...deltas].sort((a, b) => a - b);
        const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
        done({
          frames: deltas.length,
          p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), max: +q(1).toFixed(1),
          longFrames: deltas.filter((d) => d > 20).length,
          animCount: running.length,
          anims: byName,
          calmAttr: document.documentElement.dataset.calm || "(none)",
          scene: !!document.querySelector(".scene-stage, .scene-sea, .scene-rainbow, .scene-numbers"),
        });
      }
    };
    requestAnimationFrame(tick);
  });
`;

const VIEWPORTS = [
  { name: "ipad-portrait", width: 768, height: 1024, dpr: 2 },
  { name: "ipad-landscape", width: 1024, height: 768, dpr: 2 },
];
/** rate=1 是常态；4 是"iPad 忙起来"的悲观代理（桌面 CPU 上永远 60fps，不降速量不出东西） */
const THROTTLES = [1, 4];

fs.mkdirSync(OUT, { recursive: true });
const rows = [];
for (const vp of VIEWPORTS) {
  await send("Emulation.setDeviceMetricsOverride", {
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: vp.dpr,
    mobile: true,
  });
  for (const calm of [false, true]) {
    for (const rate of THROTTLES) {
      await send("Page.navigate", { url: ORIGIN + "/app/" });
      await sleep(900);
      await send("Runtime.evaluate", {
        expression: `localStorage.setItem("kids-english-calm-v1", "${calm ? "on" : "off"}")`,
      });
      // 只改 hash 不重载文档 → 必须绕一次空白页，否则量到的是上一次的偏好
      await send("Page.navigate", { url: "about:blank" });
      await sleep(250);
      await send("Emulation.setCPUThrottlingRate", { rate });
      await send("Page.navigate", { url: ORIGIN + TARGET });
      await sleep(3600);
      const r = await send("Runtime.evaluate", {
        expression: `(async () => { ${PROBE} })()`,
        returnByValue: true,
        awaitPromise: true,
      });
      const data = r.result.value || {};
      rows.push({ viewport: vp.name, calm, cpuRate: rate, ...data });
      const flag = (data.longFrames || 0) > 2 ? "⚠️ " : "✅ ";
      console.log(
        `${flag}${vp.name} calm=${calm} cpu=${rate}x 动画=${data.animCount} 帧=${data.frames} ` +
          `p50=${data.p50}ms p95=${data.p95}ms max=${data.max}ms 慢帧=${data.longFrames} 舞台=${data.scene}`
      );
      if (rate === 1) console.log("     ", JSON.stringify(data.anims || {}));
      await send("Emulation.setCPUThrottlingRate", { rate: 1 });
    }
  }
}
fs.writeFileSync(path.join(OUT, "anim-cost.json"), JSON.stringify(rows, null, 2));
console.log(`\n→ ${path.join(OUT, "anim-cost.json")}`);
cleanup();
process.exit(0);
