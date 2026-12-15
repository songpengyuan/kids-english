// @vitest-environment jsdom
/**
 * 关卡答题反馈（useGameFeedback）：连对计数、夸奖轮转不重复、答错清零、
 * 自动收起与换关 reset 清定时器。纯逻辑层，不依赖组件与音频。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGameFeedback } from "../useGameFeedback";

describe("useGameFeedback · 关卡反馈状态", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameFeedback().reset();
  });
  afterEach(() => {
    useGameFeedback().reset();
    vi.useRealTimers();
  });

  it("答对：连对递增、返回新连对数、夸奖轮转相邻不重复且带英文小字", () => {
    const fb = useGameFeedback();
    expect(fb.combo.value).toBe(0);
    const firstCombo = fb.correct();
    expect(firstCombo).toBe(1);
    expect(fb.combo.value).toBe(1);
    const first = fb.praise.value!;
    expect(first.tone).toBe("ok");
    expect(first.text).toBeTruthy();
    expect(first.sub).toBeTruthy();

    const secondCombo = fb.correct();
    expect(secondCombo).toBe(2);
    const second = fb.praise.value!;
    expect(second.id).toBeGreaterThan(first.id);
    expect(second.text).not.toBe(first.text);
    expect(fb.bestCombo.value).toBe(2);
  });

  it("自定义文案：只传中文时不含英文小字；两者都传就都显示", () => {
    const fb = useGameFeedback();
    fb.correct("打中啦！");
    expect(fb.praise.value?.text).toBe("打中啦！");
    expect(fb.praise.value?.sub).toBe("");

    fb.correct("打中啦！", "Great shot!");
    expect(fb.praise.value?.text).toBe("打中啦！");
    expect(fb.praise.value?.sub).toBe("Great shot!");
  });

  it("答错：连对清零、给温柔提示、miss 计数递增（用于重播暖色描边）", () => {
    const fb = useGameFeedback();
    fb.correct();
    fb.correct();
    const pulses = fb.pulse.value;
    const misses = fb.miss.value;
    fb.wrong();
    expect(fb.combo.value).toBe(0);
    expect(fb.praise.value?.tone).toBe("bad");
    expect(fb.praise.value?.text).toBeTruthy();
    expect(fb.pulse.value).toBe(pulses);
    expect(fb.miss.value).toBe(misses + 1);
    // 连对清零后重新答对 = 1
    expect(fb.correct()).toBe(1);
  });

  it("夸奖自动收起（760ms）；答错提示停留更短（640ms）", () => {
    const fb = useGameFeedback();
    fb.correct();
    vi.advanceTimersByTime(700);
    expect(fb.praise.value).not.toBeNull();
    vi.advanceTimersByTime(80);
    expect(fb.praise.value).toBeNull();

    fb.wrong("再瞄一下～", "Aim again");
    expect(fb.praise.value?.text).toBe("再瞄一下～");
    expect(fb.praise.value?.sub).toBe("Aim again");
    vi.advanceTimersByTime(650);
    expect(fb.praise.value).toBeNull();
  });

  it("reset（换关）：立即清空夸奖与连对，并取消挂起的收起定时器", () => {
    const fb = useGameFeedback();
    fb.correct();
    fb.correct();
    expect(fb.combo.value).toBe(2);
    fb.reset();
    expect(fb.praise.value).toBeNull();
    expect(fb.combo.value).toBe(0);
    // 旧定时器不会再改状态（防跨关吞掉新关的第一条夸奖）
    fb.correct("新关第一下");
    vi.advanceTimersByTime(400);
    expect(fb.praise.value?.text).toBe("新关第一下");
  });
});
