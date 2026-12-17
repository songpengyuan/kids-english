// @vitest-environment jsdom
/**
 * stepTrace（每步退出率）单元测试。
 *
 * 只守住三件容易写错的事：
 * 1. 三计数各自独立累加（进入 / 玩完 / 退出），同一天同一玩法合并；
 * 2. 跨天合并 + 只取窗口内 + 按进入次数排序（报告卡依赖这个顺序）；
 * 3. 脏数据/超期数据不会让报告炸掉（localStorage 里的东西不可信，也可能被清）。
 */
import { beforeEach, describe, expect, it } from "vitest";
import { resetStepTrace, stepSummary, traceStepAbandon, traceStepDone, traceStepStart } from "../stepTrace";

const DAY = 86400000;

describe("stepTrace", () => {
  beforeEach(() => {
    localStorage.clear();
    resetStepTrace();
  });

  it("进入 / 玩完 / 退出分别累加", () => {
    traceStepStart("l16", "whack");
    traceStepDone("l16", "whack");
    traceStepStart("l16", "whack");
    traceStepAbandon("l16", "whack");
    const { rows, totals } = stepSummary(7);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lessonId: "l16", activity: "whack", started: 2, done: 1, abandoned: 1 });
    expect(totals).toEqual({ started: 2, done: 1, abandoned: 1 });
  });

  it("按进入次数倒序（报告先看孩子最常去的玩法）", () => {
    traceStepStart("l16", "whack");
    traceStepStart("l16", "whack");
    traceStepStart("l16", "cannon");
    traceStepStart("l16", "cannon");
    traceStepStart("l16", "cannon");
    const rows = stepSummary(7).rows;
    expect(rows.map((r) => r.activity)).toEqual(["cannon", "whack"]);
  });

  it("窗口外（7 天前）的数据不参与汇总", () => {
    const old = Date.now() - 9 * DAY;
    // 直接写旧日期桶：模拟"上周玩的、现在只剩历史"
    localStorage.setItem(
      "kids-english-steps-v1",
      JSON.stringify({
        v: 1,
        days: { "2020-01-01": { "l16:whack": { started: 5, done: 1, abandoned: 4, lastAt: old } } }
      })
    );
    expect(stepSummary(7).rows).toHaveLength(0);
  });

  it("写入时裁剪：只留最近 14 天（不无限长大）", () => {
    localStorage.setItem(
      "kids-english-steps-v1",
      JSON.stringify({
        v: 1,
        days: {
          "2020-01-01": { "l16:whack": { started: 1, done: 0, abandoned: 1, lastAt: 1 } },
          "2999-01-01": { "l16:whack": { started: 1, done: 0, abandoned: 1, lastAt: 1 } }
        }
      })
    );
    traceStepStart("l16", "whack");
    const doc = JSON.parse(localStorage.getItem("kids-english-steps-v1") || "{}") as { days: Record<string, unknown> };
    expect(Object.keys(doc.days)).not.toContain("2020-01-01");
    // 未来日期（时钟被调快过）不混进"近 7 天"，但也不被裁剪逻辑删掉
    expect(stepSummary(7).rows.filter((r) => r.lastAt === 1)).toHaveLength(0);
  });

  it("localStorage 里是垃圾时降级为空统计，不抛错", () => {
    localStorage.setItem("kids-english-steps-v1", "{not json");
    expect(() => traceStepStart("l16", "whack")).not.toThrow();
    expect(stepSummary(7).rows).toHaveLength(1);
    localStorage.setItem("kids-english-steps-v1", JSON.stringify({ days: {} }));
    expect(stepSummary(7).rows).toHaveLength(0);
  });

  it("空 lessonId / activity 直接忽略（防脏键进报告）", () => {
    traceStepStart("", "whack");
    traceStepStart("l16", "");
    expect(stepSummary(7).rows).toHaveLength(0);
  });
});
