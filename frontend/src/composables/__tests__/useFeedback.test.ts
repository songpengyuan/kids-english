// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

// 屏蔽真实音效/触觉，只验证语义映射被正确调用
vi.mock("../../services/effects", () => ({
  celebrate: vi.fn(),
  sfxCorrect: vi.fn(),
  sfxWrong: vi.fn(),
  sfxTap: vi.fn(),
  sfxMatch: vi.fn(),
  sfxChestOpen: vi.fn(),
  sfxCoin: vi.fn(),
}));
vi.mock("../../services/haptics", () => ({
  hapticTap: vi.fn(),
  hapticSuccess: vi.fn(),
  hapticWrong: vi.fn(),
  hapticMatch: vi.fn(),
  hapticCelebrate: vi.fn(),
  hapticChestOpen: vi.fn(),
  hapticCoin: vi.fn(),
}));

import { useFeedback } from "../useFeedback";
import * as fx from "../../services/effects";
import * as h from "../../services/haptics";

describe("useFeedback", () => {
  it("每种语义返回对应动画类", () => {
    const fb = useFeedback();
    expect(fb.tap().anim).toBe("anim-pop");
    expect(fb.correct().anim).toBe("anim-bounce");
    // 答错用"下沉 + 变淡"（anim-sink），不是抖动：抖动是惩罚语汇（见 useFeedback 注释）
    expect(fb.wrong().anim).toBe("anim-sink");
    expect(fb.celebrate().anim).toBe("anim-bounce");
  });

  it("answer(true) 走答对通路，answer(false) 走答错通路", () => {
    const fb = useFeedback();
    fb.answer(true);
    expect(fx.sfxCorrect).toHaveBeenCalled();
    fb.answer(false);
    expect(fx.sfxWrong).toHaveBeenCalled();
    // 答错不振（2026-12-17）：触觉只用来确认"做对了"，不用来惩罚
    expect(h.hapticWrong).not.toHaveBeenCalled();
  });

  it("触感只由音效层负责：本层绝不自己调 haptic（否则 Android 每次点击震两下）", () => {
    const fb = useFeedback();
    // 全量跑一遍所有语义，断言 haptics 一个都没被直接调用
    fb.tap();
    fb.correct();
    fb.wrong();
    fb.match();
    fb.celebrate();
    fb.chest();
    fb.coin();
    expect(h.hapticTap).not.toHaveBeenCalled();
    expect(h.hapticSuccess).not.toHaveBeenCalled();
    expect(h.hapticMatch).not.toHaveBeenCalled();
    expect(h.hapticCelebrate).not.toHaveBeenCalled();
    expect(h.hapticChestOpen).not.toHaveBeenCalled();
    expect(h.hapticCoin).not.toHaveBeenCalled();
    // 但音效层被正确调用（触感由它们内部带出）
    expect(fx.sfxTap).toHaveBeenCalled();
    expect(fx.sfxMatch).toHaveBeenCalled();
    expect(fx.sfxChestOpen).toHaveBeenCalled();
    expect(fx.sfxCoin).toHaveBeenCalled();
    expect(fx.celebrate).toHaveBeenCalled();
  });

  it("celebrate 走过关级通路（庆祝音效+礼花，内置三连触感），不是普通答对", () => {
    const fb = useFeedback();
    fb.celebrate();
    expect(fx.celebrate).toHaveBeenCalled();
    expect(fx.sfxCorrect).not.toHaveBeenCalled();
  });
});
