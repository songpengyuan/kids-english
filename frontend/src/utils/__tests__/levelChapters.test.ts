import { describe, expect, it } from "vitest";
import { levelChapters } from "../levelChapters";

describe("levelChapters", () => {
  it("按玩法角色归站：热身 / 练 / 说 / 运动会 / 表演", () => {
    const rows = [
      { actKey: "song" },
      { actKey: "learn" },
      { actKey: "quiz" },
      { actKey: "speak" },
      { actKey: "cannon" },
      { actKey: "whack" },
      { actKey: "spinner" },
      { actKey: "puzzle" },
    ];
    const ch = levelChapters(rows);
    expect(ch.map((c) => c.title)).toEqual([
      "热身站",
      "练一练",
      "说一说",
      "运动会",
      "表演站",
    ]);
    expect(ch.find((c) => c.kind === "play")!.items.map((i) => i.actKey)).toEqual([
      "cannon",
      "whack",
    ]);
  });

  it("运动会 4 关切成 2+2，不挤成一屏 4 张", () => {
    const rows = ["cannon", "whack", "catch", "spot"].map((actKey) => ({ actKey }));
    const ch = levelChapters(rows, 3);
    expect(ch).toHaveLength(2);
    expect(ch[0].title).toBe("运动会 1");
    expect(ch[0].items.map((i) => i.actKey)).toEqual(["cannon", "whack"]);
    expect(ch[1].title).toBe("运动会 2");
    expect(ch[1].items.map((i) => i.actKey)).toEqual(["catch", "spot"]);
  });

  it("空表 → 空", () => {
    expect(levelChapters([])).toEqual([]);
  });
});
