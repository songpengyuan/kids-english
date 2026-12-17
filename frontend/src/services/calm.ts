/**
 * 安静模式（家长侧动效开关）
 *
 * 和系统级的 `prefers-reduced-motion` 不是一回事：
 * - 系统级：设备全局设置，孩子平板上一般没人开；
 * - 安静模式：本应用内的偏好，家长在"我的 → 设置"里一键打开，
 *   关掉所有装饰性循环动效（飘浮、摇摆、花粉、星空、礼花），
 *   但保留"答对/答错"这类**传达结果的**反馈动画——结果必须看得见。
 *
 * 落地点：
 * 1. `html[data-calm="1"]` → base.css 里把 ambient 循环动画停下（一次性反馈不受影响）；
 * 2. `calmEffective()` → effects.ts 的礼花（canvas 层，CSS 管不到）在这里判断。
 *
 * 偏好存 kids-english-calm-v1，与声音开关、主题各自独立。
 */
import { ref } from "vue";

const KEY = "kids-english-calm-v1";

function read(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

/** 安静模式是否由家长手动打开（响应式，供设置页开关绑定） */
export const calmOn = ref(read());

function apply(on: boolean) {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.dataset.calm = "1";
  else delete document.documentElement.dataset.calm;
}

/** 模块加载时应用一次（main.ts 里紧跟 initTheme 调用），避免首屏闪一下飘浮。
 *  每次调用都重读 localStorage：同设备多标签页、或上一会话改过开关时，
 *  内存里的 ref 可能落后于磁盘上的偏好。 */
export function initCalm(): boolean {
  calmOn.value = read();
  apply(calmOn.value);
  return calmOn.value;
}

export function setCalm(on: boolean) {
  calmOn.value = on;
  apply(on);
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* 无痕模式写入失败，本次会话内仍生效 */
  }
}

export function toggleCalm(): boolean {
  setCalm(!calmOn.value);
  return calmOn.value;
}

/** 系统级"减弱动态效果" */
export function systemReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 对 canvas / JS 驱动动效（礼花、rAF 礼花雨）的有效判定：
 * 家长开了安静模式，或系统开了减弱动态，都不放礼花。
 */
export function calmEffective(): boolean {
  return calmOn.value || systemReducedMotion();
}
