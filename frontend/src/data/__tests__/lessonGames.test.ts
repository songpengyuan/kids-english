/**
 * 试点游戏关（cannon / whack / catch / spot）：课时字段 games[] 的编排契约。
 *
 * 都是「奖励关」：不进通关口径、不成关卡阻塞，但**必须**出现在菜单与地图里。
 * 这里锁四件事：
 *  1. 白名单 + 固定顺序 + 去重；
 *  2. 只有勾了的课才多出这几关；
 *  3. 都在 BONUS_ACTIVITIES 里，coreActivityKeys 不数它们；
 *  4. l16 是样板课，四个都开，且排在 spinner 之后、puzzle 之前。
 */
import { describe, expect, it } from "vitest";
import {
  BONUS_ACTIVITIES,
  LESSON_GAMES,
  activityKeys,
  coreActivityKeys,
  getLesson,
  isBonusActivity,
  lessonGameKeys,
  type Lesson,
} from "../lessons";

const L16 = getLesson("l16")!;
const L4 = getLesson("l4")!;

describe("lessonGameKeys：白名单清洗", () => {
  it("缺省 → 空数组（老课不用改数据）", () => {
    expect(lessonGameKeys({} as Pick<Lesson, "games">)).toEqual([]);
  });

  it("按固定顺序输出，与数据里的书写顺序无关", () => {
    expect(lessonGameKeys({ games: ["spot", "cannon", "whack"] } as Pick<Lesson, "games">)).toEqual([
      "cannon",
      "whack",
      "spot",
    ]);
  });

  it("重复值与未知值被丢弃（不让脏数据多出一关）", () => {
    expect(
      lessonGameKeys({ games: ["catch", "catch", "nope"] } as unknown as Pick<Lesson, "games">)
    ).toEqual(["catch"]);
  });

  it("白名单含单词炮与三动作关", () => {
    expect([...LESSON_GAMES]).toEqual(["cannon", "whack", "catch", "spot"]);
  });
});

describe("activityKeys：游戏关的插入位置", () => {
  it("l16：四关都在，且排在 spinner 之后、puzzle 之前", () => {
    const keys = activityKeys(L16);
    // l16 自 2026-12-16 起是双词群课（动物 / 动作）：learn/quiz/memory/speak/talk
    // 按群展开成两个入口，其余关卡保持单条。
    expect(keys).toEqual([
      "song",
      "pop",
      "learn:animals",
      "learn:actions",
      "quiz:animals",
      "quiz:actions",
      "memory:animals",
      "memory:actions",
      "match",
      "speak:animals",
      "speak:actions",
      "order",
      "talk:animals",
      "talk:actions",
      "spinner",
      "cannon",
      "whack",
      "catch",
      "spot",
      "puzzle",
    ]);
  });

  it("没勾游戏关的课（l4）序列不变", () => {
    const keys = activityKeys(L4);
    expect(keys.filter((k) => LESSON_GAMES.includes(k as never))).toEqual([]);
    expect(keys[keys.length - 1]).toBe("puzzle");
  });

  it("游戏关不插到学单词前面（奖励关不抢开局注意力）", () => {
    const keys = activityKeys(L16);
    for (const g of LESSON_GAMES) {
      expect(keys.indexOf(g)).toBeGreaterThan(keys.indexOf("speak:animals"));
    }
  });
});

describe("奖励关口径：不计入通关", () => {
  it("四关都算 bonus", () => {
    for (const g of LESSON_GAMES) expect(isBonusActivity(g)).toBe(true);
    expect(BONUS_ACTIVITIES.has("cannon")).toBe(true);
  });

  it("coreActivityKeys 不数游戏关", () => {
    const core = coreActivityKeys(L16);
    for (const g of LESSON_GAMES) expect(core).not.toContain(g);
    expect(core).toContain("learn:animals");
    expect(core).toContain("spinner");
  });
});

describe("l16 样板课数据", () => {
  it("四个游戏关全部开启，词表够开四选一", () => {
    expect(L16.games).toEqual(["cannon", "whack", "catch", "spot"]);
    expect(L16.words.length).toBeGreaterThanOrEqual(4);
  });
});
