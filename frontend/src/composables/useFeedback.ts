/**
 * useFeedback —— 统一反馈层（儿童组件设计原则 2.2「强反馈」的落地）
 *
 * 迁移后的交互组件不再各处手写「动画 class + haptic + 音效」三行，
 * 而是按**语义**调一个函数，保证同类事件反馈完全一致：
 *
 *   const fb = useFeedback();
 *   function onAnswer(ok: boolean) {
 *     fb.answer(ok);            // 答对/答错：弹跳 + 触觉 + 音效，强度按语义
 *   }
 *   function onTap() { fb.tap(); }
 *
 * 设计约束：
 * - 音效内部已由 services/effects.ts 读 soundOn 开关，静音家长一键生效，这里不改。
 * - 触觉走白名单机制（services/haptics.ts）：对关键导航不标注 data-haptic，
 *   本 composable 只提供**主动触发**，不擅自给 DOM 挂开关。
 * - 动画类名由组件自己消费（把 feedback.class 拼进 :class）；本层只给名字，
 *   不碰 DOM，保持可在 jsdom 单测里直接断言。
 */
import {
  celebrate,
  sfxCorrect,
  sfxWrong,
  sfxTap,
  sfxMatch,
  sfxChestOpen,
  sfxCoin,
} from "../services/effects";
import {
  hapticTap,
  hapticSuccess,
  hapticMatch,
  hapticCelebrate,
  hapticChestOpen,
  hapticCoin,
} from "../services/haptics";

export type FeedbackKind =
  | "tap"
  | "correct"
  | "wrong"
  | "match"
  | "celebrate"
  | "chest"
  | "coin";

/** 反馈语义 → 视觉动画类（时长走 base.css 的 .anim-*，已处理 reduced-motion）
 * 答错用 anim-sink（下沉 2px + 变淡 160ms）而不是 anim-shake：
 * 抖动是"东西被撞坏了"的惩罚语汇，孩子会读成"它在生气"；
 * 下沉像把卡片轻轻放回桌面，传达的是"不是这张"。 */
const ANIM: Record<FeedbackKind, string> = {
  tap: "anim-pop",
  correct: "anim-bounce",
  wrong: "anim-sink",
  match: "anim-pop",
  celebrate: "anim-bounce",
  chest: "anim-pop",
  coin: "anim-fade-up",
};

export interface Feedback {
  kind: FeedbackKind;
  /** 供组件拼进 :class 的动画类名 */
  anim: string;
}

export function useFeedback() {
  /** 触发一类反馈，返回描述供组件拼动画类 */
  function fire(kind: FeedbackKind): Feedback {
    switch (kind) {
      case "tap":
        hapticTap();
        sfxTap();
        break;
      case "correct":
        hapticSuccess();
        sfxCorrect();
        break;
      case "wrong":
        // 不振：答错还要手机"嗡"一下，对儿童是纯惩罚信号；视觉+音效足够说明问题
        sfxWrong();
        break;
      case "match":
        hapticMatch();
        sfxMatch();
        break;
      case "celebrate":
        hapticCelebrate();
        celebrate();
        break;
      case "chest":
        hapticChestOpen();
        sfxChestOpen();
        break;
      case "coin":
        hapticCoin();
        sfxCoin();
        break;
    }
    return { kind, anim: ANIM[kind] };
  }

  return {
    fire,
    tap: () => fire("tap"),
    correct: () => fire("correct"),
    wrong: () => fire("wrong"),
    match: () => fire("match"),
    celebrate: () => fire("celebrate"),
    chest: () => fire("chest"),
    coin: () => fire("coin"),
    /** 答题对错一步到位 */
    answer: (ok: boolean) => fire(ok ? "correct" : "wrong"),
  };
}
