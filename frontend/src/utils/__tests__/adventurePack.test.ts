import { describe, expect, it } from "vitest";
import {
  ADVENTURE_PREFERRED_IDS,
  ADVENTURE_SEQ,
  ADVENTURE_STEPS,
  adventureCast,
  adventureIndex,
  adventureNextKey,
  adventureProgressOf,
  adventureRound,
  adventureStepMeta,
  isAdventureAct,
} from "../adventurePack";

function w(id: string) {
  return { id };
}

describe("adventureCast", () => {
  it("词表含文档四位时优先请他们（不随机换掉）", () => {
    const words = [
      w("cat"),
      w("penguin"),
      w("dog"),
      w("monkey"),
      w("seal"),
      w("elephant"),
      w("bird"),
    ];
    const cast = adventureCast(words, () => 0.9);
    expect(cast.map((x) => x.id)).toEqual([...ADVENTURE_PREFERRED_IDS]);
  });

  it("缺优选时用其余词补到 4", () => {
    const words = [w("a"), w("b"), w("c"), w("d"), w("e")];
    const cast = adventureCast(words, () => 0);
    expect(cast).toHaveLength(4);
    expect(cast.every((x) => words.some((y) => y.id === x.id))).toBe(true);
  });
});

describe("adventureRound", () => {
  const cast = [w("seal"), w("elephant"), w("monkey"), w("penguin")];

  it("拼图只拿前 2 位，后面三关用同一组", () => {
    expect(adventureRound(cast, "puzzle").map((x) => x.id)).toEqual(["seal", "elephant"]);
    expect(adventureRound(cast, "cannon")).toEqual(cast);
    expect(adventureRound(cast, "whack")).toEqual(cast);
    expect(adventureRound(cast, "spinner")).toEqual(cast);
  });
});

describe("adventureSeq helpers", () => {
  it("序列固定为 puzzle→cannon→whack→spinner，并带路标文案", () => {
    expect([...ADVENTURE_SEQ]).toEqual(["puzzle", "cannon", "whack", "spinner"]);
    expect(ADVENTURE_STEPS.map((s) => s.actKey)).toEqual([...ADVENTURE_SEQ]);
    expect(adventureStepMeta("cannon")?.name).toBe("找到伙伴");
    expect(isAdventureAct("cannon")).toBe(true);
    expect(isAdventureAct("quiz")).toBe(false);
    expect(adventureIndex("whack")).toBe(2);
  });

  it("下一关受本课 available 约束", () => {
    expect(adventureNextKey("puzzle", ADVENTURE_SEQ)).toBe("cannon");
    expect(adventureNextKey("spinner", ADVENTURE_SEQ)).toBeNull();
    expect(adventureNextKey("puzzle", ["puzzle", "whack"])).toBeNull();
  });

  it("进度：末关结算且无下一关 = done", () => {
    expect(adventureProgressOf("cannon", { onResult: false, hasNext: true })).toEqual({
      index: 2,
      total: 4,
      done: false,
    });
    expect(adventureProgressOf("spinner", { onResult: true, hasNext: false })).toEqual({
      index: 4,
      total: 4,
      done: true,
    });
    expect(adventureProgressOf("quiz", { onResult: true, hasNext: false })).toBeNull();
  });
});
