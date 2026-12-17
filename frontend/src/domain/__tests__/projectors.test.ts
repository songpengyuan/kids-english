/**
 * 投影器单元测试（假体依赖，不起 Pinia / localStorage）：
 * 每个投影器只消费自己关心的事件，口径与迁移前 store 直接调用一致。
 */
import { describe, expect, it, vi } from "vitest";
import { createDomainEventBus } from "../bus";
import { registerDomainProjectors, type ProjectorDependencies } from "../projectors";

function setup() {
  const bus = createDomainEventBus();
  const progress = {
    recordWord: vi.fn(),
    recordDimension: vi.fn(),
    addDailyActivity: vi.fn(),
    addSpeakAttempt: vi.fn(),
    setGameStars: vi.fn(),
  };
  const streak = {
    markReview: vi.fn(() => false),
    markNewLevel: vi.fn(() => false),
    todayDone: false,
    streak: 0,
    day: { date: "2026-12-16" },
  };
  const track = vi.fn();
  const deps: ProjectorDependencies = {
    progress: () => progress,
    streak: () => streak,
    track,
  };
  const unregister = registerDomainProjectors(bus, deps);
  return { bus, progress, streak, track, unregister };
}

describe("mastery projector", () => {
  it("item_answered：答对记 correct:1，答错记 wrong:1（都带 answered 分母）", () => {
    const { bus, progress } = setup();
    bus.emit("item_answered", {
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "quiz",
      source: "lesson",
    });
    // 首答就对 → 分子分母都 +1（家长报告算首答率的唯一来源）
    expect(progress.recordWord).toHaveBeenCalledWith("l4", "boat", {
      correct: 1,
      answered: 1,
      firstTryRight: 1,
    });

    bus.emit("item_answered", {
      lessonId: "l4",
      wordId: "sea",
      correct: false,
      firstTry: false,
      activity: "quiz",
      source: "lesson",
    });
    // 答错：只进分母，不动分子
    expect(progress.recordWord).toHaveBeenCalledWith("l4", "sea", { wrong: 1, answered: 1 });
    expect(progress.recordWord).toHaveBeenCalledTimes(2);
  });

  it("word_seen：只记 seen:1，不影响对错", () => {
    const { bus, progress } = setup();
    bus.emit("word_seen", { lessonId: "l4", wordId: "boat", activity: "learn" });
    expect(progress.recordWord).toHaveBeenCalledWith("l4", "boat", { seen: 1 });
  });
});

describe("memory projector（阶段 2 · FSRS-lite 维度掌握度）", () => {
  const answer = {
    lessonId: "l4",
    wordId: "boat",
    correct: true,
    firstTry: true,
    activity: "quiz",
    source: "lesson" as const,
  };

  it("答对（一次对 → good=3）/ 提示后对（hard=2）/ 答错（again=1）按活动维度落库", () => {
    const { bus, progress } = setup();
    bus.emit("item_answered", answer);
    expect(progress.recordDimension).toHaveBeenCalledWith("l4", "boat", "listen", 3);

    bus.emit("item_answered", { ...answer, wordId: "sea", firstTry: false });
    expect(progress.recordDimension).toHaveBeenCalledWith("l4", "sea", "listen", 2);

    bus.emit("item_answered", { ...answer, wordId: "sun", correct: false, firstTry: false });
    expect(progress.recordDimension).toHaveBeenCalledWith("l4", "sun", "listen", 1);
  });

  it("玩法 → 维度：speak / learn:dialog → speak；memory / match → read；match:sound → listen", () => {
    const { bus, progress } = setup();
    bus.emit("item_answered", { ...answer, wordId: "a", activity: "speak" });
    bus.emit("item_answered", { ...answer, wordId: "b", activity: "learn:dialog" });
    bus.emit("item_answered", { ...answer, wordId: "c", activity: "memory" });
    bus.emit("item_answered", { ...answer, wordId: "d", activity: "match" });
    bus.emit("item_answered", { ...answer, wordId: "e", activity: "match:sound" });
    expect(progress.recordDimension.mock.calls).toEqual([
      ["l4", "a", "speak", 3],
      ["l4", "b", "speak", 3],
      ["l4", "c", "read", 3],
      ["l4", "d", "read", 3],
      ["l4", "e", "listen", 3],
    ]);
  });

  it("词群复合键回退基础玩法（learn:colors → read）；非词级玩法不写维度", () => {
    const { bus, progress } = setup();
    bus.emit("item_answered", { ...answer, wordId: "a", activity: "learn:colors" });
    bus.emit("item_answered", { ...answer, wordId: "b", activity: "talk" });
    bus.emit("item_answered", { ...answer, wordId: "c", activity: "song" });
    expect(progress.recordDimension).toHaveBeenCalledTimes(1);
    expect(progress.recordDimension).toHaveBeenCalledWith("l4", "a", "read", 3);
  });

  it("word_seen / speak_attempted 没有对错证据，不参与记忆排期", () => {
    const { bus, progress } = setup();
    bus.emit("word_seen", { lessonId: "l4", wordId: "boat", activity: "learn" });
    bus.emit("speak_attempted", { activity: "speak", lessonId: "l4", wordId: "boat" });
    expect(progress.recordDimension).not.toHaveBeenCalled();
    expect(progress.addSpeakAttempt).toHaveBeenCalledTimes(1);
  });
});

describe("course / daily / telemetry projectors", () => {
  const session = {
    lessonId: "l4",
    activity: "quiz",
    stars: 3,
    durationSec: 4.2,
    firstTime: true,
  };

  it("session_completed：写星、累计今日学情、记新学关卡、上报 activity_done", () => {
    const { bus, progress, streak, track } = setup();
    bus.emit("session_completed", session);
    expect(progress.setGameStars).toHaveBeenCalledWith("l4", "quiz", 3);
    expect(progress.addDailyActivity).toHaveBeenCalledWith(4.2);
    expect(streak.markNewLevel).toHaveBeenCalledWith(true);
    expect(track).toHaveBeenCalledWith("activity_done", {
      lesson_id: "l4",
      activity: "quiz",
      seconds: 4,
    });
    // 不显式传 active：由 telemetry.track 按会话来源注入（PROGRESS-DATA §7.2）
    expect(track.mock.calls[0][1]).not.toHaveProperty("active");
  });

  it("不足 1 秒：仍累计今日学情，但不上报 activity_done（防误触刷 0 秒事件）", () => {
    const { bus, progress, track } = setup();
    bus.emit("session_completed", { ...session, durationSec: 0.4 });
    expect(progress.addDailyActivity).toHaveBeenCalledWith(0.4);
    expect(track).not.toHaveBeenCalled();
  });

  it("重玩（firstTime=false）：markNewLevel 传 false，由 store 决定不记新学", () => {
    const { bus, streak } = setup();
    bus.emit("session_completed", { ...session, firstTime: false });
    expect(streak.markNewLevel).toHaveBeenCalledWith(false);
  });

  it("speak_attempted：累计张口尝试", () => {
    const { bus, progress } = setup();
    bus.emit("speak_attempted", { activity: "speak", lessonId: "l4", wordId: "boat" });
    expect(progress.addSpeakAttempt).toHaveBeenCalledTimes(1);
  });
});

describe("streak projector", () => {
  it("只有复习场景（source=review）答对才计今日复习词数", () => {
    const { bus, streak } = setup();
    bus.emit("item_answered", {
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "quiz",
      source: "lesson",
    });
    expect(streak.markReview).not.toHaveBeenCalled();

    bus.emit("item_answered", {
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "review",
      source: "review",
    });
    expect(streak.markReview).toHaveBeenCalledWith(1);

    // 复习答错不计
    bus.emit("item_answered", {
      lessonId: "l4",
      wordId: "boat",
      correct: false,
      firstTry: false,
      activity: "review",
      source: "review",
    });
    expect(streak.markReview).toHaveBeenCalledTimes(1);
  });

  it("未达成 → 达成时派生一次 daily_goal_reached；已达成后不再重复派发", () => {
    const { bus, streak } = setup();
    const reached = vi.fn();
    bus.on("daily_goal_reached", reached);

    // 复习答对后仍未达标（新学关卡还没做）
    bus.emit("item_answered", {
      lessonId: "l4",
      wordId: "boat",
      correct: true,
      firstTry: true,
      activity: "review",
      source: "review",
    });
    expect(reached).not.toHaveBeenCalled();

    // 结算首次通关 → 达标瞬间（markNewLevel 内部把 todayDone 翻成 true）
    streak.markNewLevel.mockImplementation(() => {
      streak.todayDone = true;
      streak.streak = 4;
      return true;
    });
    bus.emit("session_completed", {
      lessonId: "l4",
      activity: "quiz",
      stars: 3,
      durationSec: 12,
      firstTime: true,
    });
    expect(reached).toHaveBeenCalledTimes(1);
    expect(reached.mock.calls[0][0].payload).toEqual({ date: "2026-12-16", streak: 4 });

    // 已达标后再完成：状态未跨越，不重复派发
    bus.emit("session_completed", {
      lessonId: "l4",
      activity: "memory",
      stars: 2,
      durationSec: 8,
      firstTime: true,
    });
    expect(reached).toHaveBeenCalledTimes(1);
    streak.markReview.mockClear();
  });

  it("unregister 后全部投影器退订", () => {
    const { bus, progress, unregister } = setup();
    unregister();
    bus.emit("word_seen", { lessonId: "l4", wordId: "boat", activity: "learn" });
    bus.emit("session_completed", {
      lessonId: "l4",
      activity: "quiz",
      stars: 3,
      durationSec: 10,
      firstTime: true,
    });
    expect(progress.recordWord).not.toHaveBeenCalled();
    expect(progress.recordDimension).not.toHaveBeenCalled();
    expect(progress.setGameStars).not.toHaveBeenCalled();
    expect(progress.addDailyActivity).not.toHaveBeenCalled();
  });
});
