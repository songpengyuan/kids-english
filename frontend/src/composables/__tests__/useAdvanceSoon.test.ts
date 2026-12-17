// @vitest-environment jsdom
/**
 * useAdvanceSoon —— "读完再走，但孩子一点就立刻走"
 *
 * 这是本轮"等待可打断"的唯一实现点：四个玩法的 `later(advance, …)` 都换成它。
 * 三条契约必须成立，否则会变成"点了没反应"或"点一下跳两题"：
 *  1. 到点自动前进；
 *  2. 期间 pointerdown 立即前进（只前进一次）；
 *  3. 臂延迟内的那一下不算（那是"触发这次结果"的手指，不是"我想继续"）。
 */
import { describe, expect, it, vi, beforeEach, afterEach, type Mock } from "vitest";
import { defineComponent } from "vue";
import { mount } from "@vue/test-utils";
import { useAdvanceSoon, type AdvanceSoon } from "../useAdvanceSoon";

let soon: AdvanceSoon;
let onAdvance: Mock<() => void>;

function mountSoon() {
  const Comp = defineComponent({
    setup() {
      soon = useAdvanceSoon(onAdvance);
      return () => null;
    },
  });
  return mount(Comp);
}

function tap() {
  window.dispatchEvent(new Event("pointerdown"));
}

beforeEach(() => {
  vi.useFakeTimers();
  onAdvance = vi.fn<() => void>();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useAdvanceSoon", () => {
  it("到点自动前进，且只前进一次", () => {
    mountSoon();
    soon.start(700);
    vi.advanceTimersByTime(699);
    expect(onAdvance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onAdvance).toHaveBeenCalledTimes(1);
    // 计时器已清：再等也不会触发第二次
    vi.advanceTimersByTime(2000);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("等待期间 pointerdown 立即前进（不用等那 700ms）", () => {
    mountSoon();
    soon.start(700);
    vi.advanceTimersByTime(150); // 过臂延迟
    expect(onAdvance).not.toHaveBeenCalled();
    tap();
    expect(onAdvance).toHaveBeenCalledTimes(1);
    // 原本的计时器已经被撤掉，不会重复前进
    vi.advanceTimersByTime(2000);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("臂延迟内的 pointerdown 不算（那是触发结果的那一下手指）", () => {
    mountSoon();
    soon.start(700);
    vi.advanceTimersByTime(60);
    tap();
    expect(onAdvance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(700);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("cancel 之后既不自动前进，也不再被点击打断", () => {
    mountSoon();
    soon.start(700);
    soon.cancel();
    vi.advanceTimersByTime(2000);
    tap();
    expect(onAdvance).not.toHaveBeenCalled();
  });

  it("重复 start 以最后一次为准（切题时不会出现两条计时线）", () => {
    mountSoon();
    soon.start(700);
    vi.advanceTimersByTime(400);
    soon.start(700);
    vi.advanceTimersByTime(500); // 距第一次 900ms，但第二次才走 500ms
    expect(onAdvance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });
});
