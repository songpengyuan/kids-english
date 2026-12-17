#!/usr/bin/env node
/**
 * 触屏版式审计：把构建产物用静态服务跑起来，用无头 Chrome 在多个设备视口下量
 * 「横向溢出 / 触控热区 / 过小字号」，并逐页出图。
 *
 * 为什么单独做这一步（CI 里没有）：
 *   孩子的主设备是 iPad（768~1366pt 宽、横竖都有人用），而 CI 只跑 jsdom 单测 ——
 *   jsdom 没有布局，量不出"按钮只有 32pt""视频把歌词挤出屏幕"这类问题。
 *   2026-12-17 就是用这个脚本发现：iPad 横屏下歌页 16:9 视频占了 2/3 屏、
 *   视图切换按钮只有 32pt、`.islands` 首屏 2.2s 内还没画出来（纯等待问题，不是 bug）。
 *
 * 用法：
 *   node scripts/audit-touch-layout.mjs                 # 需要先 vite build 到 dist
 *   node scripts/audit-touch-layout.mjs --dist /tmp/verify-dist
 *   node scripts/audit-touch-layout.mjs --only song,lesson --out /tmp/shots
 *
 * 退出码：0 = 有结论（不论好坏，结论在 stdout/JSON 里）；2 = 环境不具备（找不到 Chrome / CDP 起不来）。
 * 找 Chrome：--chrome、CHROME_PATH、或 macOS 默认安装位置。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const argOf = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const DIST = path.resolve(argOf("dist", "dist"));
const OUT = path.resolve(argOf("out", "/tmp/kids-touch-audit"));
const ONLY = (argOf("only", "") || "").split(",").filter(Boolean);
const CHROME =
  argOf("chrome") ||
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

if (!fs.existsSync(path.join(DIST, "app/index.html"))) {
  console.error(`✗ ${DIST} 里没有 app/index.html —— 先构建（BASE_PATH=/ npx vite build --outDir <dir>），或用 --dist 指对目录`);
  process.exit(2);
}
if (!fs.existsSync(CHROME)) {
  console.log(`⏭️  找不到 Chrome（${CHROME}）——按环境不具备跳过`);
  process.exit(2);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  let file = path.join(DIST, url);
  if (!file.startsWith(DIST)) {
    res.writeHead(403);
    return res.end();
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA 兜底：/app/* 落 app/index.html，其余落站点首页（营销页）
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

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kids-touch-"));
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
  console.log("⏭️  审计在 180s 内没跑完（Chrome 可能起不来）——按环境不具备跳过");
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
const exceptions = [];
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    return;
  }
  if (msg.method === "Runtime.exceptionThrown") {
    const d = msg.params.exceptionDetails || {};
    exceptions.push((d.exception?.description || d.text || "unknown").slice(0, 200));
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    const t = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP ${method} 超时`));
    }, 15000);
    pending.set(id, {
      resolve: (v) => { clearTimeout(t); resolve(v); },
      reject: (e) => { clearTimeout(t); reject(e); },
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
await send("Page.enable");
await send("Runtime.enable");
// 不开触摸模拟时 isMobile 只是视口尺寸，(pointer: coarse) 不生效 —— 量出来的热区会偏乐观
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

/** 孩子主设备是 iPad；手机与 iPad Pro 一起看，避免只在一种宽度上"看起来没问题" */
const VIEWPORTS = [
  { name: "iphone", width: 390, height: 844, dpr: 2 },
  { name: "ipad-portrait", width: 768, height: 1024, dpr: 2 },
  { name: "ipad-landscape", width: 1024, height: 768, dpr: 2 },
  { name: "ipadpro-landscape", width: 1366, height: 1024, dpr: 2 },
];
const ROUTES = [
  { name: "home", path: "/app/#/" },
  { name: "lesson", path: "/app/#/course/l16" },
  { name: "whack", path: "/app/#/course/l16/whack" },
  { name: "cannon", path: "/app/#/course/l16/cannon" },
  { name: "catch", path: "/app/#/course/l16/catch" },
  { name: "spot", path: "/app/#/course/l16/spot" },
  { name: "puzzle", path: "/app/#/course/l16/puzzle" },
  { name: "song", path: "/app/#/course/l16/song" },
  { name: "report", path: "/app/#/me/report" },
].filter((r) => !ONLY.length || ONLY.includes(r.name));

/** 页面内量尺：横向溢出元素、<44pt 的触控目标、<12px 正文 */
const AUDIT = `
  const vw = innerWidth, vh = innerHeight;
  const de = document.documentElement;
  const describe = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "";
    return el.tagName.toLowerCase() + (cls ? "." + cls : "");
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  };
  const overflowing = [...document.querySelectorAll("body *")]
    .filter((el) => visible(el) && !el.closest("[aria-hidden=true],.sr-only"))
    .filter((el) => { const r = el.getBoundingClientRect(); return r.right > vw + 1.5 || r.left < -1.5; })
    .slice(0, 8)
    .map((el) => { const r = el.getBoundingClientRect(); return describe(el) + "[" + Math.round(r.left) + "," + Math.round(r.right) + "]"; });
  const taps = [...document.querySelectorAll("button,a,[role=button],input,[data-haptic]")].filter(visible);
  const smallTaps = taps
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width < 44 || r.height < 44; })
    .slice(0, 10)
    .map((el) => { const r = el.getBoundingClientRect(); return describe(el) + " " + Math.round(r.width) + "x" + Math.round(r.height); });
  const smallText = [...document.querySelectorAll("body *:not(svg *)")]
    .filter((el) => visible(el) && !el.children.length && (el.textContent || "").trim())
    .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12)
    .slice(0, 6)
    .map((el) => parseFloat(getComputedStyle(el).fontSize) + "px " + el.textContent.trim().slice(0, 16));
  return {
    vw, vh,
    hOverflow: de.scrollWidth - vw,
    vOverflow: de.scrollHeight - vh,
    tapCount: taps.length,
    overflowing, smallTaps, smallText,
  };
`;

fs.mkdirSync(OUT, { recursive: true });
const rows = [];
for (const vp of VIEWPORTS) {
  await send("Emulation.setDeviceMetricsOverride", {
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: vp.dpr,
    mobile: true,
  });
  for (const rt of ROUTES) {
    await send("Page.navigate", { url: ORIGIN + rt.path });
    // 首屏 2.2s 内 islands 还没画出来（异步组件 + 图片），3.6s 才稳定；这里留足余量
    await sleep(3600);
    const measured = await send("Runtime.evaluate", {
      expression: `JSON.stringify((() => { ${AUDIT} })())`,
      returnByValue: true,
      awaitPromise: true,
    });
    let data = {};
    try {
      data = JSON.parse(measured.result.value);
    } catch {
      data = { error: String(measured.result?.value).slice(0, 200) };
    }
    const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    const file = path.join(OUT, `${vp.name}-${rt.name}.png`);
    fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
    rows.push({ viewport: vp.name, route: rt.name, ...data, shot: file });

    const flag = data.hOverflow || (data.smallTaps || []).length ? "⚠️ " : "✅ ";
    console.log(`${flag}${vp.name} ${rt.name}: hOverflow=${data.hOverflow} 触控=${data.tapCount} 小于44=${(data.smallTaps || []).length}`);
    if ((data.overflowing || []).length) console.log("    溢出:", data.overflowing.join(" | "));
    if ((data.smallTaps || []).length) console.log("    热区不足:", data.smallTaps.join(" | "));
  }
}
fs.writeFileSync(path.join(OUT, "audit.json"), JSON.stringify(rows, null, 2));
if (exceptions.length) console.log("JS 异常:", exceptions.slice(0, 3));
console.log(`\n截图与 audit.json 在 ${OUT}`);
cleanup();
process.exit(0);
