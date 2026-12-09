/**
 * 拼图会话纯逻辑（2026-12-09 游戏关 puzzle）。
 *
 * 锁死四件事：
 *  1. 切块口径：最多 6 块（3×2），**格子序 = 课内词序**（拼完才对得上原图），
 *     洗牌只发生在托盘顺序上；
 *  2. 落位判定：只能落在"当前该拼的那一格"（从左到右、从上到下推进），
 *     落错/重复落同一格 = 一次 miss，图不推进；
 *  3. 星级与连一连同口径：0 次错 3 星 / ≤2 次 2 星 / 其余 1 星；
 *  4. 空词表不崩（远端课数据异常时不至于白屏）。
 */
import { describe, expect, it, vi } from "vitest";
import { buildPuzzle, PUZZLE_MAX_PIECES, usePuzzleSession } from "../usePuzzleSession";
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

describe("buildPuzzle 切块", () => {
  it("9 个词只取前 6 个：3 列 × 2 行，格子序 = 词序", () => {
    const words = makeWords(9);
    const { pieces, cols, rows } = buildPuzzle(words, rngZero);
    expect(pieces).toHaveLength(PUZZLE_MAX_PIECES);
    expect(cols).toBe(3);
    expect(rows).toBe(2);
    // 托盘是洗过的，但每块的 cell（图上格子）必须跟着词走
    for (const p of pieces) expect(p.word.id).toBe(`w${p.cell}`);
    expect(pieces.map((p) => p.cell).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("少于 3 个词：列数跟着词数走，不留空列", () => {
    expect(buildPuzzle(makeWords(2), rngZero)).toMatchObject({ cols: 2, rows: 1 });
    expect(buildPuzzle(makeWords(3), rngZero)).toMatchObject({ cols: 3, rows: 1 });
    expect(buildPuzzle(makeWords(4), rngZero)).toMatchObject({ cols: 3, rows: 2 });
  });

  it("洗的是托盘顺序，不是图上格子：格子位置永远按词序固定", () => {
    const a = buildPuzzle(makeWords(6), () => 0);
    const b = buildPuzzle(makeWords(6), () => 0.99);
    expect(a.pieces.map((p) => p.cell)).not.toEqual(b.pieces.map((p) => p.cell));
    for (const p of [...a.pieces, ...b.pieces]) expect(p.word.id).toBe(`w${p.cell}`);
  });
});

describe("usePuzzleSession 落位", () => {
  it("落对当前格 → ok，进度 +1，目标格往后推", () => {
    const onPlace = vi.fn();
    const s = usePuzzleSession(() => makeWords(6), { onPlace }, rngZero);
    expect(s.total.value).toBe(6);
    expect(s.targetCell.value).toBe(0);

    expect(s.place(0)).toBe("ok");
    expect(s.placed.value.has(0)).toBe(true);
    expect(s.doneCount.value).toBe(1);
    expect(s.percent.value).toBe(17);
    expect(s.targetCell.value).toBe(1);
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace.mock.calls[0][0].word.id).toBe("w0");
  });

  it("落错格子 → miss，图不推进，错次 +1", () => {
    const onMiss = vi.fn();
    const s = usePuzzleSession(() => makeWords(6), { onMiss }, rngZero);
    expect(s.place(3)).toBe("miss");
    expect(s.doneCount.value).toBe(0);
    expect(s.targetCell.value).toBe(0);
    expect(s.misses.value).toBe(1);
    expect(onMiss).toHaveBeenCalledTimes(1);
  });

  it("重复落已拼好的格 → miss（不能靠反复戳同一格攒进度）", () => {
    const s = usePuzzleSession(() => makeWords(6), {}, rngZero);
    s.place(0);
    expect(s.place(0)).toBe("miss");
    expect(s.misses.value).toBe(1);
    expect(s.doneCount.value).toBe(1);
  });

  it("把对的那块拖进错的格子 → miss（落在哪格 / 块属于哪格分开传）", () => {
    const s = usePuzzleSession(() => makeWords(6), {}, rngZero);
    // 手上是第 0 块，却落在第 4 格 —— 拖拽路径必须算错，不能"自动吸回正确位置"
    expect(s.place(4, 0)).toBe("miss");
    expect(s.misses.value).toBe(1);
    expect(s.doneCount.value).toBe(0);
    // 落在自己的格子才是对
    expect(s.place(0, 0)).toBe("ok");
    expect(s.doneCount.value).toBe(1);
  });

  it("拼完最后一块 → done，finished 为真，回调只触发一次", () => {
    const onComplete = vi.fn();
    const s = usePuzzleSession(() => makeWords(6), { onComplete }, rngZero);
    for (let c = 0; c < 5; c++) expect(s.place(c)).toBe("ok");
    expect(s.place(5)).toBe("done");
    expect(s.finished.value).toBe(true);
    expect(s.percent.value).toBe(100);
    expect(s.targetCell.value).toBe(-1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    // 拼完再落 → miss，不重复结算
    expect(s.place(0)).toBe("miss");
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe("usePuzzleSession 星级（与连一连同口径）", () => {
  it("0 次错 3 星 / ≤2 次错 2 星 / 3 次以上 1 星", () => {
    const s = usePuzzleSession(() => makeWords(6), {}, rngZero);
    expect(s.stars.value).toBe(3);
    s.place(4);
    expect(s.stars.value).toBe(2);
    s.place(5);
    expect(s.stars.value).toBe(2);
    s.place(3);
    expect(s.stars.value).toBe(1);
  });
});

describe("usePuzzleSession 边界", () => {
  it("重开：清空落位与错次，重新洗牌", () => {
    const s = usePuzzleSession(() => makeWords(6), {}, rngZero);
    s.place(4); // 先错一次
    s.place(0);
    expect(s.doneCount.value).toBe(1);
    s.reset();
    expect(s.doneCount.value).toBe(0);
    expect(s.misses.value).toBe(0);
    expect(s.stars.value).toBe(3);
    expect(s.targetCell.value).toBe(0);
  });

  it("空词表不崩：total 0、目标格 -1、落位一律 miss", () => {
    const s = usePuzzleSession(() => [], {}, rngZero);
    expect(s.total.value).toBe(0);
    expect(s.targetCell.value).toBe(-1);
    expect(s.finished.value).toBe(false);
    expect(s.place(0)).toBe("miss");
  });
});
