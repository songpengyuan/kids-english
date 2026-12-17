/**
 * 语音工具：优先播放预生成的神经网络发音（public/lessons/<id>/audio/<wordId>.mp3），
 * 文件缺失或播放失败时自动回退到浏览器 TTS（Web Speech API）。
 *
 * 预生成音色为 en-US-AnaNeural（微软神经网络童声），比浏览器 TTS 自然得多，
 * 且不再依赖设备上装了什么音色——各端体验一致。
 *
 * 发音定位有两级注册表：
 *   1. 精确键 `lessonId:wordId` —— 同词出现在多课（如 l4/l6 的 blue）时各用各的音频，
 *      不会因"先到先得"串音。
 *   2. 兜底键 `en` —— 只按英文名也能发音（兼容旧调用/未带上下文的场景）。
 *
 * TTS 语言选择（2026-09-27 修复）：speakWithTTS 按 lang 匹配对应语言的系统音色
 * （zh → zh-CN/zh-TW/zh，en → en-US/en），匹配不到就不指定音色、交给浏览器按 lang
 * 用默认音色读。此前写死英文音色导致中文朗读要么怪音要么无声。
 */
import { ref } from "vue";
import { lessons } from "../data/lessons";
import { usePlayerStore } from "../stores/player";
import { soundEnabled } from "./sound";

/* ---------- 预生成发音注册表 ---------- */
const wordAudioByKey: Record<string, string> = {}; // "lessonId:wordId" -> url
const wordAudioByEn: Record<string, string> = {}; // en -> url（兜底）

for (const l of lessons) {
  for (const w of l.words) {
    if (w.audio) {
      const key = `${l.id}:${w.id}`;
      if (!wordAudioByKey[key]) wordAudioByKey[key] = w.audio;
      if (!wordAudioByEn[w.en]) wordAudioByEn[w.en] = w.audio;
    }
  }
}

/* ---------- 发音策略开关 ---------- */
/**
 * 是否优先使用预生成 mp3（神经网络童声）。
 * 2026-10-12 策略调整：**当前关闭**——所有发音先直接走原生 TTS，提升发音效率
 * （省去 mp3 加载等待，点哪即读、进题即播，不再有 3s 超时窗口）。
 * mp3 文件保留在 public/lessons/<课>/audio/，降级逻辑未删；后续需要更自然的
 * 童声时调 `setPrerecordedEnabled(true)` 即回切（仍带 3s 未播放→TTS 兜底）。
 */
/**
 * 预生成 mp3 开关。策略演变：2026-10-12 为"发音效率"默认关（点词零加载等待、
 * 直出系统 TTS）；2026-11-07 童声 Ana 全量重生成 96 音定版后，本应回切却一直
 * 没人调 setPrerecordedEnabled(true)——发音审计（2026-11-15）抓出"定版童声从未
 * 出货"，默认改回 **开**。词卡/短语点读优先 mp3（Ana 童声），mp3 缺失或 3 秒
 * 未出声自动降级 TTS，不产生静音窗。
 */
let prerecordedEnabled = true;
export function setPrerecordedEnabled(v: boolean): void {
  prerecordedEnabled = v;
}
export function isPrerecordedEnabled(): boolean {
  return prerecordedEnabled;
}

let curAudio: HTMLAudioElement | null = null;

/**
 * 播放音频文件。
 * 成功（开始出声）返回 true，失败/超时返回 false（让调用方回退 TTS）。
 *
 * 超时语义（2026-10-12 声音系统重构）：
 * - 监听 `playing`/`timeupdate`（首次出声）作为"播放成功"信号；
 * - **timeoutMs 内未开始出声 → resolve(false) 降级 TTS**（此前是 10s 无条件
 *   resolve(true)，慢资源/404 时孩子干等且根本不降级）。
 * - onerror / play() 被拒 → resolve(false)；onended（播完）→ resolve(true)。
 */
function playAudio(src: string, { timeoutMs = 3000 }: { timeoutMs?: number } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    if (curAudio) {
      curAudio.pause();
      curAudio = null;
    }
    let settled = false;
    let started = false;
    let timeoutId: number | null = null;
    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        resolve(ok);
      }
    };
    const markStarted = () => {
      if (started || settled) return;
      started = true;
      done(true); // 开始出声即视为成功；后续自然播到 onended
    };
    const a = new Audio();
    curAudio = a;
    a.addEventListener("playing", markStarted);
    // Safari/部分环境 playing 可能不触发：timeupdate（实际有进度）兜底
    a.addEventListener("timeupdate", markStarted);
    a.onended = () => done(true);
    a.onerror = () => done(false);
    // 加载超时：timeoutMs 内没开始出声 → 降级（调用方走 TTS）
    timeoutId = window.setTimeout(() => {
      if (!started) {
        a.pause();
        done(false);
      }
    }, timeoutMs);
    a.src = src;
    a.play().catch(() => done(false));
  });
}

/* ---------- 背景音乐门（iOS TTS 怪癖的对策，2026-11-08） ----------
 * iOS Safari 的 WebKit 行为：speechSynthesis 一开口，正在播的 <audio> 会被
 * 暂停（用户实测：磨耳朵放着歌，点任何 tab / 卡片——这些都会播报文案——歌就停了）。
 * 对策：装饰性 TTS（speakZh 按钮名播报、speak 的 ttsOnly 课程名/标签）在音乐
 * 播放期间**直接闭嘴**——播报是锦上添花，歌是孩子正在听的主内容。
 * 两条例外（都放行）：
 *  · 单词/口语句的 mp3 发音（学习核心反馈，且是 <audio> 元素不走 TTS）；
 *  · mp3 缺失时的 TTS 兜底（罕见路径：发音正确性 > 背景音乐连续性）。
 * usePlayerStore 在运行时调用（app 启动后 pinia 必已激活）；单测等无 pinia
 * 环境抛异常 → 按允许发声处理。 */
function musicPlaying(): boolean {
  try {
    return usePlayerStore().playing;
  } catch {
    return false;
  }
}

/* ---------- 浏览器 TTS（回退通道）---------- */
/** 当前 utterance（用于 stopSpeaking 掐断 / 结束事件） */
let curUtter: SpeechSynthesisUtterance | null = null;

/**
 * TTS 发声版本号（Chrome 竞态修复的核心）：
 * Chrome 的 speechSynthesis.cancel() 是异步的——cancel 后立刻 speak()，新内容经常被吞，
 * 或旧内容没停干净继续读，造成"点了 A 却听到 B"。
 * 做法：每次请求取一个递增 seq；cancel 后延迟 60ms 再真正 speak，且只有 seq 仍最新才发声；
 * 期间若来了新请求（seq 已变），旧请求直接放弃，绝不发出旧内容。
 */
let ttsSeq = 0;
/** 当前挂起的 TTS Promise 的结算函数（stopSpeaking 掐断时立即结算，不等 12s 超时兜底） */
let settleTts: ((ok: boolean) => void) | null = null;

/** 按语言匹配系统音色；匹配不到返回 null（交给浏览器按 lang 默认读） */
function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang.split("-")[0].toLowerCase(); // "zh" / "en"
  const byPrefix = voices.filter((v) => (v.lang || "").toLowerCase().startsWith(prefix));
  if (!byPrefix.length) return null;
  // 优先"自然/高级"音色（Google / Neural / Natural / 系统合成），其次任意该语言音色
  return (
    byPrefix.find((v) => /google|neural|natural|premium|samantha|tingting|meijia|xiaoxiao|yunxi/i.test(v.name)) ||
    byPrefix[0]
  );
}

// 音色列表是异步加载的，提前触发一次（voice 不缓存：切语言/装语音包后实时匹配）
if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    /* 触发 getVoices 刷新；pickVoice 不缓存，无需额外动作 */
    window.speechSynthesis.getVoices();
  };
}

/** 朗读一段文本（TTS）；完成返回 true，失败/环境不支持返回 false。同一时刻只读一条，自动打断上一条。
 *  pitch：1.0=系统原声；吉祥物「乐乐鸟」用高音调做角色音色（默认 1.1 保持全站历史听感）。 */
function speakWithTTS(
  text: string,
  { rate = 0.85, lang = "en-US", pitch = 1.1 }: { rate?: number; lang?: string; pitch?: number }
): Promise<boolean> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window) || typeof window.speechSynthesis.speak !== "function") {
      resolve(false);
      return;
    }
    const seq = ++ttsSeq; // 本请求的版本号：后到的请求会让先到的作废
    // 立即结算上一条挂起的朗读 Promise（已被本请求取代，不留 12s 超时悬挂）
    if (settleTts) {
      const prev = settleTts;
      settleTts = null;
      prev(false);
    }
    let settled = false;
    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        if (settleTts === doneRef) settleTts = null;
        resolve(ok);
      }
    };
    const doneRef = done;
    settleTts = done; // 注册结算：stopSpeaking 掐断时立即 resolve，不用等超时

    const u = new SpeechSynthesisUtterance(text);
    curUtter = u;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.lang = lang;
    u.rate = rate; // 放慢一点，适合幼儿
    u.pitch = pitch;
    u.onend = () => {
      if (seq === ttsSeq) done(true); // 已被新请求覆盖时，旧回调不结算当前状态
    };
    u.onerror = () => {
      if (seq === ttsSeq) done(false);
    };

    // iOS Safari 硬约束：speechSynthesis.speak 必须处在用户手势的**同步调用链**里，
    // 过一个 setTimeout 再发就会静默失败（"点了 Listen 不发音"的元凶）。
    // 所以空闲时直接同步 speak（无上一条可打断，也没有 Chrome cancel 竞态）；
    // 只在真的要打断上一条时才走 cancel + 60ms 延迟（Chrome 的 cancel 是异步的，
    // 立刻 speak 会被吞——那时页面早已解锁过语音，iOS 也不依赖手势链了）。
    const idle = !window.speechSynthesis.speaking && !window.speechSynthesis.pending;
    if (idle) {
      window.speechSynthesis.speak(u);
    } else {
      window.speechSynthesis.cancel(); // 打断上一条
      window.setTimeout(() => {
        if (seq !== ttsSeq) {
          done(false);
          return;
        }
        window.speechSynthesis.speak(u);
      }, 60);
    }
    // 兜底：个别环境（Safari 首次、切后台）onend 可能不来，超时放行避免链条卡死
    window.setTimeout(() => done(true), 12000);
  });
}

/** 立即停止一切朗读（mp3 + TTS），供"再点一下停止"类交互使用 */
export function stopSpeaking(): void {
  speaking.value = false; // 复位朗读中状态（组件波浪动画立即停）
  if (curAudio) {
    curAudio.pause();
    curAudio = null;
  }
  curUtter = null;
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* 忽略 */
    }
    ttsSeq++; // 使所有挂起的延迟 speak 作废：停止后绝不再冒出新声音
  }
  if (settleTts) {
    const s = settleTts;
    settleTts = null;
    s(false); // 立即结算挂起的朗读 Promise（否则要等 12s 超时）
  }
}

/* ---------- 对外接口 ---------- */
/**
 * 当前是否有朗读在进行（响应式：供统一点读组件 BaseSpeakText 显示波浪动画）。
 * 覆盖 mp3 播放 + TTS 整条链路；stopSpeaking 掐断时同步复位。
 */
export const speaking = ref(false);

/**
 * 朗读一个英文词/句（统一入口）。
 * @param text 要朗读的文本（通常是单词的 en）
 * @param opts.rate      语速（TTS 用）
 * @param opts.lang      语言（TTS 用）
 * @param opts.lessonId  词所属课时 id（可选；提供后按精确键查预生成发音）
 * @param opts.wordId    词 id（可选；与 lessonId 成对使用）
 * @param opts.ttsOnly   跳过预生成 mp3，直接用系统自带 TTS（适合课程名等整句/短语）
 * @param opts.timeoutMs mp3 加载超时（默认 3000ms：3 秒内未开始出声 → 降级 TTS）
 */
export interface SpeakOptions {
  rate?: number;
  lang?: string;
  lessonId?: string | null;
  wordId?: string | null;
  /** 跳过预生成 mp3，直接用系统自带 TTS（适合课程名等整句/短语，避免误命中单词音频） */
  ttsOnly?: boolean;
  /** mp3 加载超时（ms）；默认 3000 */
  timeoutMs?: number;
  /** 音调（乐乐鸟角色音色 1.4；默认 1.1 保持全站历史听感） */
  pitch?: number;
}

export async function speak(
  text: string,
  { rate = 0.85, lang = "en-US", lessonId = null, wordId = null, ttsOnly = false, timeoutMs = 3000, pitch }: SpeakOptions = {}
): Promise<void> {
  stopSpeaking(); // 统一打断上一条（mp3/TTS/挂起的延迟发声），保证"点哪读哪"
  speaking.value = true;
  try {
    if (ttsOnly) {
      // 装饰性 TTS（课程名/标签）：音乐播放期间闭嘴（iOS TTS 会暂停歌，见 musicPlaying）
      if (musicPlaying()) return;
      await speakWithTTS(text, { rate, lang, pitch });
      return;
    }
    let src = null;
    if (lessonId && wordId) src = wordAudioByKey[`${lessonId}:${wordId}`];
    if (!src) src = wordAudioByEn[text];
    // 发音策略开关关闭时跳过 mp3，直接原生 TTS（提升发音效率）
    if (prerecordedEnabled && src && (await playAudio(src, { timeoutMs }))) return;
    await speakWithTTS(text, { rate, lang });
  } finally {
    speaking.value = false;
  }
}

/** 朗读单词（语义化别名，统一走 speak 的 mp3→3s→TTS 链路） */
export function speakWord(
  text: string,
  opts: { lessonId?: string | null; wordId?: string | null; rate?: number; lang?: string; timeoutMs?: number } = {}
): Promise<void> {
  return speak(text, opts);
}

/** 朗读文案（整句/短语，默认 ttsOnly 不误命中单词音频；也可带 lessonId/wordId 走 mp3） */
export function speakText(
  text: string,
  opts: { rate?: number; lang?: string; ttsOnly?: boolean; timeoutMs?: number } = {}
): Promise<void> {
  return speak(text, { ttsOnly: true, ...opts });
}

export interface SpeakZhOptions {
  /**
   * 绕过"音效开关"静音（用于学习内容朗读——简介/技能/常用语/角色名，
   * 它们是"内容"不是"提示语"，静音开关只管提示音与庆祝语）。
   */
  bypassMute?: boolean;
  /**
   * 音调（1.0=系统原声，上限 2.0）。吉祥物「乐乐鸟」用高音调（约 1.4）
   * 做角色音色；不传保持全站默认 1.1。定版走局域网试听页（voice-lab）。
   */
  pitch?: number;
}

/**
 * 朗读一段中文。
 * 默认受音效开关约束（提示语语义：关卡完成/导航标签等，公共场合可一键静音）；
 * 传 { bypassMute: true } 则始终发声（学习内容语义：详情介绍/技能名/常用语）。
 * 返回 Promise（播完 resolve），便于"先英文后中文"串联不掐断。
 */
export async function speakZh(text: string, rate = 1, opts: SpeakZhOptions = {}): Promise<void> {
  if (!opts.bypassMute && !soundEnabled()) return;
  if (musicPlaying()) return; // 背景音乐门：TTS 会暂停 iOS 上的歌（见 musicPlaying 注释）
  await speakWithTTS(text, { rate, lang: "zh-CN", pitch: opts.pitch });
}

/* ---------- 乐乐鸟语音导览（Kid-First UI · P0） ---------- */
/**
 * 导览角色音色：比全站默认（1.1）更亮更快，一耳朵就听出"是乐乐鸟在带路"。
 * 与 useMascot 的 MASCOT_VOICE 同值（导出供测试与动画节奏对齐）。
 */
export const GUIDE_VOICE = { rate: 1.05, pitch: 1.4 } as const;

/**
 * 语音导览朗读（乐乐鸟）：固定角色音色 + 中文，语义同 speakZh——
 * 受音效总开关约束（`soundEnabled`）、背景音乐播放期间让位（iOS TTS 会暂停歌曲）。
 *
 * 返回是否真的发出了声音：静音 / 被音乐门拦下 → `false`。
 * 调用方据此退化为"只有字幕"（字幕与语音同文案），流程不阻塞。
 */
export async function speakGuide(text: string): Promise<boolean> {
  if (!text) return false;
  if (!soundEnabled()) return false;
  if (musicPlaying()) return false;
  await speakWithTTS(text, { rate: GUIDE_VOICE.rate, lang: "zh-CN", pitch: GUIDE_VOICE.pitch });
  return true;
}
