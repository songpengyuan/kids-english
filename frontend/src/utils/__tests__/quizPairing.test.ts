/**
 * 干扰项 = 最小对立（minimal pair）优先
 *
 * 背景：四个识别型玩法（单词炮/打地鼠/接果子/找一找）原来从同课词里随机取 3 个
 * 干扰项。随机池子里常常是"cat / train / apple / rabbit"这种毫不相干的组合，
 * 孩子靠"哪个词长得不像"就能排除，根本没在分辨声音。
 * 改成至少放一个"听起来像"的词（cat/hat、pen/pan、big/pig），答错才有教学价值。
 */
import { describe, expect, it } from "vitest";
import { buildQuizQuestions, confusability, editDistance, QUIZ_OPTIONS } from "../quizSession";

interface W {
  id: string;
  en: string;
  lessonId: string;
}

function w(en: string): W {
  return { id: en, en, lessonId: "l1" };
}

/** 线性同余，保证测试可复现；参数每次不同以便多次抽样 */
function rngFrom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("editDistance / confusability", () => {
  it("编辑距离按最小替换/插入/删除算", () => {
    expect(editDistance("cat", "cat")).toBe(0);
    expect(editDistance("cat", "hat")).toBe(1);
    expect(editDistance("cat", "cart")).toBe(1);
    expect(editDistance("", "abc")).toBe(3);
  });

  it("近音词（差一个音）远小于毫不相干的两词", () => {
    // cat/hat：只差首音（经典最小对立）；cat/car：同首音 + 同长度，视觉上更像
    expect(confusability("cat", "hat")).toBeLessThan(confusability("cat", "elephant"));
    expect(confusability("cat", "car")).toBeLessThan(confusability("cat", "umbrella"));
    // 同首音 + 同韵尾的组合最像
    expect(confusability("big", "bag")).toBeLessThan(confusability("big", "bike"));
  });

  it("忽略大小写、空格与标点（ice cream / Ice Cream 同词）", () => {
    expect(confusability("Ice Cream", "ice cream!")).toBe(confusability("ice cream", "ice cream"));
  });
});

describe("buildQuizQuestions · 最小对立干扰项", () => {
  it("池子里有近音词时，每题至少带一个（编辑距离 ≤ 2）", () => {
    // 每个词都有近邻：cat/hat/bat/rat、dog/fox/log、sun/bun
    const pool = [
      w("cat"), w("hat"), w("bat"), w("rat"),
      w("dog"), w("fox"), w("log"),
      w("sun"), w("bun"),
    ];
    for (let seed = 1; seed <= 20; seed++) {
      const qs = buildQuizQuestions(pool, rngFrom(seed));
      for (const q of qs) {
        expect(q.options).toHaveLength(QUIZ_OPTIONS);
        // 正确项在选项里且只出现一次
        expect(q.options.filter((o) => o.id === q.target.id)).toHaveLength(1);
        const closest = Math.min(
          ...q.options
            .filter((o) => o.id !== q.target.id)
            .map((o) => editDistance(q.target.en, o.en))
        );
        expect(closest).toBeLessThanOrEqual(2);
      }
    }
  });

  it("池子里全是毫不相干的词时，不强塞（凑不够就按数量补齐）", () => {
    const pool = [w("cat"), w("elephant"), w("umbrella"), w("bicycle"), w("mountain")];
    const qs = buildQuizQuestions(pool, rngFrom(7));
    for (const q of qs) {
      expect(q.options).toHaveLength(QUIZ_OPTIONS);
      expect(q.options.filter((o) => o.id === q.target.id)).toHaveLength(1);
    }
  });

  it("池子只有 2 个词时不会死循环、也不会重复选项", () => {
    const pool = [w("cat"), w("hat")];
    const qs = buildQuizQuestions(pool, rngFrom(3));
    for (const q of qs) {
      expect(q.options).toHaveLength(2);
      expect(new Set(q.options.map((o) => o.id)).size).toBe(2);
    }
  });

  it("不同题目的干扰项组合不是同一套（随机补齐仍然生效）", () => {
    const pool = [w("cat"), w("hat"), w("dog"), w("sun"), w("train"), w("apple"), w("bus")];
    const qs = buildQuizQuestions(pool, rngFrom(11));
    const signatures = qs.map((q) =>
      q.options
        .map((o) => o.id)
        .sort()
        .join("|")
    );
    expect(new Set(signatures).size).toBeGreaterThan(1);
  });
});
