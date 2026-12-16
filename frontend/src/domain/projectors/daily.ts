/**
 * 今日学情投影器：
 * - session_completed → progress.addDailyActivity(durationSec)（今日累计时长 + 玩法数 + 每日快照）
 * - speak_attempted → progress.addSpeakAttempt()（鼓励向的张口尝试计数）
 */
import type { DomainEventBus } from "../bus";
import type { ProjectorDependencies, Unregister } from "./types";

export function registerDailyProjector(
  bus: DomainEventBus,
  deps: Pick<ProjectorDependencies, "progress">
): Unregister {
  const offCompleted = bus.on("session_completed", ({ payload }) => {
    deps.progress().addDailyActivity(payload.durationSec);
  });

  const offSpeak = bus.on("speak_attempted", () => {
    deps.progress().addSpeakAttempt();
  });

  return () => {
    offCompleted();
    offSpeak();
  };
}
