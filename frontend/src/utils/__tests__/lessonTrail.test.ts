import { describe, expect, it } from "vitest";
import { buildLessonTrail } from "../lessonTrail";
import { lessons, activityKeys, isBonusActivity } from "../../data/lessons";

const l16 = lessons.find((l) => l.id === "l16")!;
const l5 = lessons.find((l) => l.id === "l5")!;

/** 全玩法完成记录（不含宝箱） */
function allDoneRec(lesson = l16, stars = 3): Record<string, unknown> {
  const rec: Record<string, unknown> = { completed: [] as string[] };
  for (const k of activityKeys(lesson)) {
    rec[k] = stars;
    (rec.completed as string[]).push(k);
  }
  return rec;
}

describe("buildLessonTrail · 本课关卡逐个铺开", () => {
  it("新课只露 2 个节点：当前第一关 + 一格下一关剪影，其余全藏起来", () => {
    const t = buildLessonTrail(l16, undefined);
    expect(t.nodes).toHaveLength(activityKeys(l16).length + 1); // + 宝箱
    expect(t.current?.lv.actKey).toBe("song");
    expect(t.next?.lv.actKey).toBe("pop");
    expect(t.visible.map((n) => n.state)).toEqual(["current", "next"]);
    // 除宝箱外的未露面关卡都算在「藏着」里
    expect(t.hiddenCount).toBe(t.nodes.length - 2 - 1);
    expect(t.done).toHaveLength(0);
    expect(t.coreDone).toBe(0);
    expect(t.coreTotal).toBe(activityKeys(l16).filter((k) => !isBonusActivity(k)).length);
    expect(t.pct).toBe(0);
  });

  it("每完成一关就多铺开一格：走过的变小节点，当前关前移，下一关仍只露剪影", () => {
    const rec = { completed: ["song", "pop"], song: 1, pop: 3 };
    const t = buildLessonTrail(l16, rec);
    expect(t.done.map((n) => n.lv.actKey)).toEqual(["song", "pop"]);
    expect(t.current?.lv.actKey).toBe("learn:animals");
    expect(t.next?.lv.actKey).toBe("learn:actions");
    expect(t.visible.map((n) => n.state)).toEqual(["done", "done", "current", "next"]);
    expect(t.hiddenCount).toBe(t.nodes.length - 4 - 1);
  });

  it("历史进度里跳着玩的远处关卡照常显示为已完成（可回放），但不会提前露出中间关", () => {
    const rec = { completed: ["cannon", "whack"] };
    const t = buildLessonTrail(l16, rec);
    expect(t.current?.lv.actKey).toBe("song");
    expect(t.next?.lv.actKey).toBe("pop");
    expect(t.visible.map((n) => n.lv.actKey)).toEqual(["song", "pop", "cannon", "whack"]);
    expect(t.visible.map((n) => n.state)).toEqual(["current", "next", "done", "done"]);
    // 中间的 learn/quiz… 仍然藏着
    expect(t.visible.some((n) => n.lv.actKey === "learn:animals")).toBe(false);
  });

  it("核心全部完成：宝箱已可开，剩下的加餐关作为 current 继续铺", () => {
    const rec = allDoneRec(l16);
    const completed = rec.completed as string[];
    // 只留核心，去掉加餐关；宝箱未领
    const core = activityKeys(l16).filter((k) => !isBonusActivity(k));
    rec.completed = completed.filter((k) => core.includes(k));
    const t = buildLessonTrail(l16, rec);
    expect(t.coreDone).toBe(t.coreTotal);
    expect(t.chestOpenable).toBe(true);
    expect(t.chestDone).toBe(false);
    // 第一个没完成的节点（song 后紧跟的加餐关 pop）成为当前关
    expect(t.current?.lv.actKey).toBe("pop");
  });

  it("全部玩法完成 → 宝箱成为当前节点；领完宝箱 → 没有 current，全部完成", () => {
    const rec = allDoneRec(l16);
    const before = buildLessonTrail(l16, rec);
    expect(before.current?.isChest).toBe(true);
    expect(before.next).toBeNull();
    expect(before.chestOpenable).toBe(true);

    (rec.completed as string[]).push("chest");
    const after = buildLessonTrail(l16, rec);
    expect(after.current).toBeNull();
    expect(after.next).toBeNull();
    expect(after.chestDone).toBe(true);
    expect(after.chestOpenable).toBe(false);
    expect(after.hiddenCount).toBe(0);
    expect(after.visible.every((n) => n.state === "done")).toBe(true);
  });

  it("普通课（l5）：核心 9 关口径不含加餐，宝箱未达标时不可开", () => {
    const t = buildLessonTrail(l5, { completed: ["song", "pop"] });
    const core = activityKeys(l5).filter((k) => !isBonusActivity(k));
    expect(t.coreTotal).toBe(core.length);
    expect(t.coreDone).toBe(1); // song 是核心；pop 是加餐不计
    expect(t.chestOpenable).toBe(false);
    expect(t.chestRemain).toBe(core.length - 1);
  });
});
