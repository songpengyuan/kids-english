/**
 * useAdvanceSoon —— "等一会儿再前进，但孩子一点就立刻前进"
 *
 * 为什么需要：答题后原来写 `later(advance, 780)`，孩子必须干等 0.4~1s，
 * 点哪儿都没反应。对 5 岁来说"点了没动静"比"动画慢"更伤手感；
 * 节奏应该由孩子的手决定，动画只是伴奏。
 *
 * 语义：
 * - `start(ms)`：ms 后自动前进；期间任意 pointerdown 立刻前进（只认第一次）。
 * - `cancel()`：撤掉计时器与监听（切题/卸载时调，避免串题）。
 * - 只认 pointerdown：手指落下就响应，比 click 早 ~60ms。
 * - 监听臂有 120ms 延迟，避开"触发这次结果"的那一下触摸的尾巴。
 */
import { onBeforeUnmount } from "vue";

export interface AdvanceSoon {
  /** 安排一次"自动前进 + 可被打断" */
  start: (ms: number) => void;
  /** 撤掉本次安排（不会触发前进） */
  cancel: () => void;
}

export function useAdvanceSoon(onAdvance: () => void, armDelayMs = 120): AdvanceSoon {
  let timer: number | null = null;
  let armTimer: number | null = null;
  let armed = false;
  let fired = true;

  function off() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (armTimer !== null) {
      window.clearTimeout(armTimer);
      armTimer = null;
    }
    window.removeEventListener("pointerdown", onPointer, true);
    armed = false;
  }

  function fire() {
    if (fired) return;
    fired = true;
    off();
    onAdvance();
  }

  function onPointer() {
    if (armed) fire();
  }

  function start(ms: number) {
    off();
    fired = false;
    timer = window.setTimeout(fire, ms);
    armTimer = window.setTimeout(() => {
      armed = true;
      armTimer = null;
      window.addEventListener("pointerdown", onPointer, true);
    }, armDelayMs);
  }

  function cancel() {
    off();
    fired = true;
  }

  onBeforeUnmount(off);

  return { start, cancel };
}
