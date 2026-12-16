// @vitest-environment jsdom
/**
 * useActivityRuntime 行为测试：
 * - 答对/答错/探索 → 上报领域事件 → 投影器落库（掌握度、复习连击）；
 * - 表现层 hooks 仍被调用（音效/朗读等由组件注入）；
 * - next() 完成时给出会话摘要（题数/对错数/星级/时长）；
 * - reset() 清空计数与计时；课时级结算不在这里重复发（由 useLessonFlow 负责）。
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useActivityRuntime } from "../useActivityRuntime";
import { useProgressStore } from "../../stores/progress";
import { useStreakStore } from "../../stores/streak";

const words = ["a", "b", "c", "d"].map((id) => ({ id, en: id, lessonId: "l4" }));

describe("useActivityRuntime", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("答对/答错/探索：hooks 照常回调，领域事件把掌握度写进 store", () => {
    const onCorrect = vi.fn();
    const onWrong = vi.fn();
    const onExplore = vi.fn();
    const progress = useProgressStore();
    const runtime = useActivityRuntime({
      activity: "quiz",
      words: () => words,
      onCorrect,
      onWrong,
      onExplore,
    });

    const target = runtime.q.value!.target;
    expect(runtime.pick(target)).toBe("correct");
    expect(onCorrect).toHaveBeenCalledWith(target, true);
    expect(progress.progress.l4.words![target.id].correct).toBe(1);

    // 答对后再点其他图卡：只探索（word_seen），不算错
    const other = runtime.q.value!.options.find((o) => o.id !== target.id)!;
    expect(runtime.pick(other)).toBe("explore");
    expect(onExplore).toHaveBeenCalledWith(other);
    expect(progress.progress.l4.words![other.id].seen).toBe(1);
    expect(onWrong).not.toHaveBeenCalled();

    // 推进到下一题，先点错一个选项
    runtime.next();
    const q2 = runtime.q.value!;
    const wrongOpt = q2.options.find((o) => o.id !== q2.target.id)!;
    expect(runtime.pick(wrongOpt)).toBe("wrong");
    expect(onWrong).toHaveBeenCalledWith(wrongOpt, q2.target);
    expect(progress.progress.l4.words![wrongOpt.id].wrong).toBe(1);
    expect(runtime.wrongCount.value).toBe(1);
  });

  it("source=review：复习答对同时计入今日目标（streak.reviewed）", () => {
    const streak = useStreakStore();
    const runtime = useActivityRuntime({
      activity: "review",
      source: "review",
      words: () => words,
      keyOf: (w) => `${w.lessonId}:${w.id}`,
    });
    runtime.pick(runtime.q.value!.target);
    expect(streak.reviewed).toBe(1);
  });

  it("next() 未完成时 summary=null；完成后给出会话摘要", () => {
    vi.useFakeTimers();
    try {
      const runtime = useActivityRuntime({ activity: "quiz", words: () => words });
      const total = runtime.total.value;

      for (let i = 0; i < total; i++) {
        runtime.pick(runtime.q.value!.target);
        vi.advanceTimersByTime(1000);
        const r = runtime.next();
        if (i < total - 1) {
          expect(r.done).toBe(false);
          expect(r.summary).toBeNull();
        } else {
          expect(r.done).toBe(true);
          expect(r.stars).toBe(3);
          expect(r.summary).toMatchObject({
            activity: "quiz",
            lessonId: "l4",
            stars: 3,
            itemCount: total,
            correctCount: total,
            wrongCount: 0,
            durationSec: total,
          });
        }
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("reset() 清空作答状态、计数与计时（复习页再练一次）", () => {
    vi.useFakeTimers();
    try {
      const runtime = useActivityRuntime({ activity: "quiz", words: () => words });
      runtime.pick(runtime.q.value!.target);
      expect(runtime.correctCount.value).toBe(1);
      vi.advanceTimersByTime(5000);

      runtime.reset();
      expect(runtime.idx.value).toBe(0);
      expect(runtime.locked.value).toBe(false);
      expect(runtime.correctCount.value).toBe(0);
      expect(runtime.wrongCount.value).toBe(0);
      expect(runtime.summarize(3).durationSec).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("课时级结算不在 runtime 里重复发生（等 useLessonFlow 发 session_completed）", () => {
    const progress = useProgressStore();
    const runtime = useActivityRuntime({ activity: "quiz", words: () => words });
    const total = runtime.total.value;
    for (let i = 0; i < total; i++) {
      runtime.pick(runtime.q.value!.target);
      runtime.next();
    }
    // 星数/今日玩法数还没写：避免组件与页面各结算一次
    expect(progress.progress.l4?.quiz).toBeUndefined();
    expect(progress.todayStats.activities).toBe(0);
  });
});
