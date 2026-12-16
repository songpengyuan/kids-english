/**
 * 掌握度投影器：item_answered / word_seen → progress.recordWord
 *
 * 投影器是掌握度的**唯一写入口**（迁移后的玩法）：玩法组件只负责发事件，
 * 不再各自决定「答对记 correct:1 还是同时记 seen」——口径收在这里，
 * 新增玩法忘记记掌握度不再是必然，而只要发对事件就自动有。
 */
import type { DomainEventBus } from "../bus";
import type { ProjectorDependencies, Unregister } from "./types";

export function registerMasteryProjector(
  bus: DomainEventBus,
  deps: Pick<ProjectorDependencies, "progress">
): Unregister {
  const offAnswered = bus.on("item_answered", ({ payload }) => {
    const delta = payload.correct ? { correct: 1 } : { wrong: 1 };
    deps.progress().recordWord(payload.lessonId, payload.wordId, delta);
  });

  const offSeen = bus.on("word_seen", ({ payload }) => {
    deps.progress().recordWord(payload.lessonId, payload.wordId, { seen: 1 });
  });

  return () => {
    offAnswered();
    offSeen();
  };
}
