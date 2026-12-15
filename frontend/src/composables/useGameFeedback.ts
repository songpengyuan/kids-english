/**
 * 关卡答题反馈（全局一层，跨所有玩法统一）。
 *
 * 为什么需要它：此前各玩法的"答对/答错"反馈各写各的 —— 戳泡泡炸颗泡泡、
 * 打地鼠震一下、转盘只是叮一声，没有一处统一的"答对了"大字确认；孩子答对后
 * 目光还停在原地、不确定自己是不是做对了（尤其一次性全收起、没给口头确认的关）。
 *
 * 形态：
 *  - correct()：连对 +1，选一条不重复的夸奖（中文大字 + 英文小字），同时点亮
 *    全屏柔光与星屑；配 sfxCorrect(combo) 连对升调。
 *  - wrong()：连对清零，给一句温柔提示（不否定、不扣星）；配 sfxWrong()。
 *  - 文案轮转而不是纯随机（同一会话里不连续重复同一句），孩子每次都能听到
 *    "这次又是什么夸法"的小惊喜（与 celebrate 三形态轮换同一设计语言）。
 *
 * 展示层是 FeedbackLayer.vue（LessonView 里挂一份，pointer-events:none 不挡触控）。
 * 本模块只存模块级轻状态，不依赖 Pinia / 路由，组件单测里可直接 import。
 */
import { readonly, ref } from "vue";

export type FeedbackTone = "ok" | "bad";

export interface GamePraise {
  /** 递增 id：同一位置连续两次夸奖也能重播入场动画 */
  id: number;
  text: string;
  sub: string;
  tone: FeedbackTone;
}

const OK_LINES: ReadonlyArray<{ text: string; sub: string }> = [
  { text: "太棒了！", sub: "Great job!" },
  { text: "真厉害！", sub: "Awesome!" },
  { text: "答对啦！", sub: "That's right!" },
  { text: "好耳朵！", sub: "Good listening!" },
  { text: "完美！", sub: "Perfect!" },
];

const BAD_LINES: ReadonlyArray<{ text: string; sub: string }> = [
  { text: "再试一次", sub: "Almost there" },
  { text: "再听听看", sub: "Listen again" },
  { text: "没关系，再来", sub: "You can do it" },
];

/** 夸奖停留时长（略短于多数玩法的自动进题延迟，不糊到下一题） */
const OK_HOLD_MS = 760;
const BAD_HOLD_MS = 640;

const praise = ref<GamePraise | null>(null);
/** 每答对一次 +1：FeedbackLayer 用它重播全屏柔光 */
const pulse = ref(0);
/** 每答错一次 +1：FeedbackLayer 用它重播暖色描边 */
const miss = ref(0);
const combo = ref(0);
const bestCombo = ref(0);

let seq = 0;
let okIdx = 0;
let badIdx = 0;
let holdTimer: ReturnType<typeof setTimeout> | null = null;

function holdThenClear(ms: number) {
  if (holdTimer !== null) clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    holdTimer = null;
    praise.value = null;
  }, ms);
}

export function useGameFeedback() {
  /**
   * 答对：返回新的连对次数（可传给 sfxCorrect(combo) / sfxPop(combo) 升调）。
   * @param text 自定义夸奖（如「打中啦！」）；不传用轮转夸奖库
   * @param sub 自定义英文小字（传了 text 不传 sub 则不显示小字）
   */
  function correct(text?: string, sub?: string): number {
    combo.value += 1;
    if (combo.value > bestCombo.value) bestCombo.value = combo.value;
    const line = OK_LINES[okIdx++ % OK_LINES.length];
    praise.value = {
      id: ++seq,
      text: text ?? line.text,
      sub: sub ?? (text ? "" : line.sub),
      tone: "ok",
    };
    pulse.value += 1;
    holdThenClear(OK_HOLD_MS);
    return combo.value;
  }

  /** 答错：连对清零，给一句温柔提示 */
  function wrong(text?: string, sub?: string): void {
    combo.value = 0;
    const line = BAD_LINES[badIdx++ % BAD_LINES.length];
    praise.value = {
      id: ++seq,
      text: text ?? line.text,
      sub: sub ?? (text ? "" : line.sub),
      tone: "bad",
    };
    miss.value += 1;
    holdThenClear(BAD_HOLD_MS);
  }

  /** 换关/离开玩法时清干净（连对不跨关继承） */
  function reset(): void {
    combo.value = 0;
    praise.value = null;
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  return {
    praise: readonly(praise),
    pulse: readonly(pulse),
    miss: readonly(miss),
    combo: readonly(combo),
    bestCombo: readonly(bestCombo),
    correct,
    wrong,
    reset,
  };
}
