// @vitest-environment jsdom
/**
 * 维度化掌握度（阶段 2 学习引擎）：store 写入、有效 SRS 队列切换、分项概览、持久化。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useProgressStore } from "../progress";
import { DAY_MS } from "../../utils/reviewSchedule";

const T0 = new Date("2026-12-01T09:00:00").getTime();

describe("progress store · 维度化记忆（FSRS-lite）", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  it("recordDimension 写入对应维度并按 FSRS 排期，立即持久化", () => {
    const p = useProgressStore();
    p.recordDimension("l4", "boat", "listen", 3, T0);
    const w = p.progress.l4.words!.boat;
    expect(w.dims?.listen?.stability).toBe(2.5);
    expect(w.dims?.listen?.reps).toBe(1);
    expect(w.dims?.listen?.dueAt).toBe(T0 + 3 * DAY_MS);
    expect(w.dims?.read).toBeUndefined();
    // 未走旧 recordWord：legacy 字段不被动到
    expect(w.stage).toBeUndefined();
    expect(w.dims?.listen?.lastRating).toBe(3);
    expect(localStorage.getItem("kids-english-progress-v1")).toContain('"listen"');
  });

  it("存在 listen 维度后，复习队列改由 FSRS 到期时间驱动（不再看旧 stage/dueAt）", () => {
    const p = useProgressStore();
    // 旧写法：答错 → 明天到期
    p.recordWord("l4", "boat", { wrong: 1 });
    expect(p.getReviewQueue(T0 + DAY_MS).map((x) => x.wordId)).toEqual(["boat"]);
    // 之后记录了 listen 维度的一次答对 → 到期日改为 3 天后
    p.recordDimension("l4", "boat", "listen", 3, T0);
    expect(p.getReviewQueue(T0 + 2 * DAY_MS)).toHaveLength(0);
    expect(p.getReviewQueue(T0 + 3 * DAY_MS).map((x) => x.wordId)).toEqual(["boat"]);
  });

  it("只有 read / speak 维度（没有 listen）时仍按旧 SRS 进队列", () => {
    const p = useProgressStore();
    p.recordWord("l4", "boat", { wrong: 1 });
    p.recordDimension("l4", "boat", "read", 3, T0);
    expect(p.getReviewQueue(T0 + DAY_MS).map((x) => x.wordId)).toEqual(["boat"]);
  });

  it("listen 连续在到期日答对：间隔逐步拉长并最终掌握，移出复习队列", () => {
    const p = useProgressStore();
    p.recordDimension("l4", "boat", "listen", 3, T0);
    let now = p.progress.l4.words!.boat.dims!.listen!.dueAt;
    const dueGaps: number[] = [Math.round((now - T0) / DAY_MS)];
    for (let i = 0; i < 5; i++) {
      const w = p.progress.l4.words!.boat.dims!.listen!;
      if (w.reps >= 3 && w.stability >= 14) break;
      p.recordDimension("l4", "boat", "listen", 3, now);
      const next = p.progress.l4.words!.boat.dims!.listen!;
      dueGaps.push(Math.round((next.dueAt - now) / DAY_MS));
      now = next.dueAt;
    }
    const final = p.progress.l4.words!.boat.dims!.listen!;
    expect(final.reps).toBeGreaterThanOrEqual(3);
    expect(final.stability).toBeGreaterThanOrEqual(14);
    expect(dueGaps).toEqual([3, 5, 11, 23]);
    expect(p.getReviewQueue(now + 365 * DAY_MS)).toHaveLength(0);
    expect(p.masterySummary(now).mastered).toBe(1);
    expect(p.getUnmasteredWords(now)).toHaveLength(0);
  });

  it("维度化答错：明天到期、打回连续成功计数，并重新进入到期队列", () => {
    const p = useProgressStore();
    let now = T0;
    for (let i = 0; i < 4; i++) {
      p.recordDimension("l4", "boat", "listen", 3, now);
      now = p.progress.l4.words!.boat.dims!.listen!.dueAt;
    }
    expect(p.masterySummary(now).mastered).toBe(1);
    p.recordDimension("l4", "boat", "listen", 1, now);
    const w = p.progress.l4.words!.boat.dims!.listen!;
    expect(w.reps).toBe(0);
    expect(w.lapses).toBe(1);
    expect(w.dueAt).toBe(now + DAY_MS);
    expect(p.getReviewQueue(now + DAY_MS).map((x) => x.wordId)).toEqual(["boat"]);
    expect(p.masterySummary(now + DAY_MS).mastered).toBe(0);
  });

  it("dimensionSummary 分听/认/说统计 tracked / mastered / due，互不混淆", () => {
    const p = useProgressStore();
    p.recordDimension("l4", "boat", "listen", 3, T0); // 3 天后到期
    p.recordDimension("l4", "boat", "read", 1, T0); // 明天到期，lapses 1
    p.recordDimension("l4", "boat", "speak", 3, T0);
    const now = T0 + DAY_MS;
    const sum = p.dimensionSummary(now);
    expect(sum.listen).toEqual({ tracked: 1, mastered: 0, due: 0 });
    expect(sum.read).toEqual({ tracked: 1, mastered: 0, due: 1 });
    expect(sum.speak).toEqual({ tracked: 1, mastered: 0, due: 0 });
    // 旧写法（只有计数没有维度）不虚报进分项
    p.recordWord("l4", "sea", { correct: 2 });
    expect(p.dimensionSummary(now)).toEqual(sum);
  });
});
