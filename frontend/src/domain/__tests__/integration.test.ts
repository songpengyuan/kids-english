// @vitest-environment jsdom
/**
 * 领域事件层集成测试（真实 Pinia store + 真实账号进度文档，埋点用 spy）：
 * 验证迁移后的调用链「发事件 → 投影器 → 既有 store 状态」与迁移前
 * 直接调 store 的结果逐字段一致，且装配幂等（不会重复落库）。
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

vi.mock("../../services/telemetry", () => ({ track: vi.fn() }));

import { track } from "../../services/telemetry";
import { useProgressStore } from "../../stores/progress";
import { useStreakStore } from "../../stores/streak";
import {
  domainBus,
  emitItemAnswered,
  emitSessionCompleted,
  emitSpeakAttempted,
  emitWordSeen,
  ensureDomainProjectors,
} from "../index";

const trackMock = track as unknown as { mock: { calls: unknown[][] } };

describe("领域事件层 · 真实 store 集成", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    trackMock.mock.calls.length = 0;
  });

  it("装配幂等：重复 ensure 不重复订阅、不重复写库", () => {
    ensureDomainProjectors();
    const listeners = domainBus.listenerCount("item_answered");
    ensureDomainProjectors();
    expect(domainBus.listenerCount("item_answered")).toBe(listeners);

    const progress = useProgressStore();
    emitItemAnswered({
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "quiz",
      source: "lesson",
    });
    // 只记一次（若重复订阅会变成 2）
    expect(progress.progress.l4.words!.boat.correct).toBe(1);
  });

  it("item_answered / word_seen → 单词掌握度与 seen 计数落库", () => {
    const progress = useProgressStore();
    emitWordSeen({ lessonId: "l4", wordId: "boat", activity: "learn" });
    emitItemAnswered({
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "quiz",
      source: "lesson",
    });
    emitItemAnswered({
      lessonId: "l4",
      wordId: "sea",
      correct: false,
      firstTry: false,
      activity: "quiz",
      source: "lesson",
    });

    expect(progress.progress.l4.words!.boat.seen).toBe(1);
    expect(progress.progress.l4.words!.boat.correct).toBe(1);
    expect(progress.progress.l4.words!.boat.stage).toBeGreaterThanOrEqual(0);
    expect(progress.progress.l4.words!.sea.wrong).toBe(1);
    // 落盘同步（离线优先：localStorage 立即持久化）
    expect(localStorage.getItem("kids-english-progress-v1")).toContain('"boat"');
  });

  it("item_answered → 维度记忆状态落库（quiz=listen / speak=speak / memory=read），旧计数照常", () => {
    const progress = useProgressStore();
    emitItemAnswered({
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "quiz",
      source: "lesson",
    });
    emitItemAnswered({
      lessonId: "l4",
      wordId: "sea",
      correct: false,
      firstTry: false,
      activity: "speak",
      source: "lesson",
    });
    emitItemAnswered({
      lessonId: "l4",
      wordId: "sun",
      correct: true,
      firstTry: true,
      activity: "memory",
      source: "lesson",
    });

    const boat = progress.progress.l4.words!.boat;
    const sea = progress.progress.l4.words!.sea;
    const sun = progress.progress.l4.words!.sun;
    expect(boat.dims?.listen?.reps).toBe(1);
    expect(boat.dims?.listen?.stability).toBe(2.5);
    expect(boat.dims?.read).toBeUndefined();
    expect(sea.dims?.speak?.lapses).toBe(1);
    expect(sea.dims?.speak?.reps).toBe(0);
    expect(sun.dims?.read?.reps).toBe(1);
    expect(sun.dims?.listen).toBeUndefined();
    // 旧口径（词级计数 / stage）不受影响
    expect(boat.correct).toBe(1);
    expect(sea.wrong).toBe(1);
    expect(sea.stage).toBe(0);

    const summary = progress.dimensionSummary();
    expect(summary.listen.tracked).toBe(1);
    expect(summary.read.tracked).toBe(1);
    expect(summary.speak.tracked).toBe(1);
  });

  it("复习答对：掌握度 + 今日目标已复习词数双落库", () => {
    const progress = useProgressStore();
    const streak = useStreakStore();
    emitItemAnswered({
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "review",
      source: "review",
    });
    expect(progress.progress.l4.words!.boat.correct).toBe(1);
    expect(streak.reviewed).toBe(1);
  });

  it("session_completed：写星 + 今日学情 + 首通连击 + activity_done 埋点", () => {
    const progress = useProgressStore();
    const streak = useStreakStore();

    emitSessionCompleted({
      lessonId: "l4",
      activity: "quiz",
      stars: 3,
      durationSec: 4.2,
      firstTime: true,
    });

    expect(progress.progress.l4.quiz).toBe(3);
    expect(progress.progress.l4.completed).toContain("quiz");
    expect(progress.todayStats.activities).toBe(1);
    expect(progress.todayStats.durationSec).toBe(4); // Math.round(4.2)
    expect(streak.newLevels).toBe(1);

    const doneCalls = trackMock.mock.calls.filter((c) => c[0] === "activity_done");
    expect(doneCalls).toHaveLength(1);
    expect(doneCalls[0][1]).toEqual({ lesson_id: "l4", activity: "quiz", seconds: 4 });

    // 重刷低星：星数取 max 不变、今日玩法数 +1、新学关卡不重复记
    emitSessionCompleted({
      lessonId: "l4",
      activity: "quiz",
      stars: 1,
      durationSec: 2,
      firstTime: false,
    });
    expect(progress.progress.l4.quiz).toBe(3);
    expect(progress.todayStats.activities).toBe(2);
    expect(streak.newLevels).toBe(1);
  });

  it("连续复合玩法键（learn:colors）照常写星并记入 completed", () => {
    const progress = useProgressStore();
    emitSessionCompleted({
      lessonId: "l4",
      activity: "learn:colors",
      stars: 2,
      durationSec: 30,
      firstTime: true,
    });
    expect((progress.progress.l4 as unknown as Record<string, number>)["learn:colors"]).toBe(2);
    expect(progress.progress.l4.completed).toContain("learn:colors");
  });

  it("复习 + 新学关卡合起来达标：派生一次 daily_goal_reached", () => {
    const streak = useStreakStore();
    // 今日复习目标设为 1 词（通常由复习页 syncReviewGoal 同步）
    streak.syncReviewGoal(1);
    const reached: Array<{ date: string; streak: number }> = [];
    const off = domainBus.on("daily_goal_reached", ({ payload }) => reached.push(payload));

    emitItemAnswered({
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "review",
      source: "review",
    });
    // 只复习够了，还差「新学 1 关」
    expect(streak.todayDone).toBe(false);
    expect(reached).toHaveLength(0);

    emitSessionCompleted({
      lessonId: "l4",
      activity: "learn",
      stars: 2,
      durationSec: 20,
      firstTime: true,
    });
    expect(streak.todayDone).toBe(true);
    expect(reached).toHaveLength(1);
    expect(reached[0].streak).toBeGreaterThanOrEqual(1);
    expect(reached[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // 再完成一次不会重复派生
    emitSessionCompleted({
      lessonId: "l4",
      activity: "memory",
      stars: 3,
      durationSec: 15,
      firstTime: true,
    });
    expect(reached).toHaveLength(1);
    off();
  });

  it("speak_attempted → 今日张口尝试计数", () => {
    const progress = useProgressStore();
    emitSpeakAttempted({ activity: "speak", lessonId: "l4", wordId: "boat" });
    expect(progress.todayStats.speakAttempts).toBe(1);
  });

  it("不足 1 秒的会话：累计玩法数但不上报 activity_done", () => {
    const progress = useProgressStore();
    emitSessionCompleted({
      lessonId: "l4",
      activity: "learn",
      stars: 1,
      durationSec: 0.6,
      firstTime: true,
    });
    expect(progress.todayStats.activities).toBe(1);
    expect(trackMock.mock.calls.filter((c) => c[0] === "activity_done")).toHaveLength(0);
  });
});
