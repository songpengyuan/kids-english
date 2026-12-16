/**
 * 技能图：词 × 维度节点、前提边、玩法 → 维度映射。
 */
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_DIMENSIONS,
  DIMENSION_PREREQUISITES,
  SKILL_DIMENSIONS,
  buildSkillGraph,
  dimensionsForActivity,
  parseSkillId,
  skillIdOf,
} from "../skills";

describe("技能 id", () => {
  it("编码后再解析可还原（含跨课同名词不串）", () => {
    const id = skillIdOf("l4", "blue", "listen");
    expect(id).toBe("l4:blue:listen");
    expect(parseSkillId(id)).toEqual({ lessonId: "l4", wordId: "blue", dimension: "listen" });
    expect(parseSkillId(skillIdOf("l6", "blue", "speak"))).toEqual({
      lessonId: "l6",
      wordId: "blue",
      dimension: "speak",
    });
  });

  it("非法 id 返回 null（不抛错）", () => {
    expect(parseSkillId("")).toBeNull();
    expect(parseSkillId("l4:blue")).toBeNull();
    expect(parseSkillId("l4:blue:sing")).toBeNull();
    expect(parseSkillId(":blue:listen")).toBeNull();
  });
});

describe("技能图构建", () => {
  const words = [
    { lessonId: "l4", id: "boat" },
    { lessonId: "l4", id: "sea" },
    { lessonId: "l6", id: "boat" }, // 另一课的同名词 → 独立节点
  ];

  it("每个词展开为听/认/说三个技能节点", () => {
    const g = buildSkillGraph(words);
    expect(g.nodes).toHaveLength(9);
    expect(g.forWord("l4", "boat").map((n) => n.dimension)).toEqual([...SKILL_DIMENSIONS]);
    expect(g.forWord("l6", "boat")).toHaveLength(3);
    expect(g.get("l4:boat:listen")?.lessonId).toBe("l4");
    expect(g.get("l6:boat:listen")?.lessonId).toBe("l6");
  });

  it("前提边：listen → read、listen → speak（各词 2 条）", () => {
    const g = buildSkillGraph(words);
    expect(g.edges).toHaveLength(6);
    const listen = g.get("l4:boat:listen")!;
    const read = g.get("l4:boat:read")!;
    const speak = g.get("l4:boat:speak")!;
    expect(listen.prerequisites).toEqual([]);
    expect(read.prerequisites).toEqual([listen.id]);
    expect(speak.prerequisites).toEqual([listen.id]);
    expect(g.dependents(listen.id).map((n) => n.dimension)).toEqual(["read", "speak"]);
    expect(DIMENSION_PREREQUISITES.listen).toEqual([]);
  });

  it("重复词去重；空词表返回空图", () => {
    const g = buildSkillGraph([
      { lessonId: "l4", id: "boat" },
      { lessonId: "l4", id: "boat" },
    ]);
    expect(g.nodes).toHaveLength(3);
    expect(buildSkillGraph([]).nodes).toHaveLength(0);
  });
});

describe("玩法 → 维度映射", () => {
  it("听音类玩法训练 listen；认读类训练 read；开口类训练 speak", () => {
    for (const act of ["quiz", "review", "pop", "cannon", "whack", "catch", "spot", "puzzle"]) {
      expect(dimensionsForActivity(act), act).toEqual(["listen"]);
    }
    for (const act of ["learn", "memory", "match", "order"]) {
      expect(dimensionsForActivity(act), act).toEqual(["read"]);
    }
    for (const act of ["speak", "spinner", "learn:dialog"]) {
      expect(dimensionsForActivity(act), act).toEqual(["speak"]);
    }
  });

  it("变体与词群复合键：match:sound=listen；learn:colors 回退 learn=read", () => {
    expect(dimensionsForActivity("match:sound")).toEqual(["listen"]);
    expect(dimensionsForActivity("match")).toEqual(["read"]);
    expect(dimensionsForActivity("learn:colors")).toEqual(["read"]);
    expect(dimensionsForActivity("learn:dialog")).toEqual(["speak"]);
    expect(dimensionsForActivity("quiz:animals")).toEqual(["listen"]);
  });

  it("非词级玩法 / 未登记玩法返回空数组（不进入单词掌握度）", () => {
    expect(dimensionsForActivity("song")).toEqual([]);
    expect(dimensionsForActivity("talk")).toEqual([]);
    expect(dimensionsForActivity("something-new")).toEqual([]);
    // 登记表本身只允许合法维度
    for (const [key, dims] of Object.entries(ACTIVITY_DIMENSIONS)) {
      for (const d of dims) expect(SKILL_DIMENSIONS, key).toContain(d);
    }
  });
});
