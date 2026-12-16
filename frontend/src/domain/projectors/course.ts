/**
 * 课程进度投影器：session_completed → progress.setGameStars(lessonId, activity, stars)
 *
 * 写星、记录「已完成玩法」、首通判定所需的星数都在 store 内幂等完成；
 * 重刷低星不会盖掉历史高星（setGameStars 取 max）。
 */
import type { DomainEventBus } from "../bus";
import type { ProjectorDependencies, Unregister } from "./types";

export function registerCourseProjector(
  bus: DomainEventBus,
  deps: Pick<ProjectorDependencies, "progress">
): Unregister {
  return bus.on("session_completed", ({ payload }) => {
    deps.progress().setGameStars(payload.lessonId, payload.activity, payload.stars);
  });
}
