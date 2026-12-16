// @vitest-environment jsdom
/**
 * 彩虹单词炮：转炮管瞄准 → 发射。
 *  1. 对准目标发射 → .hit + 炮口 .firing，自动进下一题；
 *  2. 对准错误气球发射 → .wob，气球不消失；
 *  3. 全部打完 → emit done，一遍过 3 星。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import type { VueWrapper } from "@vue/test-utils";

vi.mock("../../../services/speech", () => ({ speak: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../../services/effects", () => ({
  sfxPop: vi.fn(),
  sfxWrong: vi.fn(),
  sfxTap: vi.fn(),
  sfxFire: vi.fn(),
  sfxAim: vi.fn(),
  celebrate: vi.fn(),
}));
vi.mock("../../../services/haptics", () => ({
  hapticSuccess: vi.fn(),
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
import { sfxAim, sfxPop } from "../../../services/effects";
import CannonView from "../CannonView.vue";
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

function mountCannon(n = 5) {
  return mount(CannonView, {
    props: { words: makeWords(n) },
    global: { stubs: { "router-link": true } },
  });
}

function currentTarget(): string {
  const calls = (speak as unknown as { mock: { calls: unknown[][] } }).mock.calls;
  return calls[calls.length - 1][0] as string;
}

function balloonOf(w: ReturnType<typeof mount>, en: string) {
  const b = w.findAll(".balloon").find((x) => x.attributes("aria-label") === en);
  expect(b, `气球 ${en}`).toBeTruthy();
  return b!;
}

async function nudgeOnce(w: VueWrapper, dir: "左" | "右") {
  const btn = w.find(`[aria-label="炮管往${dir}"]`);
  await btn.trigger("pointerdown");
  await btn.trigger("pointerup");
  await w.vm.$nextTick();
}

async function aimAt(w: VueWrapper, en: string) {
  const want = Number(balloonOf(w, en).attributes("data-aim"));
  expect(Number.isFinite(want), `data-aim for ${en}`).toBe(true);
  for (let i = 0; i < 32; i++) {
    const cur = Number(w.find(".cannon-rig").attributes("data-aim-deg"));
    if (Math.abs(cur - want) <= 8) return;
    if (cur < want) await nudgeOnce(w, "右");
    else await nudgeOnce(w, "左");
  }
  const finalAim = Number(w.find(".cannon-rig").attributes("data-aim-deg"));
  expect(Math.abs(finalAim - want), `aim ${finalAim} vs ${want}`).toBeLessThanOrEqual(8);
}

async function fire(w: VueWrapper) {
  const btn = w.find('[aria-label="发射"]');
  expect(btn.element.hasAttribute("disabled")).toBe(false);
  await btn.trigger("click");
  await w.vm.$nextTick();
  await vi.advanceTimersByTimeAsync(500);
  await flushPromises();
  await w.vm.$nextTick();
}

/** 答对后 speak.finally → later(advance, ~980) */
async function waitAdvance() {
  await flushPromises();
  await vi.advanceTimersByTimeAsync(1100);
  await flushPromises();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

function expectSeeds(w: VueWrapper, done: number) {
  const seeds = w.findAll(".ghud-seeds i");
  expect(seeds).toHaveLength(5);
  expect(seeds.filter((n) => n.classes("on"))).toHaveLength(done);
}

describe("CannonView 单词炮", () => {
  it("题目一进来就朗读，4 个气球对应 4 个选项", async () => {
    const w = mountCannon(5);
    await vi.advanceTimersByTimeAsync(400);
    expect(w.findAll(".balloon")).toHaveLength(4);
    expect(speak).toHaveBeenCalled();
    expect(w.find('[aria-label="发射"]').exists()).toBe(true);
    expectSeeds(w, 0);
  });

  it("对准目标发射 → 气球击破 + 炮口开火，之后自动进下一题", async () => {
    const w = mountCannon(5);
    await vi.advanceTimersByTimeAsync(400);

    const target = currentTarget();
    await aimAt(w, target);
    await fire(w);

    const b = balloonOf(w, target);
    expect(b.classes()).toContain("hit");
    expect(w.find(".cannon-pad").classes()).toContain("firing");
    expect(sfxPop).toHaveBeenCalled();
    expectSeeds(w, 0);

    await waitAdvance();
    expectSeeds(w, 1);
  });

  it("对准错误气球发射 → 只晃一下（.wob）不消失、不换题", async () => {
    const w = mountCannon(5);
    await vi.advanceTimersByTimeAsync(400);

    const target = currentTarget();
    const wrong = w.findAll(".balloon").find((x) => x.attributes("aria-label") !== target)!;
    const wrongEn = wrong.attributes("aria-label")!;
    await aimAt(w, wrongEn);
    await fire(w);

    expect(wrong.classes()).toContain("wob");
    expect(wrong.classes()).not.toContain("hit");
    expect(currentTarget()).toBe(target);
    expect(w.findAll(".balloon")).toHaveLength(4);
    expectSeeds(w, 0);

    await vi.advanceTimersByTimeAsync(700);
    expect(wrong.classes()).not.toContain("wob");
    expectSeeds(w, 0);
  });

  it("全部打完 → emit done，一遍过 3 星", async () => {
    const w = mountCannon(4);

    for (let guard = 0; guard < 30 && !w.emitted("done"); guard++) {
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      // 上一题贴纸未收完时发射键会禁用，先等到可射
      for (let j = 0; j < 8 && w.find('[aria-label="发射"]').element.hasAttribute("disabled"); j++) {
        await waitAdvance();
      }
      if (w.emitted("done")) break;
      const target = currentTarget();
      await aimAt(w, target);
      await fire(w);
      expect(balloonOf(w, target).classes()).toContain("hit");
      await waitAdvance();
    }

    expect(w.emitted("done")?.[0]).toEqual([3]);
  });

  it("长按转向键会连转到极限，并响旋转音", async () => {
    const w = mountCannon(5);
    await vi.advanceTimersByTimeAsync(400);
    const btn = w.find('[aria-label="炮管往右"]');
    await btn.trigger("pointerdown");
    expect(sfxAim).toHaveBeenCalled();
    const afterFirst = Number(w.find(".cannon-rig").attributes("data-aim-deg"));
    expect(afterFirst).toBeGreaterThan(0);

    await vi.advanceTimersByTimeAsync(280 + 75 * 12);
    await w.vm.$nextTick();
    const atLimit = Number(w.find(".cannon-rig").attributes("data-aim-deg"));
    expect(atLimit).toBe(52);
    await btn.trigger("pointerup");
  });

  it("四个气球按扇形角位排布", async () => {
    const w = mountCannon(5);
    await vi.advanceTimersByTimeAsync(400);
    const aims = w
      .findAll(".balloon")
      .map((b) => Number(b.attributes("data-aim")))
      .sort((a, b) => a - b);
    expect(aims).toEqual([-38, -13, 13, 38]);
  });

  it("转到气球附近松手会吸附到扇形精确角", async () => {
    const w = mountCannon(5);
    await vi.advanceTimersByTimeAsync(400);
    // 一步到 8°，距 13° 仅 5°，松手吸附到 13
    await nudgeOnce(w, "右");
    expect(Number(w.find(".cannon-rig").attributes("data-aim-deg"))).toBe(13);
  });
});
