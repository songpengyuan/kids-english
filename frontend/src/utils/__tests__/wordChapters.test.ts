import { describe, expect, it } from "vitest";
import { wordChapters } from "../wordChapters";

describe("wordChapters", () => {
  it("12 词切成 4 章 × 3", () => {
    const words = Array.from({ length: 12 }, (_, i) => i);
    expect(wordChapters(words)).toEqual([
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [9, 10, 11],
    ]);
  });

  it("余 1 并入上一章，避免单卡一章", () => {
    const words = Array.from({ length: 10 }, (_, i) => i);
    expect(wordChapters(words)).toEqual([
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8, 9],
    ]);
  });

  it("空表 → 空", () => {
    expect(wordChapters([])).toEqual([]);
  });
});
