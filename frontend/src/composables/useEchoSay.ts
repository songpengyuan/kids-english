/**
 * 游戏关「回声」：拍中/拼好一只动物后，让孩子对着**刚出现的那只**说一遍。
 *
 * 与点读卡的 useWhisperPrompt 区别：
 *  - 不轮换选词，只听调用方指定的那一个（就是刚才拍中的），所以叫「回声」；
 *  - 由玩法驱动（答对即触发），孩子不需要主动点麦克风；
 *  - 结果只有 good / soft 两档，**从不打断、从不扣星**：软提示后照样继续下一题。
 *
 * 为什么要有它：现有开口只发生在「跟我读」和点读轻跟读，日常刷关一个词都不用说，
 * 孩子练的是"听音指图"，不是"开口"。把回声挂进游戏关，一局 12 题就有 12 次开口。
 *
 * 设备不支持 ASR（iOS Safari / 桌面 Safari）时 visible=false，视图完全不渲染，
 * 玩法退回「听一遍就过」，行为与旧版一致。
 */
import { computed, getCurrentInstance, onBeforeUnmount, ref } from "vue";
import { speak, stopSpeaking } from "../services/speech";
import { asrSupported, createWordRecognizer, gradeScore, scorePronunciation } from "../utils/speechScore";
import type { Word } from "../data/lessons";

export type EchoPhase = "idle" | "listening" | "good" | "soft";
export type EchoKind = "good" | "soft";

/** 示范起声后再开麦：避免把 TTS 人声录进识别结果 */
const DEMO_GAP_MS = 620;
/** 单轮最长收音：说完了会自己停，说不出来也别让孩子干等 */
const LISTEN_MS = 3000;
/** 反馈停留：够看清"说对了"，又不拖节奏 */
const SETTLE_MS = 900;

export interface EchoHooks {
  /** 完成一次真实张口尝试（no-speech/网络/权限不算）→ 今日开口 +1 */
  onAttempt?: (w: Word) => void;
  /** 本轮落定，视图据此继续下一题 */
  onSettle?: (kind: EchoKind, w: Word) => void;
}

export function useEchoSay(hooks: EchoHooks = {}) {
  const supported = asrSupported();
  const hidden = ref(false);
  const phase = ref<EchoPhase>("idle");
  const target = ref<Word | null>(null);

  let recognizer: ReturnType<typeof createWordRecognizer> | null = null;
  let demoTimer: ReturnType<typeof setTimeout> | null = null;
  let listenTimer: ReturnType<typeof setTimeout> | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;

  /** 设备不支持 / 运行期失败（无权限、网络）→ 视图隐藏入口 */
  const visible = computed(() => supported && !hidden.value);
  const listening = computed(() => phase.value === "listening" || phase.value === "idle");

  function clearTimers() {
    if (demoTimer) clearTimeout(demoTimer);
    if (listenTimer) clearTimeout(listenTimer);
    if (settleTimer) clearTimeout(settleTimer);
    demoTimer = listenTimer = settleTimer = null;
  }

  function release(abort: boolean) {
    if (!recognizer) return;
    if (abort) recognizer.abort();
    recognizer = null;
  }

  function reset() {
    clearTimers();
    release(true);
    phase.value = "idle";
    target.value = null;
  }

  function settle(kind: EchoKind, count: boolean, w: Word) {
    phase.value = kind;
    if (count) hooks.onAttempt?.(w);
    hooks.onSettle?.(kind, w);
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(reset, SETTLE_MS);
  }

  function beginListen(w: Word) {
    let my: ReturnType<typeof createWordRecognizer>;
    try {
      my = createWordRecognizer(w.en);
    } catch {
      hidden.value = true;
      reset();
      return;
    }
    recognizer = my;
    phase.value = "listening";
    my.onFinish((err: string | null, alternatives: string[]) => {
      if (recognizer !== my) return; // 迟到/被替换的旧结果一律丢弃
      recognizer = null;
      if (err === "not-allowed" || err === "service-not-allowed" || err === "network") {
        // 麦克风被拒 / 网络断：本轮直接跳过，别把孩子晾在这里等
        hidden.value = true;
        phase.value = "soft";
        hooks.onSettle?.("soft", w);
        return;
      }
      if (err === "no-speech") {
        settle("soft", false, w); // 没出声：不计数，温柔提示后继续
        return;
      }
      const { score } = scorePronunciation(w.en, alternatives);
      const g = gradeScore(score);
      // retry 也算真实张口：计入今日开口；反馈走 soft，不判错
      settle(g === "retry" ? "soft" : "good", true, w);
    });
    my.start();
    if (listenTimer) clearTimeout(listenTimer);
    listenTimer = setTimeout(() => {
      if (recognizer === my) my.stop();
    }, LISTEN_MS);
  }

  /**
   * 对指定词发起一次回声。返回 false 表示设备不支持（调用方按旧流程继续）。
   */
  function say(w: Word): boolean {
    if (!visible.value) return false;
    clearTimers();
    release(true);
    target.value = w;
    phase.value = "listening";
    stopSpeaking();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
    demoTimer = setTimeout(() => beginListen(w), DEMO_GAP_MS);
    return true;
  }

  function cleanup() {
    reset();
  }

  // 单测里直接在组件外调用时没有实例，跳过注册（生产里永远有）
  if (getCurrentInstance()) onBeforeUnmount(cleanup);

  return { visible, phase, target, listening, say, cancel: reset };
}