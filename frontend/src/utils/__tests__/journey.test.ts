import { describe, expect, it } from "vitest";
import { buildHomeJourney, lessonFinished } from "../journey";
import { activityKeys, lessons, type Lesson } from "../../data/lessons";

const ordered = [...lessons].sort((a, b) =>
  (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31")
);

/** 造一份"学完这一课"的记录：所有玩法 key 都完成过 */
function finishedRec(lesson: Lesson): Record<string, unknown> {
  const completed = activityKeys(lesson);
  const rec: Record<string, unknown> = { completed };
  for (const k of completed) rec[k] = 2;
  return rec;
}

describe("lessonFinished", () => {
  it("所有玩法 key 都在 completed 里才算学完（不看星级阈值）", () => {
    const l5 = ordered[0];
    const keys = activityKeys(l5);
    expect(lessonFinished(l5, { completed: keys.slice(0, -1) })).toBe(false);
    expect(lessonFinished(l5, { completed: keys, song: 1 })).toBe(true);
    expect(lessonFinished(l5, undefined)).toBe(false);
  });
});

describe("buildHomeJourney · 首页逐个铺开", () => {
  it("全新开始：今天第一课 + 一格下一课剪影，其余课藏起来不渲染", () => {
    const j = buildHomeJourney(ordered, {
      record: () => undefined,
      played: () => false,
      lastLessonId: null,
    });
    expect(j.current?.id).toBe("l5");
    expect(j.currentPlayed).toBe(false);
    expect(j.walked).toEqual([]);
    expect(j.next?.id).toBe("l4");
    expect(j.hiddenCount).toBe(ordered.length - 2);
    expect(j.allDone).toBe(false);
  });

  it("上次那课没学完 → 继续它；学完的课进足迹，下一课露头", () => {
    const l5 = ordered[0];
    const recs: Record<string, Record<string, unknown> | undefined> = {
      [l5.id]: finishedRec(l5),
    };
    const j = buildHomeJourney(ordered, {
      record: (id) => recs[id],
      played: (id) => !!recs[id],
      lastLessonId: l5.id,
    });
    expect(j.current?.id).toBe("l4");
    expect(j.currentPlayed).toBe(false);
    expect(j.walked.map((s) => [s.lesson.id, s.status])).toEqual([["l5", "done"]]);
    expect(j.next?.id).toBe("l9");
    expect(j.hiddenCount).toBe(ordered.length - 3);
  });

  it("跳过前面的课直接玩 l10（有进度）→ 停在 l10 继续，不把它藏掉", () => {
    const j = buildHomeJourney(ordered, {
      record: () => undefined,
      played: (id) => id === "l10",
      lastLessonId: "l10",
    });
    expect(j.current?.id).toBe("l10");
    expect(j.currentPlayed).toBe(true);
    expect(j.walked).toEqual([]);
    expect(j.next?.id).toBe("l11");
  });

  it("学过一半的课留作「还差一点」足迹（可点回去接着玩）", () => {
    const l4 = ordered[1];
    const recs: Record<string, Record<string, unknown> | undefined> = {
      [l4.id]: { completed: ["song"] },
    };
    const j = buildHomeJourney(ordered, {
      record: (id) => recs[id],
      played: (id) => !!recs[id],
      lastLessonId: "l10",
    });
    expect(j.current?.id).toBe("l10");
    expect(j.walked.map((s) => [s.lesson.id, s.status])).toEqual([["l4", "walked"]]);
  });

  it("全部学完：allDone、不再有下一课剪影，停最近那一课（主门再玩一次）", () => {
    const recs: Record<string, Record<string, unknown>> = {};
    for (const l of ordered) recs[l.id] = finishedRec(l);
    const j = buildHomeJourney(ordered, {
      record: (id) => recs[id],
      played: (id) => !!recs[id],
      lastLessonId: "l15",
    });
    expect(j.allDone).toBe(true);
    expect(j.current?.id).toBe("l15");
    expect(j.next).toBeNull();
    expect(j.hiddenCount).toBe(0);
    expect(j.walked.every((s) => s.status === "done")).toBe(true);
    expect(j.walked).toHaveLength(ordered.length - 1);
  });

  it("空课表不炸", () => {
    const j = buildHomeJourney([], {
      record: () => undefined,
      played: () => false,
      lastLessonId: null,
    });
    expect(j.current).toBeNull();
    expect(j.total).toBe(0);
  });
});
