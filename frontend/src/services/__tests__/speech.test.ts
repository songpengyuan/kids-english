// @vitest-environment jsdom
/**
 * speech 语音工具的回归测试（2026-09-27 修复的两件事）：
 * 1. TTS 按语言选音色：此前 pickVoice 写死英文音色，中文朗读怪音/无声；
 * 2. speakZh 的静音语义：提示语受音效开关约束，学习内容（bypassMute）始终可读。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/** 必须在 import speech 之前注入浏览器 TTS stub（vi.hoisted 会提升到 import 之前） */
vi.hoisted(() => {
  const w = globalThis as unknown as {
    window?: Record<string, unknown>;
  };
  if (!w.window) return;
  const voices = [
    { lang: "en-US", name: "Google US English" },
    { lang: "zh-CN", name: "Microsoft Yaoyao - Chinese (Mainland)" },
  ];
  const captured: { u: any; at: number }[] = [];
  (w.window as any).__ttsCaptured = captured;
  (w.window as any).speechSynthesis = {
    getVoices: () => voices,
    // speaking/pending 要模拟真实浏览器：speak 期间为 true（决定 speakWithTTS
    // 走"同步发"还是"cancel+延迟"分支），cancel 中断当前发声
    speaking: false,
    pending: false,
    cancel: vi.fn(function (this: any) {
      (w.window as any).speechSynthesis.speaking = false;
      (w.window as any).speechSynthesis.pending = false;
    }),
    speak: (u: any) => {
      captured.push({ u, at: captured.length });
      (w.window as any).speechSynthesis.speaking = true;
      // 模拟浏览器异步播完（5ms 后触发 onend）
      setTimeout(() => {
        (w.window as any).speechSynthesis.speaking = false;
        try {
          u.onend?.();
        } catch {
          /* 忽略 */
        }
      }, 5);
    },
    onvoiceschanged: null,
  };
  (w.window as any).SpeechSynthesisUtterance = class {
    text: string;
    lang = "";
    voice: { lang: string; name: string } | null = null;
    rate = 1;
    pitch = 1;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  };
});

import { speak, speakZh, speakGuide, stopSpeaking, setPrerecordedEnabled, GUIDE_VOICE } from "../speech";
import { setSoundOn } from "../sound";

const cap = () => (globalThis as any).__ttsCaptured as { u: any; at: number }[];

describe("speech: TTS 语言选择", () => {
  beforeEach(() => {
    cap().length = 0;
    setSoundOn(true);
  });
  afterEach(() => setSoundOn(true));

  it("英文朗读（ttsOnly）选择英文音色", async () => {
    await speak("Ultraman Tiga", { ttsOnly: true });
    expect(cap().length).toBe(1);
    expect(cap()[0].u.lang).toBe("en-US");
    expect((cap()[0].u.voice as { lang: string }).lang.startsWith("en")).toBe(true);
  });

  it("中文朗读选择中文音色（回归：写死英文音色导致怪音/无声）", async () => {
    await speakZh("迪迦，复合型");
    expect(cap().length).toBe(1);
    expect(cap()[0].u.lang).toBe("zh-CN");
    expect((cap()[0].u.voice as { lang: string }).lang.startsWith("zh")).toBe(true);
  });

  it("pitch 透传：吉祥物角色音色（默认 1.1 不变，传参可抬高）", async () => {
    await speakZh("你好");
    expect(cap()[cap().length - 1].u.pitch).toBe(1.1); // 不传 = 全站历史听感
    await speakZh("没关系，再试一次！", 1.05, { pitch: 1.4 });
    expect(cap()[cap().length - 1].u.pitch).toBe(1.4); // 乐乐鸟
    expect(cap()[cap().length - 1].u.rate).toBe(1.05);
  });
});

describe("speech: speakGuide（乐乐鸟语音导览 · Kid-First P0）", () => {
  beforeEach(() => {
    cap().length = 0;
    setSoundOn(true);
  });
  afterEach(() => setSoundOn(true));

  it("固定角色音色：中文 + rate 1.05 / pitch 1.4（与全站默认 1.1 区分）", async () => {
    const ok = await speakGuide("今天去 Brown Bear 家！");
    expect(ok).toBe(true);
    expect(cap().length).toBe(1);
    const u = cap()[0].u;
    expect(u.text).toBe("今天去 Brown Bear 家！");
    expect(u.lang).toBe("zh-CN");
    expect(u.rate).toBe(GUIDE_VOICE.rate);
    expect(u.pitch).toBe(GUIDE_VOICE.pitch);
    expect((u.voice as { lang: string }).lang.startsWith("zh")).toBe(true);
  });

  it("空文案：直接返回 false，不发声音", async () => {
    expect(await speakGuide("")).toBe(false);
    expect(cap().length).toBe(0);
  });

  it("音效总开关静音：返回 false、只有字幕不出声", async () => {
    setSoundOn(false);
    expect(await speakGuide("点左边宝箱看宝贝")).toBe(false);
    expect(cap().length).toBe(0);
  });

  it("背景音乐播放期间让位（iOS TTS 会暂停歌曲）：返回 false 不发声", async () => {
    const { createPinia, setActivePinia } = await import("pinia");
    setActivePinia(createPinia());
    const { usePlayerStore } = await import("../../stores/player");
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const player = usePlayerStore();
    player.playSong(0);
    expect(await speakGuide("今天去 Brown Bear 家！")).toBe(false);
    expect(cap().length).toBe(0);
    player.playing = false;
    vi.restoreAllMocks();
  });
});

describe("speech: speakZh 静音语义", () => {
  beforeEach(() => {
    cap().length = 0;
    setSoundOn(true);
  });
  afterEach(() => setSoundOn(true));

  it("默认受音效开关约束（提示语语义：关卡完成/导航标签）", async () => {
    setSoundOn(false);
    await speakZh("关卡完成，太棒了");
    expect(cap().length).toBe(0);
  });

  it("bypassMute 时静音也朗读（学习内容语义：角色介绍/技能/常用语）", async () => {
    setSoundOn(false);
    await speakZh("为了宇宙的和平！", 1, { bypassMute: true });
    expect(cap().length).toBe(1);
  });

  it("stopSpeaking 会取消进行中的 TTS", () => {
    const cancel = vi.spyOn(globalThis.window.speechSynthesis as any, "cancel");
    speakZh("你好"); // 不 await，朗读进行中
    stopSpeaking();
    expect(cancel).toHaveBeenCalled();
  });
});

describe("speech: Chrome 竞态（点了 A 却听到 B）回归", () => {
  beforeEach(() => {
    cap().length = 0;
    setSoundOn(true);
  });
  afterEach(() => setSoundOn(true));

  it("快速连点：后到的请求接管，先到的被 cancel 掐断", async () => {
    const cancelSpy = vi.spyOn(globalThis.window.speechSynthesis as any, "cancel");
    const pA = speakZh("旧内容");
    const pB = speakZh("新内容");
    await Promise.all([pA, pB]);
    await new Promise((r) => setTimeout(r, 140));
    // 旧内容先同步发出（iOS Safari 要求 speak 在手势同步链内，过 setTimeout 就哑火），
    // 随即被新请求 cancel 中断，用户最终听到的是新内容
    expect(cap().filter((x) => x.u.text === "旧内容")).toHaveLength(1);
    expect(cap().filter((x) => x.u.text === "新内容")).toHaveLength(1);
    expect(cancelSpy).toHaveBeenCalled();
  });

  it("stopSpeaking 立即结算挂起的朗读 Promise（不等 12s 超时兜底）", async () => {
    const p = speakZh("内容");
    stopSpeaking();
    const result = await Promise.race([
      p.then(() => "resolved"),
      new Promise((r) => setTimeout(() => r("timeout"), 300)),
    ]);
    expect(result).toBe("resolved");
  });

  it("停止后再点：延迟窗口里绝无补发", async () => {
    speakZh("旧内容");
    stopSpeaking();
    const n = cap().length; // 旧内容同步发出过一次，已被 stopSpeaking 掐断
    await new Promise((r) => setTimeout(r, 100)); // 越过 60ms 延迟窗口
    expect(cap().length).toBe(n); // 没有任何补发冒出来
  });
});

describe("speech: mp3 3s 超时降级（声音系统重构 2026-10-12）", () => {
  /**
   * 挂起不发声的 Audio 假类：play() 永悬、不发 playing/timeupdate/error，
   * 模拟"mp3 加载卡住/404 未触发 onerror"场景；可手动 triggerPlaying 模拟正常出声。
   */
  class FakeAudio {
    static instances: FakeAudio[] = [];
    src = "";
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    listeners: Record<string, (() => void)[]> = {};
    constructor() {
      FakeAudio.instances.push(this);
    }
    addEventListener(type: string, fn: () => void) {
      (this.listeners[type] ||= []).push(fn);
    }
    play() {
      // 永不 resolve、不触发任何事件（= 资源挂起）
      return new Promise(() => {});
    }
    pause() {
      /* noop */
    }
    triggerPlaying() {
      for (const fn of this.listeners.playing || []) fn();
    }
  }

  beforeEach(() => {
    cap().length = 0;
    FakeAudio.instances.length = 0;
    setPrerecordedEnabled(true); // 该组用例测的是"mp3 优先"链路
    vi.stubGlobal("Audio", FakeAudio);
    vi.useFakeTimers();
  });
  afterEach(() => {
    setPrerecordedEnabled(false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("mp3 3 秒内未开始播放 → 降级原生 TTS（不再 10s 无条件算成功）", async () => {
    // l4 的 blue 在注册表有预生成 mp3（asset 拼接路径，不判存在）→ 走 playAudio
    const p = speak("blue", { lessonId: "l4", wordId: "blue" });
    // 播放链路在 60ms 延迟 speak 前，需要先推进过 playAudio 超时窗口
    await vi.advanceTimersByTimeAsync(3100);
    await p;
    // 超时降级：TTS 兜底发出声音
    expect(cap().map((x) => x.u.text)).toContain("blue");
  });

  it("开关关闭（显式）：直接原生 TTS，不创建 mp3 Audio、无加载等待", async () => {
    // 2026-11-15 起默认开（Ana 童声定版出货，见 speech.ts 注释）；本例锁定
    // "显式关"仍走得通——家长设备极端弱网时的逃生门
    setPrerecordedEnabled(false);
    const p = speak("blue", { lessonId: "l4", wordId: "blue" });
    await vi.advanceTimersByTimeAsync(200);
    await p;
    // 跳过 mp3：不创建 Audio，直接 TTS 发声
    expect(FakeAudio.instances).toHaveLength(0);
    expect(cap().map((x) => x.u.text)).toContain("blue");
  });

  it("mp3 3 秒内开始播放 → 保持 mp3，不降级 TTS", async () => {
    const p = speak("blue", { lessonId: "l4", wordId: "blue" });
    // 1s 内开始出声（playing 触发）
    await vi.advanceTimersByTimeAsync(100);
    FakeAudio.instances[0]?.triggerPlaying();
    await vi.advanceTimersByTimeAsync(4000);
    await p;
    // 已开始播放：全程不降级到 TTS
    expect(cap()).toHaveLength(0);
  });
});

describe("speech: 预生成 mp3 默认开关（2026-11-15 策略回切）", () => {
  /** 极简 Audio 桩：无条件计数（playAudio 是 new Audio() 后再赋 src） */
  class StubAudio {
    static instances: StubAudio[] = [];
    src = "";
    constructor() {
      StubAudio.instances.push(this);
    }
    play() {
      return Promise.resolve();
    }
    pause() {}
    addEventListener() {}
  }
  beforeEach(() => {
    vi.stubGlobal("Audio", StubAudio);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules(); // 下一个用例拿到干净模块（默认开关不被本组用例污染）
  });

  it("模块默认 = 开：点词直接创建 mp3 Audio（回归：Ana 定版童声曾因没人调 setPrerecordedEnabled(true) 从未出货）", async () => {
    vi.resetModules();
    const fresh = (await import("../speech")) as typeof import("../speech");
    fresh.speak("blue", { lessonId: "l4", wordId: "blue" });
    expect(StubAudio.instances.length).toBeGreaterThan(0);
    fresh.stopSpeaking();
    await vi.advanceTimersByTimeAsync(0);
  });
});
