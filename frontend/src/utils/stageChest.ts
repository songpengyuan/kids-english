/**
 * 阶段宝箱（Kid-First P3 · §7.5）——「只有整个阶段（一课）完成才可领」的待领判定。
 *
 * 与地图/小径「核心玩法全部完成 → 宝箱解锁」同一口径（补充关卡 pop/puzzle/游戏关不计入），
 * 不按一关一箱发；贴纸册页底部的金键「开宝箱」据此出现。
 *
 * 两种阶段奖励：
 *  - kind: "chest"   主宝箱：本课核心玩法全部玩过（completed 含全部 coreActivityKeys）且未领；
 *  - kind: "breadth" 广度宝箱：每个玩法都练到通关星数（isCompleted 口径，与结算页同源）且未领。
 *
 * 纯函数：不读 store，isCompleted 由调用方注入（store 的 isCompleted / 测试替身）。
 */
import { activityKeys, coreActivityKeys, type Lesson } from "../data/lessons";
import type { LessonProgress } from "../stores/progress/shared";
import { BREADTH_CHEST_KEY } from "../stores/progress/course";

export interface StageChest {
  lesson: Lesson;
  kind: "chest" | "breadth";
}

/** 按课程顺序找第一个可领的阶段宝箱（主宝箱优先） */
export function findStageChest(
  lessons: readonly Lesson[],
  progress: Record<string, LessonProgress | undefined>,
  isCompleted: (lessonId: string, keys: string[]) => boolean
): StageChest | null {
  for (const lesson of lessons) {
    const completed = (progress[lesson.id]?.completed as string[] | undefined) || [];
    const core = coreActivityKeys(lesson);
    const coreDone = core.length > 0 && core.every((k) => completed.includes(k));
    if (coreDone && !completed.includes("chest")) {
      return { lesson, kind: "chest" };
    }
    if (!completed.includes(BREADTH_CHEST_KEY) && isCompleted(lesson.id, activityKeys(lesson))) {
      return { lesson, kind: "breadth" };
    }
  }
  return null;
}
