// @vitest-environment jsdom
/**
 * 统一动效层契约：命令式动画必须走 lib/motion 的预设（不能各自传曲线），
 * 且系统开启「减弱动态效果」时静默跳过。
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const animateMock = vi.fn();
let preferred: { value: "reduce" | "no-preference" } = { value: "no-preference" };
vi.mock("motion-v", () => ({
  animate: (...args: unknown[]) => animateMock(...args),
}));
vi.mock("@vueuse/core", () => ({
  usePreferredReducedMotion: () => preferred,
}));

import { useMotion } from "../useMotion";
import { SPRING, TWEEN } from "../../lib/motion";

describe("useMotion", () => {
  beforeEach(() => {
    animateMock.mockClear();
    preferred = { value: "no-preference" };
  });

  it("spring 使用统一预设而不是临时曲线", () => {
    const { spring } = useMotion();
    const el = document.createElement("div");
    spring(el, { scale: 1.08 }, "jelly");
    expect(animateMock).toHaveBeenCalledTimes(1);
    const [target, keyframes, transition] = animateMock.mock.calls[0];
    expect(target).toBe(el);
    expect(keyframes).toEqual({ scale: 1.08 });
    expect(transition).toEqual(SPRING.jelly);
  });

  it("wiggle 用点击摇摆关键帧 + TWEEN.wiggle", () => {
    const { wiggle } = useMotion();
    const el = document.createElement("div");
    wiggle(el);
    const [, keyframes, transition] = animateMock.mock.calls[0];
    expect(keyframes).toHaveProperty("rotate");
    expect(keyframes).toHaveProperty("scale");
    expect(transition).toEqual(TWEEN.wiggle);
  });

  it("系统减弱动效时跳过动画", () => {
    preferred = { value: "reduce" };
    const { spring, wiggle } = useMotion();
    const el = document.createElement("div");
    spring(el, { scale: 1.1 }, "pop");
    wiggle(el);
    expect(animateMock).not.toHaveBeenCalled();
  });
});
