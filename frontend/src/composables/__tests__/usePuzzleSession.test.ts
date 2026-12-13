/**
 * 拼图会话纯逻辑（2026-12-10 改版：一只动物一题，2×2 四块）。
 *
 * 锁死五件事：
 *  1. 切块口径：一题 = 一只有词图的动物，切成 4 块（2×2）；
 *     格子序 = 左→右、上→下，洗牌只发生在托盘顺序；
 *  2. 落位判定：只能落在"当前该拼的那一格"，落错/重复落 = 一次 miss，图不推进；
 *  3. 拼完一只是"展示态"：停在完整图上等 next()，不会第四块刚落位就清空；
 *  4. 星级与连一连同口径：0 次错 3 星 / ≤2 次 2 星 / 其余 1 星；
 *  5. 空词表 / 无词图不崩（远端课数据异常时不至于白屏）。
 */
import { describe, expect, it, vi } from "vitest";
import { buildPuzzle, PUZZLE_CELLS, PUZZLE_WORD_COUNT, puzzleWords, usePuzzleSession } from "../usePuzzleSession";
import type { Word } from "../../data/lessons";

function makeWords(n: number): Word[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `w${i}`,
    en: `word${i}`,
    zh: `词${i}`,
    emoji: "🙂",
    lessonId: "l-test",
    image: `/w${i}.png`,
  })) as unknown as Word[];
}

/** 固定 rng：每次都取第 0 位的 Fisher-Yates = 确定性洗牌，断言可复现 */
const rngZero = () => 0;

describe("buildPuzzle 出题", () => {
  it("9 个词取前 6 只动物：每只 4 块，格子序 0-3 齐全", () => {
    const { rounds, cols, rows } = buildPuzzle(makeWords(9), rngZero);
    expect(rounds).toHaveLength(PUZZLE_WORD_COUNT);
    expect(cols).toBe(2);
    expect(rows).toBe(2);
    for (const r of rounds) {
      expect(r.pieces).toHaveLength(PUZZLE_CELLS);
      expect(r.pieces.map((p) => p.cell).sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
      // 每块都属于本轮的这只动物
      for (const p of r.pieces) expect(p.word.id).toBe(r.word.id);
    }
    // 题序 = 课内词序
    expect(rounds.map((r) => r.word.id)).toEqual(["w0", "w1", "w2", "w3", "w4", "w5"]);
  });

  it("没有词图的词直接跳过（拼不出来）", () => {
    const words = makeWords(3);
    const withHole = [...words, { ...words[0], id: "noimg", image: undefined }] as unknown as Word[];
    expect(puzzleWords(withHole).map((w) => w.id)).toEqual(["w0", "w1", "w2"]);
  });

  it("洗的是托盘顺序，不是图上格子", () => {
    const a = buildPuzzle(makeWords(1), () => 0);
    const b = buildPuzzle(makeWords(1), () => 0.99);
    expect(a.rounds[0].pieces.map((p) => p.cell)).not.toEqual(b.rounds[0].pieces.map((p) => p.cell));
  });
});

describe("usePuzzleSession 落位", () => {
  it("落对当前格 → ok，进度 +1，目标格往后推", () => {
    const onPlace = vi.fn();
    const s = usePuzzleSession(() => makeWords(3), { onPlace }, rngZero);
    expect(s.total.value).toBe(12);
    expect(s.targetCell.value).toBe(0);

    expect(s.place(0)).toBe("ok");
    expect(s.placed.value.has(0)).toBe(true);
    expect(s.doneCount.value).toBe(1);
    expect(s.percent.value).toBe(8);
    expect(s.targetCell.value).toBe(1);
    expect(onPlace.mock.calls[0][0].word.id).toBe("w0");
  });

  it("落错格子 → miss，图不推进，错次 +1", () => {
    const onMiss = vi.fn();
    const s = usePuzzleSession(() => makeWords(3), { onMiss }, rngZero);
    expect(s.place(3)).toBe("miss");
    expect(s.doneCount.value).toBe(0);
    expect(s.targetCell.value).toBe(0);
    expect(s.misses.value).toBe(1);
    expect(onMiss).toHaveBeenCalledTimes(1);
  });

  it("把对的那块拖进错的格子 → miss（落在哪格 / 块属于哪格分开传）", () => {
    const s = usePuzzleSession(() => makeWords(3), {}, rngZero);
    expect(s.place(3, 0)).toBe("miss");
    expect(s.misses.value).toBe(1);
    expect(s.doneCount.value).toBe(0);
    expect(s.place(0, 0)).toBe("ok");
  });

  it("拼完一只 → 停在展示态；next() 才换下一只", () => {
    const onRound = vi.fn();
    const s = usePuzzleSession(() => makeWords(2), { onRound }, rngZero);
    expect(s.place(0)).toBe("ok");
    expect(s.place(1)).toBe("ok");
    expect(s.place(2)).toBe("ok");
    expect(s.place(3)).toBe("round");
    expect(s.showcase.value?.id).toBe("w0");
    expect(s.targetCell.value).toBe(-1);
    expect(s.doneCount.value).toBe(4);
    // 展示态不能再落块
    expect(s.place(0)).toBe("miss");
    expect(onRound).toHaveBeenCalledTimes(1);

    s.next();
    expect(s.showcase.value).toBeNull();
    expect(s.roundIndex.value).toBe(1);
    expect(s.placed.value.size).toBe(0);
    expect(s.targetCell.value).toBe(0);
  });

  it("最后一只拼完 → done；next() 才结算，回调只触发一次", () => {
    const onComplete = vi.fn();
    const s = usePuzzleSession(() => makeWords(1), { onComplete }, rngZero);
    for (let c = 0; c < 3; c++) expect(s.place(c)).toBe("ok");
    expect(s.place(3)).toBe("done");
    expect(s.finished.value).toBe(false); // 还在展示态
    expect(onComplete).not.toHaveBeenCalled();

    s.next();
    expect(s.finished.value).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(s.place(0)).toBe("miss");
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe("usePuzzleSession 星级（与连一连同口径）", () => {
  it("0 次错 3 星 / ≤2 次错 2 星 / 3 次以上 1 星", () => {
    const s = usePuzzleSession(() => makeWords(2), {}, rngZero);
    expect(s.stars.value).toBe(3);
    s.place(2);
    expect(s.stars.value).toBe(2);
    s.place(3);
    expect(s.stars.value).toBe(2);
    s.place(3);
    expect(s.stars.value).toBe(1);
  });
});

describe("usePuzzleSession 边界", () => {
  it("重开：清空进度与错次，重新洗牌", () => {
    const s = usePuzzleSession(() => makeWords(2), {}, rngZero);
    s.place(3);
    s.place(0);
    s.reset();
    expect(s.doneCount.value).toBe(0);
    expect(s.misses.value).toBe(0);
    expect(s.stars.value).toBe(3);
    expect(s.targetCell.value).toBe(0);
    expect(s.roundIndex.value).toBe(0);
  });

  it("空词表不崩：total 0、目标格 -1、落位一律 miss、next 无效", () => {
    const s = usePuzzleSession(() => [], {}, rngZero);
    expect(s.total.value).toBe(0);
    expect(s.targetCell.value).toBe(-1);
    expect(s.finished.value).toBe(false);
    expect(s.place(0)).toBe("miss");
    expect(s.next()).toBe(false);
  });
});