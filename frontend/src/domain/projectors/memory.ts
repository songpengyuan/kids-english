/**
 * 记忆引擎投影器（阶段 2 · FSRS-lite）：
 * item_answered → 按玩法映射到的技能维度（listen / read / speak）更新维度记忆状态。
 *
 * 口径：
 * - 一次答题会更新该玩法训练的所有维度（如 `learn:dialog` → speak）；
 *   未登记维度的玩法（song / talk）不进入单词掌握度；
 * - 评分由答题事实换算（`ratingForOutcome`）：答错 again → 打回明天；
 *   提示后才对 hard；一次答对 good；
 * - `word_seen` / `speak_attempted` 不含对错证据，不参与记忆排期
 *   （点读 / 开口尝试仍由 mastery/daily 投影器计数，不会被"点一下"抬高记忆）。
 */
import type { DomainEventBus } from "../bus";
import { dimensionsForActivity, ratingForOutcome } from "../learning";
import type { ProjectorDependencies, Unregister } from "./types";

export function registerMemoryProjector(
  bus: DomainEventBus,
  deps: Pick<ProjectorDependencies, "progress">
): Unregister {
  return bus.on("item_answered", ({ payload }) => {
    const dimensions = dimensionsForActivity(payload.activity);
    if (dimensions.length === 0) return;
    const rating = ratingForOutcome({ correct: payload.correct, firstTry: payload.firstTry });
    const progress = deps.progress();
    for (const dimension of dimensions) {
      progress.recordDimension(payload.lessonId, payload.wordId, dimension, rating);
    }
  });
}
