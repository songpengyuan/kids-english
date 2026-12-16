/**
 * useMotion —— 命令式弹性反馈的统一入口（基于 motion-v）
 *
 * 论点：组件里不要各自手写 animate() 的曲线参数，否则"统一交互"很快又分叉；
 * 这里把所有命令式动效收口到 SPRING / TWEEN 预设，并统一处理减弱动效：
 *
 *   const { spring, wiggle } = useMotion();
 *   spring(el, { scale: 1.08 }, "pop");   // 按下/奖励
 *   wiggle(el);                          // 点击摇摆（替代 animate.css tada）
 *
 * 减弱动效：用 @vueuse/core 的 usePreferredReducedMotion（Vue 生态标准手势 /
 * 媒体查询工具集），系统开启「减弱动态效果」时直接跳过命令式动画。
 * 声明式 <Motion> 由 App.vue 的 <MotionConfig reduced-motion="user"> 统一兜底。
 */
import { computed } from "vue";
import { animate } from "motion-v";
import type { Transition } from "motion-v";
import { usePreferredReducedMotion } from "@vueuse/core";
import { SPRING, TWEEN, WIGGLE_KEYFRAMES, type SpringKey } from "../lib/motion";

export type MotionFrames = Record<string, number | string | number[] | string[]>;

export function useMotion() {
  const preferred = usePreferredReducedMotion();
  const reduced = computed(() => preferred.value === "reduce");

  /** 播放一段关键帧动画（底层 motion-v animate）；减弱动效时静默跳过 */
  function play(el: Element | null | undefined, keyframes: MotionFrames, transition: Transition) {
    if (!el || reduced.value) return;
    animate(el, keyframes as never, transition as never);
  }

  /** 按语义播放弹簧动画：预设来自 lib/motion.ts 的 SPRING */
  function spring(el: Element | null | undefined, keyframes: MotionFrames, preset: SpringKey = "pop") {
    play(el, keyframes, SPRING[preset]);
  }

  /** 点击摇摆（WordCard 等点读反馈的统一样式） */
  function wiggle(el: Element | null | undefined) {
    play(el, WIGGLE_KEYFRAMES as MotionFrames, TWEEN.wiggle);
  }

  return { reduced, play, spring, wiggle };
}
