// @vitest-environment jsdom
/**
 * 安静模式（家长偏好）—— 只管"装饰动效"，不碰"结果反馈"
 *
 * 契约：
 *  1. 偏好写进 localStorage（刷新/换页后仍生效），同时落到 html[data-calm="1"]；
 *  2. calmEffective() 在"家长开了"或"系统开了 reduced-motion"时为 true ——
 *     canvas 礼花不归 CSS 管，必须由它拦；
 *  3. 关掉时把 data-calm 移除（不留空字符串属性，避免 [data-calm] 选择器误判）。
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { calmEffective, calmOn, initCalm, setCalm, systemReducedMotion, toggleCalm } from "../calm";

function mockReducedMotion(matches: boolean) {
  const listeners: Array<() => void> = [];
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: () => ({
      matches,
      addEventListener: (_: string, cb: () => void) => listeners.push(cb),
      removeEventListener: () => {},
    }),
  });
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.calm;
  calmOn.value = false;
  mockReducedMotion(false);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("services/calm", () => {
  it("默认关闭：无 data-calm，礼花放行（系统未要求减弱动态时）", () => {
    expect(initCalm()).toBe(false);
    expect(document.documentElement.dataset.calm).toBeUndefined();
    expect(calmEffective()).toBe(false);
  });

  it("打开：写 localStorage + html[data-calm=1]，calmEffective 为真", () => {
    setCalm(true);
    expect(localStorage.getItem("kids-english-calm-v1")).toBe("on");
    expect(document.documentElement.dataset.calm).toBe("1");
    expect(calmEffective()).toBe(true);
  });

  it("关闭：移除 data-calm（不是留个空属性）", () => {
    setCalm(true);
    setCalm(false);
    expect(localStorage.getItem("kids-english-calm-v1")).toBe("off");
    expect(document.documentElement.dataset.calm).toBeUndefined();
  });

  it("刷新后沿用上次选择（initCalm 读 localStorage）", () => {
    localStorage.setItem("kids-english-calm-v1", "on");
    expect(initCalm()).toBe(true);
    expect(document.documentElement.dataset.calm).toBe("1");
  });

  it("toggleCalm 返回切换后的状态", () => {
    expect(toggleCalm()).toBe(true);
    expect(toggleCalm()).toBe(false);
    expect(calmOn.value).toBe(false);
  });

  it("系统 reduced-motion 也算（CSS 管不到 canvas 礼花，只能靠 JS 判定）", () => {
    mockReducedMotion(true);
    expect(systemReducedMotion()).toBe(true);
    expect(calmEffective()).toBe(true);
    // 家长偏好本身没被改写
    expect(calmOn.value).toBe(false);
  });
});
