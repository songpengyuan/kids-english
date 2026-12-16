/**
 * FSRS-lite 记忆排期：初始状态、可提取度、复习推进、掌握判定、评分映射。
 */
import { describe, expect, it } from "vitest";
import { DAY_MS } from "../../../utils/reviewSchedule";
import {
  INITIAL_DIFFICULTY,
  INITIAL_STABILITY,
  MASTERED_STABILITY_DAYS,
  createMemoryState,
  intervalDaysFor,
  isMemoryDue,
  isMemoryMastered,
  isNewMemory,
  ratingForOutcome,
  retrievability,
  reviewMemory,
  type MemoryState,
} from "../fsrs";

const T0 = new Date("2026-12-01T09:00:00").getTime();

describe("新词与基础量", () => {
  it("createMemoryState 是空状态：不可提取、不到期、未掌握", () => {
    const s = createMemoryState(T0);
    expect(isNewMemory(s)).toBe(true);
    expect(retrievability(s, T0 + 10 * DAY_MS)).toBe(0);
    expect(isMemoryDue(s, T0 + 10 * DAY_MS)).toBe(false);
    expect(isMemoryMastered(s)).toBe(false);
  });

  it("间隔至少 1 天（90% 保持率下 = 稳定性四舍五入）", () => {
    expect(intervalDaysFor(0.2)).toBe(1);
    expect(intervalDaysFor(1)).toBe(1);
    expect(intervalDaysFor(2.6)).toBe(3);
    expect(intervalDaysFor(15)).toBe(15);
  });

  it("答对结果映射：错=again，提示后对=hard，一次对=good", () => {
    expect(ratingForOutcome({ correct: false })).toBe(1);
    expect(ratingForOutcome({ correct: true, firstTry: false })).toBe(2);
    expect(ratingForOutcome({ correct: true, firstTry: true })).toBe(3);
    expect(ratingForOutcome({ correct: true })).toBe(3);
  });
});

describe("首次作答", () => {
  it("一次答对（good）：初始稳定性 2.5 天 → 3 天后到期", () => {
    const s = reviewMemory(createMemoryState(T0), 3, T0);
    expect(s.stability).toBe(INITIAL_STABILITY[3]);
    expect(s.difficulty).toBe(INITIAL_DIFFICULTY[3]);
    expect(s.reps).toBe(1);
    expect(s.lapses).toBe(0);
    expect(s.lastAt).toBe(T0);
    expect(s.lastRating).toBe(3);
    expect(s.dueAt).toBe(T0 + 3 * DAY_MS);
    expect(isNewMemory(s)).toBe(false);
    expect(isMemoryDue(s, T0)).toBe(false);
  });

  it("首次答错（again）：明天再来，记一次遗忘", () => {
    const s = reviewMemory(createMemoryState(T0), 1, T0);
    expect(s.stability).toBe(INITIAL_STABILITY[1]);
    expect(s.reps).toBe(0);
    expect(s.lapses).toBe(1);
    expect(s.dueAt).toBe(T0 + DAY_MS);
    expect(isMemoryDue(s, T0 + DAY_MS - 1)).toBe(false);
    expect(isMemoryDue(s, T0 + DAY_MS)).toBe(true);
  });

  it("hard / easy 的初始间隔依次拉开", () => {
    const hard = reviewMemory(createMemoryState(T0), 2, T0);
    const good = reviewMemory(createMemoryState(T0), 3, T0);
    const easy = reviewMemory(createMemoryState(T0), 4, T0);
    expect(hard.dueAt).toBeLessThan(good.dueAt);
    expect(good.dueAt).toBeLessThan(easy.dueAt);
    expect(easy.stability).toBe(4);
  });
});

describe("可提取度 R(t,S)", () => {
  it("刚复习完 R=1；经过一个稳定性时长 R≈0.9；之后单调下降", () => {
    const s = reviewMemory(createMemoryState(T0), 3, T0);
    expect(retrievability(s, T0)).toBe(1);
    expect(retrievability(s, T0 + s.stability * DAY_MS)).toBeCloseTo(0.9, 5);
    const r2 = retrievability(s, T0 + 2 * s.stability * DAY_MS);
    const r5 = retrievability(s, T0 + 5 * s.stability * DAY_MS);
    expect(r2).toBeLessThan(0.9);
    expect(r5).toBeLessThan(r2);
    expect(r5).toBeGreaterThan(0);
  });
});

describe("复习推进", () => {
  it("按时复习且连续答对：间隔越拉越长，4 次后掌握", () => {
    let s: MemoryState = reviewMemory(createMemoryState(T0), 3, T0);
    const intervals: number[] = [Math.round((s.dueAt - T0) / DAY_MS)];
    let now = s.dueAt;
    for (let i = 0; i < 3; i++) {
      s = reviewMemory(s, 3, now);
      intervals.push(Math.round((s.dueAt - now) / DAY_MS));
      now = s.dueAt;
    }
    // 3 → 5 → 11 → 23（四舍五入的间隔）
    expect(intervals).toEqual([3, 5, 11, 23]);
    expect(s.reps).toBe(4);
    expect(s.stability).toBeGreaterThanOrEqual(MASTERED_STABILITY_DAYS);
    expect(isMemoryMastered(s)).toBe(true);
    expect(isMemoryDue(s, now + 100 * DAY_MS)).toBe(false);
  });

  it("hard 的增幅小于 good，easy 大于 good", () => {
    const base = reviewMemory(createMemoryState(T0), 3, T0);
    const due = base.dueAt;
    const hard = reviewMemory(base, 2, due);
    const good = reviewMemory(base, 3, due);
    const easy = reviewMemory(base, 4, due);
    expect(hard.stability).toBeLessThan(good.stability);
    expect(easy.stability).toBeGreaterThan(good.stability);
    // hard 难度上升、good 略降、easy 降更多
    expect(hard.difficulty).toBeGreaterThan(good.difficulty);
    expect(easy.difficulty).toBeLessThan(good.difficulty);
  });

  it("拖了很久才复习成功：低 R 带来更大记忆增益", () => {
    const s = reviewMemory(createMemoryState(T0), 3, T0);
    const onTime = reviewMemory(s, 3, s.dueAt);
    const late = reviewMemory(s, 3, s.dueAt + 5 * DAY_MS);
    expect(late.stability).toBeGreaterThan(onTime.stability);
  });

  it("已掌握的词答错：打回未掌握、稳定性回落、明天再来、遗忘 +1", () => {
    const mature: MemoryState = {
      stability: 23,
      difficulty: 4,
      dueAt: T0 + 23 * DAY_MS,
      reps: 4,
      lapses: 0,
      lastAt: T0,
      lastRating: 3,
    };
    expect(isMemoryMastered(mature)).toBe(true);
    const now = T0 + 10 * DAY_MS;
    const lapsed = reviewMemory(mature, 1, now);
    expect(lapsed.reps).toBe(0);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.stability).toBeLessThanOrEqual(2);
    expect(lapsed.dueAt).toBe(now + DAY_MS);
    expect(isMemoryMastered(lapsed)).toBe(false);
    expect(isMemoryDue(lapsed, now + DAY_MS)).toBe(true);
  });
});
