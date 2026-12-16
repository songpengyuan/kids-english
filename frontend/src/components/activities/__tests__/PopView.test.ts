// @vitest-environment jsdom
/**
 * 戳泡泡 PopView（2026-12-09 游戏关）行为回归。
 *
 * 这个关卡的全部价值在"动作反馈"，所以测的就是反馈，而不是再测一遍出题：
 *  1. 戳对 → 那颗泡泡炸开（.popped），**自动**进下一题（不出现"继续"按钮）；
 *  2. 戳错 → 只瘪一下（.wob）后恢复，泡泡不消失（不能靠排除法白拿答案），题目不推进；
 *  3. 全部答完 → emit done，一遍过 = 3 星。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import type { VueWrapper } from "@vue/test-utils";

vi.mock("../../../services/speech", () => ({ speak: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../../services/effects", () => ({
  sfxPop: vi.fn(),
  sfxWrong: vi.fn(),
  sfxTap: vi.fn(),
}));
vi.mock("../../../stores/progress", () => ({
  useProgressStore: () => ({
    recordWord: vi.fn(),
    recordDimension: vi.fn(),
    addSpeakAttempt: vi.fn(),
    addDailyActivity: vi.fn(),
    setGameStars: vi.fn(),
  }),
}));

import { speak } from "../../../services/speech";
import { sfxPop } from "../../../services/effects";
import PopView from "../PopView.vue";
import type { Word } from "../../../data/lessons";

function makeWords(n: number): Word[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `w${i}`,
    en: `word${i}`,
    zh: `词${i}`,
    emoji: "🙂",
    lessonId: "l-test",
    image: `/w${i}.png`,
  })) as unknown as Word[];
}

function mountPop(n = 5) {
  return mount(PopView, {
    props: { words: makeWords(n) },
    global: { stubs: { "router-link": true } },
  });
}

/** 当前题的正确词：Voice 是题目唯一的朗读源（错选才读别的人，取最新一次即可） */
function currentTarget(): string {
  const calls = (speak as unknown as { mock: { calls: unknown[][] } }).mock.calls;
  return calls[calls.length - 1][0] as string;
}

function bubbleOf(w: ReturnType<typeof mount>, en: string) {
  const b = w.findAll(".bubble").find((x) => x.attributes("aria-label") === en);
  expect(b, `泡泡 ${en}`).toBeTruthy();
  return b!;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

/** 进度改成 HUD 里的种子点（点亮数 = 已答对题数），不再有 "1 / 5" 文本 */
function expectSeeds(w: VueWrapper, done: number) {
  const seeds = w.findAll(".ghud-seeds i");
  expect(seeds).toHaveLength(5);
  expect(seeds.filter((n) => n.classes("on"))).toHaveLength(done);
}

describe("PopView 戳泡泡", () => {
  it("题目一进来就朗读，4 颗泡泡对应 4 个选项", async () => {
    const w = mountPop(5);
    await vi.advanceTimersByTimeAsync(400);
    expect(w.findAll(".bubble")).toHaveLength(4);
    expect(speak).toHaveBeenCalled();
    expectSeeds(w, 0);
  });

  it("戳对 → 泡泡炸开，820ms 后自动进下一题（没有「继续」按钮）", async () => {
    const w = mountPop(5);
    await vi.advanceTimersByTimeAsync(400);

    const target = currentTarget();
    const b = bubbleOf(w, target);
    await b.trigger("click");
    await w.vm.$nextTick();

    expect(b.classes()).toContain("popped");
    expect(sfxPop).toHaveBeenCalled();
    // 不设"继续"：戳破即走，孩子在这一点上不用做第二次决定
    expect(w.findAll("button").some((x) => x.text().includes("继续"))).toBe(false);
    expectSeeds(w, 0);

    await vi.advanceTimersByTimeAsync(830);
    expectSeeds(w, 1);
  });

  it("戳错 → 只瘪一下（.wob）不消失、不换题，也不揭示答案", async () => {
    const w = mountPop(5);
    await vi.advanceTimersByTimeAsync(400);

    const target = currentTarget();
    const wrong = w.findAll(".bubble").find((x) => x.attributes("aria-label") !== target)!;
    await wrong.trigger("click");
    await w.vm.$nextTick();

    expect(wrong.classes()).toContain("wob");
    expect(wrong.classes()).not.toContain("popped");
    // 泡泡还在，选项也没减少（排除法在这里不成立）
    expect(w.findAll(".bubble")).toHaveLength(4);
    expectSeeds(w, 0);

    // 620ms 后恢复原状，可以再戳
    await vi.advanceTimersByTimeAsync(700);
    expect(wrong.classes()).not.toContain("wob");
    expectSeeds(w, 0);
  });

  it("全部戳完 → emit done，一遍过 3 星", async () => {
    const w = mountPop(4);

    for (let guard = 0; guard < 20 && !w.emitted("done"); guard++) {
      // 每题进来 350ms 后自动读题：等它读完再取 target（否则拿到的是上一题的朗读）
      await vi.advanceTimersByTimeAsync(400);
      const target = currentTarget();
      await bubbleOf(w, target).trigger("click");
      await vi.advanceTimersByTimeAsync(830);
    }

    const done = w.emitted("done");
    expect(done).toBeTruthy();
    expect(done![0][0]).toBe(3);
  });
});
