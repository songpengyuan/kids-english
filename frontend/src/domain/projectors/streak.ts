/**
 * 连击 / 每日目标投影器：
 * - session_completed → streak.markNewLevel(firstTime)（首次通关计「新学 1 关」）
 * - item_answered（source=review 且答对）→ streak.markReview(1)（复习到期词计入目标）
 *
 * 目标刚达成时派生 `daily_goal_reached`（过去式事实：日期 + 达成时连击数），
 * 供庆祝/成就等下游订阅；连击横幅本身仍由调用方对比事件前后 todayDone 判断
 * （避免在组件里维护订阅生命周期）。
 */
import type { DomainEventBus } from "../bus";
import type { ProjectorDependencies, Unregister } from "./types";

export function registerStreakProjector(
  bus: DomainEventBus,
  deps: Pick<ProjectorDependencies, "streak">
): Unregister {
  /** 只在「未达成 → 达成」的跨越瞬间派生 daily_goal_reached（重复答题不重复报） */
  function notifyIfJustReached(wasDone: boolean): void {
    const streak = deps.streak();
    if (wasDone || !streak.todayDone) return;
    bus.emit("daily_goal_reached", {
      date: streak.day.date,
      streak: streak.streak,
    });
  }

  const offAnswered = bus.on("item_answered", ({ payload }) => {
    if (payload.source !== "review" || !payload.correct) return;
    const streak = deps.streak();
    const wasDone = streak.todayDone;
    streak.markReview(1);
    notifyIfJustReached(wasDone);
  });

  const offCompleted = bus.on("session_completed", ({ payload }) => {
    const streak = deps.streak();
    const wasDone = streak.todayDone;
    streak.markNewLevel(payload.firstTime);
    notifyIfJustReached(wasDone);
  });

  return () => {
    offAnswered();
    offCompleted();
  };
}
