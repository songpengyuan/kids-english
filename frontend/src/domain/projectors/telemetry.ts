/**
 * 埋点投影器：把玩法会话事实上报成 `activity_done`（ADR-004）。
 *
 * 口径与重构前一致：与 addDailyActivity 同源但不同口径 —— 这条进 events →
 * daily_stats，供北极星「每周主动学习分钟数」；<1s 视为误触不上报；
 * 不显式传 active（由 telemetry.track 按会话来源统一注入，见 PROGRESS-DATA §7.2）。
 */
import type { DomainEventBus } from "../bus";
import type { ProjectorDependencies, Unregister } from "./types";

export function registerTelemetryProjector(
  bus: DomainEventBus,
  deps: Pick<ProjectorDependencies, "track">
): Unregister {
  return bus.on("session_completed", ({ payload }) => {
    if (payload.durationSec < 1) return;
    deps.track("activity_done", {
      lesson_id: payload.lessonId,
      activity: payload.activity,
      seconds: Math.round(payload.durationSec),
    });
  });
}
