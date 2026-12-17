import confetti from "canvas-confetti";
import {
  hapticCelebrate,
  hapticChestOpen,
  hapticCoin,
  hapticMatch,
  hapticSuccess,
  hapticTap,
  hapticWrong
} from "./haptics";
import { soundEnabled } from "./sound";
import { calmEffective } from "./calm";

/**
 * 礼花配色：直接读 CSS 变量，跟着主题走。
 * 之前把亮色主题的高饱和色写死，暗色模式下礼花会亮得突兀（和降过亮的界面不在一个调上）。
 */
function tokenColor(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/**
 * 答对/完成的小庆祝：三种形态轮换（杠杆④ 惊喜变量——每次都一样的庆祝
 * 第二遍就腻，轮换让孩子对"这次是什么样子"抱一点期待）。计数器轮转：
 * 同一会话内连续多次完成，看到的是三种不同的样子。
 */
let celebrateTick = 0;
export function celebrate() {
  hapticCelebrate();
  // canvas 层的礼花不归 CSS 管：安静模式 / 系统减弱动态在这里拦掉。
  // 触感保留——它是"答对了"的确认，不是装饰。
  if (calmEffective()) return;
  const colors = ["--c-green", "--c-blue", "--c-orange", "--c-purple", "--c-pink"].map((n) =>
    tokenColor(n, "#ffc800")
  );
  const variant = celebrateTick++ % 3;
  if (variant === 0) {
    // 中央爆发（经典款）
    confetti({ particleCount: 80, spread: 75, startVelocity: 38, origin: { y: 0.6 }, colors });
  } else if (variant === 1) {
    // 彩带雨：顶部三处飘落（gravity 小、velocity 低 = 缓缓下落的"雨"感）
    for (const x of [0.25, 0.5, 0.75]) {
      confetti({ particleCount: 32, spread: 55, startVelocity: 22, gravity: 0.7, scalar: 0.9, origin: { x, y: 0 }, colors });
    }
  } else {
    // 双色对喷：左右各一股向中央汇聚
    const gold = tokenColor("--yellow", "#ffc800");
    confetti({ particleCount: 45, angle: 55, spread: 60, startVelocity: 42, origin: { x: 0, y: 0.7 }, colors: [gold] });
    confetti({ particleCount: 45, angle: 125, spread: 60, startVelocity: 42, origin: { x: 1, y: 0.7 }, colors: [colors[1]] });
  }
}

/** 过关：更盛大的双侧礼花 */
export function bigCelebrate() {
  hapticCelebrate();
  if (calmEffective()) return;
  const gold = tokenColor("--yellow", "#ffc800");
  const blue = tokenColor("--blue", "#1cb0f6");
  const end = Date.now() + 900;
  (function frame() {
    // 曾写成单数 color —— 被静默忽略，双侧礼花其实一直在用默认随机色
    confetti({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0 }, colors: [gold] });
    confetti({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1 }, colors: [blue] });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}

/* ==========================================================================
 * 合成音效引擎（2026-12-16 升级）
 *
 * 之前每条音效都是裸振荡器直接连 destination：干、薄、叠两层就发毛，
 * 而且只能发"哔哔"三和弦。这里加了一条很轻的母带链：
 *   oscillator / noise → 音色增益 → master(0.85) → 压缩器 → 输出
 *                                   ↘ 混响发送(程序生成的衰减脉冲) → 湿声
 * 全部仍是 Web Audio 实时合成（零资源文件、离线可用），但听感从"电子蜂鸣"
 * 变成有点空气感的木琴/铃音；每次发声自带起音与指数尾音，不炸耳。
 *
 * 约束不变：soundEnabled() 只关音效与提示语，不影响单词/童谣/对话发音。
 * 在无 AudioContext 的环境（jsdom / 老浏览器）全部静默降级为 no-op。
 * ========================================================================== */

type AudioCtor = typeof AudioContext;
let ctx: AudioContext | null = null;
let masterBus: GainNode | null = null;
let wetBus: GainNode | null = null;

function audioCtx(): AudioContext | null {
  if (!ctx) {
    // Safari 老版本的 WebKit 前缀实现
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const AC = w.AudioContext || w.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
  }
  // iOS 需在用户手势后恢复：每次发声尝试一次（失败静默，不影响后续）
  if (ctx.state === "suspended") {
    try {
      void ctx.resume();
    } catch {
      /* 无手势授权时保持挂起 */
    }
  }
  return ctx;
}

/** 0.9s 指数衰减噪声脉冲：给湿声一点小房间的尾巴，不拖沓 */
function makeImpulse(c: AudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * 0.9);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const k = 1 - i / len;
      d[i] = (Math.random() * 2 - 1) * k * k * k;
    }
  }
  return buf;
}

let noiseBuf: AudioBuffer | null = null;
/** 1 秒白噪共享缓冲（pop 的"啵"、发射的气流、转场的风声都从它切） */
function noiseSample(c: AudioContext): AudioBuffer {
  if (!noiseBuf) {
    const len = Math.floor(c.sampleRate);
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** 建立（或复用）母带链，返回干/湿两个入口 */
function ensureBus(c: AudioContext): { dry: GainNode; wet: GainNode | null } {
  if (!masterBus) {
    masterBus = c.createGain();
    masterBus.gain.value = 0.85;
    let tail: AudioNode = masterBus;
    if (typeof c.createDynamicsCompressor === "function") {
      // 轻压限：多个音符叠在一起时不削波，保持清脆
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 16;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;
      masterBus.connect(comp);
      tail = comp;
    }
    tail.connect(c.destination);
    if (typeof c.createConvolver === "function") {
      const conv = c.createConvolver();
      conv.buffer = makeImpulse(c);
      const wetOut = c.createGain();
      wetOut.gain.value = 0.34;
      wetBus = c.createGain();
      wetBus.connect(conv);
      conv.connect(wetOut);
      wetOut.connect(tail);
    }
  }
  return { dry: masterBus, wet: wetBus };
}

/**
 * 解锁音频（P0：第一次点击之前，iOS/Safari 里的 AudioContext 是挂起的）
 *
 * 现象：孩子点"开始"，画面走了但第一声"啵"没响；要等下一题才有声音——
 * 因为第一次合成发生在第一次点击之外（rAF / 朗读回调里），拿不到手势授权。
 *
 * 做法：在 App 挂载后监听**第一次** pointerdown（一次性），在手势里
 *   1) 建 ctx、2) resume()、3) 播一个 0 增益的 1 帧 buffer 把输出管线真正唤醒。
 * 之后任何时刻合成都不再丢首音。
 */
let unlocked = false;
export function unlockAudio(): void {
  if (unlocked) return;
  unlocked = true;
  const c = audioCtx();
  if (!c) return;
  try {
    void c.resume();
    const buf = c.createBuffer(1, 1, c.sampleRate);
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(g);
    g.connect(c.destination);
    src.start(0);
  } catch {
    /* 拿不到授权就下次手势再试（unlocked 已置位，但 audioCtx() 每次仍会 resume） */
  }
}

interface ToneOpts {
  /** 滑音目标频率（指数滑落，用于 pop / 下滑） */
  to?: number;
  /** 混响送量 0~1（轻空间感，默认干声） */
  wet?: number;
  /** 起音时长（默认 12ms，太陡会有"啪"的毛刺） */
  attack?: number;
}

function tone(
  freq: number,
  start: number,
  dur: number,
  type: OscillatorType = "sine",
  gain = 0.15,
  opts: ToneOpts = {}
) {
  // 静音开关只关"音效"：单词/童谣等教学内容发音不受影响（见 services/sound.ts）
  if (!soundEnabled()) return;
  const c = audioCtx();
  if (!c) return;
  const { dry, wet } = ensureBus(c);
  const o = c.createOscillator();
  o.type = type;
  const t = c.currentTime + Math.max(0, start);
  o.frequency.setValueAtTime(Math.max(1, freq), t);
  if (opts.to) {
    o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.to), t + dur);
  }
  const g = c.createGain();
  const attack = Math.min(Math.max(opts.attack ?? 0.012, 0.002), dur * 0.5);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0001, gain), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
  o.connect(g);
  g.connect(dry);
  if (wet && opts.wet) {
    const send = c.createGain();
    send.gain.value = opts.wet;
    g.connect(send);
    send.connect(wet);
  }
  o.start(t);
  o.stop(t + dur + 0.05);
}

interface NoiseOpts {
  freq?: number;
  /** 频率扫向（风声上扬 / 落地式下扫） */
  to?: number;
  q?: number;
  type?: BiquadFilterType;
  wet?: number;
}

function noise(start: number, dur: number, gain: number, opts: NoiseOpts = {}) {
  if (!soundEnabled()) return;
  const c = audioCtx();
  if (!c) return;
  const { dry, wet } = ensureBus(c);
  const t = c.currentTime + Math.max(0, start);
  const src = c.createBufferSource();
  src.buffer = noiseSample(c);
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = opts.type ?? "bandpass";
  filter.frequency.setValueAtTime(Math.max(20, opts.freq ?? 1800), t);
  if (opts.to) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + dur);
  }
  filter.Q.value = opts.q ?? 1;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0001, gain), t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(dry);
  if (wet && opts.wet) {
    const send = c.createGain();
    send.gain.value = opts.wet;
    g.connect(send);
    send.connect(wet);
  }
  src.start(t);
  src.stop(t + dur + 0.05);
}

/* ==========================================================================
 * 玩法反馈音效
 * ========================================================================== */

/**
 * 正确音效：木琴双音上行 + 一点高频星屑。
 * @param combo 连对次数（1 起；≥2 每多一次升半音，最多升 6 个半音——
 *              孩子听得出"越来越顺"，但不会一路飙到刺耳）
 */
export function sfxCorrect(combo = 0) {
  hapticSuccess();
  const step = Math.min(Math.max(combo - 1, 0), 6);
  const up = Math.pow(2, step / 12);
  tone(659.25 * up, 0, 0.16, "triangle", 0.16, { wet: 0.22 }); // E5
  tone(880 * up, 0.075, 0.2, "triangle", 0.125, { wet: 0.26 }); // A5
  tone(1318.51 * up, 0.15, 0.26, "sine", 0.075, { wet: 0.34 }); // E6
  tone(2637.02 * up, 0.12, 0.12, "sine", 0.028, { wet: 0.4 }); // 星屑
}

/** 错误音效：温柔下行（低通"噗"托底，不刺耳，避免打击幼儿）
 *  2026-12-17：不再附带 hapticWrong —— 触觉只用于"做对了/拿到了"的确认，
 *  答错给孩子"嗡"一下是纯惩罚信号（家长中心的错误口令仍单独走 hapticWrong）。 */
export function sfxWrong() {
  tone(311.13, 0, 0.14, "sine", 0.1, { to: 277.18 });
  tone(246.94, 0.11, 0.2, "sine", 0.09, { to: 220 });
  noise(0, 0.12, 0.024, { freq: 240, type: "lowpass" });
}

/** 点击/翻牌音效：软木轻叩（比原来的方波"哔"柔和，长时间操作不烦） */
export function sfxTap() {
  hapticTap();
  tone(720, 0, 0.045, "triangle", 0.055, { to: 640 });
  noise(0, 0.02, 0.022, { freq: 2800, type: "highpass" });
}

/**
 * 炮管转动棘轮声：短、轻、无震动。
 * 长按连转会连续触发，不能带 haptic，也不能用 sfxTap 那种方波刺耳感。
 */
export function sfxAim() {
  tone(260, 0, 0.035, "triangle", 0.045, { to: 300 });
  tone(390, 0.018, 0.04, "sine", 0.035);
}

/** 连线/配对成功：竖琴三连上行（可随连对升调） */
export function sfxMatch(combo = 0) {
  hapticMatch();
  const step = Math.min(Math.max(combo - 1, 0), 6);
  const up = Math.pow(2, step / 12);
  tone(783.99 * up, 0, 0.12, "triangle", 0.13, { wet: 0.28 });
  tone(987.77 * up, 0.06, 0.14, "triangle", 0.11, { wet: 0.3 });
  tone(1174.66 * up, 0.12, 0.22, "triangle", 0.11, { wet: 0.36 });
  tone(1567.98 * up, 0.18, 0.16, "sine", 0.035, { wet: 0.4 });
}

/**
 * 泡泡破裂音效：「啵」= 一段短促下滑音 + 一点空气嘶。
 *
 * 为什么单独一条：戳泡泡是**破坏系**玩法，爽点全在"戳破"这一下。
 * 复用 sfxMatch（上行叮咚）会听成"配对成功"，破坏感全无；复用 sfxTap 在手机外放上几乎听不见。
 * 这里从 880Hz 掉到 340Hz 只花 85ms，是"薄膜被戳穿"的滑落感；
 * combo 让连续戳破时一声比一声高，像气泡一个个弹破。
 */
export function sfxPop(combo = 0) {
  hapticTap();
  const step = Math.min(Math.max(combo - 1, 0), 6);
  const up = Math.pow(2, step / 12);
  tone(880 * up, 0, 0.085, "sine", 0.16, { to: 340 * up });
  noise(0, 0.045, 0.075, { freq: 1900, to: 420, q: 0.7 });
}

/**
 * 发射：低频"咚" + 喷气噪声。
 * 单词炮按下发射时先给一记有分量的炮声（命中后再接 sfxPop 的"啵"）。
 */
export function sfxFire() {
  tone(180, 0, 0.28, "sine", 0.22, { to: 58 });
  tone(96, 0, 0.24, "triangle", 0.13, { to: 46 });
  noise(0, 0.22, 0.14, { freq: 950, to: 170, type: "lowpass", q: 0.8 });
  tone(1300, 0, 0.025, "square", 0.035);
}

/** 转场：轻柔风声（进关 / 开结算），只做氛围不抢戏 */
export function sfxWhoosh() {
  noise(0, 0.3, 0.045, { freq: 420, to: 1700, q: 0.8 });
  noise(0.07, 0.3, 0.03, { freq: 2100, to: 700, q: 0.9 });
}

/** 星星逐颗点亮：第 n 颗音高上行（与结算页 0.28s/颗的弹出动画对齐） */
export function sfxStar(n = 1) {
  const f = [880, 1108.73, 1318.51, 1661.22][Math.min(Math.max(n, 1), 4) - 1];
  tone(f, 0, 0.28, "triangle", 0.14, { wet: 0.42 });
  tone(f * 2, 0.02, 0.18, "sine", 0.05, { wet: 0.5 });
  noise(0, 0.14, 0.016, { freq: 5200, type: "highpass" });
}

/** 过关小号角：上行分解和弦 + 低音托底 + 星屑尾音 */
export function sfxLevelClear(stars = 3) {
  const lift = Math.max(0, Math.min(stars, 3) - 1) * 20;
  tone(130.81, 0, 0.5, "sine", 0.12, { wet: 0.2 });
  tone(261.63, 0, 0.22, "triangle", 0.12, { wet: 0.3 });
  tone(329.63, 0.1, 0.22, "triangle", 0.12, { wet: 0.32 });
  tone(392, 0.2, 0.22, "triangle", 0.12, { wet: 0.34 });
  tone(523.25 + lift, 0.3, 0.4, "triangle", 0.14, { wet: 0.4 });
  tone(659.25 + lift, 0.42, 0.34, "sine", 0.06, { wet: 0.5 });
  noise(0.3, 0.45, 0.018, { freq: 6200, type: "highpass" });
}

/* ---------- 宝箱开箱音效 ---------- */

/**
 * 敲一下宝箱（第 1/2/3 下）：木箱"咚"+ 一下清脆的敲击点。
 *
 * 为什么单独一条而不是复用 `sfxTap()`：宝箱是**靠敲击感讲节奏**的交互
 * （点三下才开），三下都没声音，孩子会以为"点了没反应"（2026-10-17 反馈）。
 * 所以这里给：低频木箱体（triangle，够厚）+ 高频敲击点（square，够脆），
 * 并且**每一下升高一个小三度**，让三下敲击有"越来越近"的期待感。
 *
 * @param step 第几下（1-based，>3 按第 3 下处理）
 */
export function sfxChestTap(step = 1) {
  hapticTap();
  const pitch = [196, 233, 262][Math.min(Math.max(step, 1), 3) - 1];
  tone(pitch, 0, 0.16, "triangle", 0.2, { wet: 0.14 }); // 木箱体：厚实
  tone(pitch * 4, 0, 0.05, "square", 0.06); // 敲击点：脆亮，给"敲到了"的确认
  noise(0, 0.03, 0.03, { freq: 3200, type: "highpass" });
}

/**
 * 开盖瞬间：低频"咚"（木箱重击）+ 快速上行金光"唰"。
 * 三下上行音阶模拟金光射出，层次感比单音强。
 */
export function sfxChestOpen() {
  hapticChestOpen();
  tone(120, 0, 0.4, "sine", 0.24, { wet: 0.16 }); // 重低音开盖
  tone(196, 0.06, 0.35, "triangle", 0.13, { wet: 0.2 }); // 木箱共鸣
  noise(0.08, 0.35, 0.05, { freq: 700, to: 4200, q: 0.8, wet: 0.2 }); // 金光气流
  tone(523, 0.18, 0.1, "triangle", 0.1, { wet: 0.32 }); // 金光上行…
  tone(784, 0.3, 0.12, "triangle", 0.12, { wet: 0.36 });
  tone(1046, 0.42, 0.22, "triangle", 0.14, { wet: 0.42 });
  tone(1568, 0.5, 0.2, "sine", 0.04, { wet: 0.5 });
}

/** 金币/贝壳入袋：清脆"叮"（基音+泛音，明亮不刺耳） */
export function sfxCoin() {
  hapticCoin();
  tone(1318.51, 0, 0.22, "sine", 0.12, { wet: 0.36 });
  tone(1975.53, 0.03, 0.28, "sine", 0.05, { wet: 0.42 });
}

/** 贴纸到手：星光上升三连，比金币更"魔法" */
export function sfxSticker() {
  tone(880, 0, 0.12, "triangle", 0.14, { wet: 0.3 });
  tone(1108.73, 0.08, 0.12, "triangle", 0.14, { wet: 0.34 });
  tone(1318.51, 0.16, 0.26, "triangle", 0.16, { wet: 0.4 });
  noise(0.1, 0.25, 0.018, { freq: 5600, type: "highpass", wet: 0.3 });
}

/** 收下奖励：轻快双响收尾 */
export function sfxCollect() {
  hapticSuccess();
  tone(1046.5, 0, 0.1, "triangle", 0.12, { wet: 0.26 });
  tone(1318.51, 0.09, 0.18, "triangle", 0.12, { wet: 0.32 });
}

/**
 * 乐乐鸟出场"啾啾"：高频短促两连音，给鸟一个听得见的身份（语音之外的第二音色）。
 * 极轻（gain 0.05 档）：它是"同伴来了"的环境音，不是奖励音，响了会抢戏；
 * 高频选择 sine 而非 square——square 的"电子感"会破坏黏土质感的柔和。
 */
export function sfxChirp() {
  tone(1568, 0, 0.09, "sine", 0.05, { wet: 0.2 }); // G6
  tone(2093, 0.08, 0.12, "sine", 0.05, { wet: 0.24 }); // C7，上行小问号感
}
