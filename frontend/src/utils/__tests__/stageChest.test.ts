// @vitest-environment jsdom
/**
 * 阶段宝箱待领判定（utils/stageChest，Kid-First P3 · §7.5）：
 *  - 主宝箱：核心玩法全部完成 + 未领（补充关卡 pop/puzzle/游戏关不计入）；
 *  - 广度宝箱：每个玩法练到通关星数（isCompleted 口径）+ 未领；
 *  - 按课程顺序找第一个，主宝箱优先。
 */
import { describe, expect, it } from "vitest";
import { activityKeys, coreActivityKeys, lessons } from "../../data/lessons";
import { BREADTH_CHEST_KEY } from "../../stores/progress/course";
import { findStageChest } from "../stageChest";

const l5 = lessons.find((l) => l.id === "l5")!;
const never = () => false;

describe("findStageChest · 阶段宝箱", () => {
  it("没有任何进度 → 无待领阶段宝箱", () => {
    expect(findStageChest(lessons, {}, never)).toBeNull();
  });

  it("核心玩法全部完成（不含补充关卡）→ 主宝箱待领（第一课）", () => {
    const chest = findStageChest(lessons, { [l5.id]: { completed: coreActivityKeys(l5) } }, never);
    expect(chest?.lesson.id).toBe("l5");
    expect(chest?.kind).toBe("chest");
  });

  it("只差一个核心玩法 → 主宝箱不出现（不按一关一箱）", () => {
    const partial = coreActivityKeys(l5).slice(0, -1);
    expect(findStageChest(lessons, { [l5.id]: { completed: partial } }, never)).toBeNull();
  });

  it("主宝箱已领且未达标 → 无宝箱", () => {
    const done = { [l5.id]: { completed: [...coreActivityKeys(l5), "chest"] } };
    expect(findStageChest(lessons, done, never)).toBeNull();
  });

  it("每个玩法都练到通关星数（isCompleted）+ 主箱已领 → 广度宝箱待领", () => {
    const done = { [l5.id]: { completed: [...coreActivityKeys(l5), "chest"] } };
    const chest = findStageChest(lessons, done, (id, keys) => id === "l5" && keys.length === activityKeys(l5).length);
    expect(chest?.lesson.id).toBe("l5");
    expect(chest?.kind).toBe("breadth");
  });

  it("广度宝箱已领 → 不再出现", () => {
    const done = { [l5.id]: { completed: [...coreActivityKeys(l5), "chest", BREADTH_CHEST_KEY] } };
    expect(findStageChest(lessons, done, (id) => id === "l5")).toBeNull();
  });

  it("主宝箱未领时优先主宝箱（即使广度也达标）", () => {
    const chest = findStageChest(lessons, { [l5.id]: { completed: coreActivityKeys(l5) } }, () => true);
    expect(chest?.kind).toBe("chest");
  });
});
