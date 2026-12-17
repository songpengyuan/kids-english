// @vitest-environment jsdom
/**
 * 触感语义表测试：
 * 1) 每个语义的 pattern 唯一（语义之间必须"手感可分"，否则等于只有一个震动）；
 * 2) 语义函数确实把表里的 pattern 交给原生通路（不是各自写死一份）；
 * 3) 强度秩序：tap < match < success < celebrate（"越大的事，震感越重"）。
 */
import { afterEach, describe, expect, it, vi } from "vitest";

/** 每个用例重新 import：hasNativeVibrate 是在模块加载时算的 */
async function loadWithVibrate() {
  vi.resetModules();
  const vibrate = vi.fn((_p: number | number[]) => true);
  Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
  const mod = await import("../haptics");
  return { mod, vibrate };
}

afterEach(() => {
  Object.defineProperty(navigator, "vibrate", { value: undefined, configurable: true });
});

describe("HAPTIC_PATTERNS 语义表", () => {
  it("7 个语义的 pattern 两两不同（手感可分，才能表达不同事件）", async () => {
    const { mod } = await loadWithVibrate();
    const sigs = Object.entries(mod.HAPTIC_PATTERNS).map(([k, v]) => [k, JSON.stringify(v)]);
    const uniq = new Set(sigs.map(([, v]) => v));
    expect(uniq.size).toBe(sigs.length);
  });

  it("语义函数把表里的 pattern 原样交给原生通路", async () => {
    const { mod, vibrate } = await loadWithVibrate();
    mod.hapticTap();
    mod.hapticSuccess();
    mod.hapticWrong();
    mod.hapticMatch();
    mod.hapticCelebrate();
    mod.hapticChestOpen();
    mod.hapticCoin();
    expect(vibrate.mock.calls.map((c) => c[0])).toEqual([
      mod.HAPTIC_PATTERNS.tap,
      mod.HAPTIC_PATTERNS.success,
      mod.HAPTIC_PATTERNS.wrong,
      mod.HAPTIC_PATTERNS.match,
      mod.HAPTIC_PATTERNS.celebrate,
      mod.HAPTIC_PATTERNS.chestOpen,
      mod.HAPTIC_PATTERNS.coin,
    ]);
  });

  it("强度秩序：tap（最短）< match ≈ success < celebrate（最长），一件小事不该震得比过关还重", async () => {
    const { mod } = await loadWithVibrate();
    const total = (p: number | readonly number[]) =>
      Array.isArray(p) ? (p as readonly number[]).reduce((a, b) => a + b, 0) : (p as number);
    const t = total(mod.HAPTIC_PATTERNS.tap);
    const m = total(mod.HAPTIC_PATTERNS.match);
    const s = total(mod.HAPTIC_PATTERNS.success);
    const c = total(mod.HAPTIC_PATTERNS.celebrate);
    expect(t).toBeLessThan(m);
    expect(m).toBeLessThanOrEqual(s);
    expect(s).toBeLessThan(c);
    // 答错（家长门禁）要比"答对"重：确认失败是有意为之的重手感
    expect(total(mod.HAPTIC_PATTERNS.wrong)).toBeGreaterThan(mod.HAPTIC_PATTERNS.tap);
  });
});
