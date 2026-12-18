// @vitest-environment jsdom
/**
 * 贴纸册派生（utils/stickerBook，Kid-First P3 · S4）：
 *  - 每课一页 6 格（3×2）；长课等距取样覆盖首尾；
 *  - 解锁 = 答对过该词；「完成一课必得一张」= 全部玩法玩过 → 第 0 格保底；
 *  - 零新存储：纯派生自 progress。
 */
import { describe, expect, it } from "vitest";
import { lessons, activityKeys } from "../../data/lessons";
import type { LessonProgress } from "../../stores/progress/shared";
import {
  STICKER_PAGE_SIZE,
  lessonAllPlayed,
  stickerEarned,
  stickerId,
  stickerPagesOf,
  stickerWords,
} from "../stickerBook";

const l4 = lessons.find((l) => l.id === "l4")!;
const l11 = lessons.find((l) => l.id === "l11")!;

describe("stickerWords · 每页选词", () => {
  it("≤ 6 个词全上", () => {
    expect(stickerWords(l4.words.slice(0, 5))).toHaveLength(5);
    expect(stickerWords(l4.words).length).toBeLessThanOrEqual(STICKER_PAGE_SIZE);
  });

  it("多于 6 个词等距取 6 个：含首尾、不重复（l11 19 词）", () => {
    const picked = stickerWords(l11.words);
    expect(picked).toHaveLength(STICKER_PAGE_SIZE);
    expect(picked[0].id).toBe(l11.words[0].id);
    expect(picked[picked.length - 1].id).toBe(l11.words[l11.words.length - 1].id);
    expect(new Set(picked.map((w) => w.id)).size).toBe(STICKER_PAGE_SIZE);
  });

  it("空词表 → 空", () => {
    expect(stickerWords([])).toEqual([]);
  });
});

describe("lessonAllPlayed · 完成一课口径", () => {
  const keys = activityKeys(l4);

  it("无进度 / 只玩了一部分 → 未完成", () => {
    expect(lessonAllPlayed(l4, undefined)).toBe(false);
    expect(lessonAllPlayed(l4, { completed: keys.slice(0, -1) })).toBe(false);
  });

  it("completed 含全部玩法关 → 完成（多出 chest 不影响）", () => {
    expect(lessonAllPlayed(l4, { completed: [...keys, "chest"] })).toBe(true);
  });
});

describe("stickerEarned · 单格解锁", () => {
  const lp: LessonProgress = { words: { seahorse: { correct: 1 } } };

  it("答对过这个词 → 解锁（任意格）", () => {
    expect(stickerEarned(lp, "seahorse", 3, false)).toBe(true);
  });

  it("只答错 / 只看过但没答对 → 不解锁", () => {
    expect(stickerEarned({ words: { seahorse: { wrong: 2, seen: 1 } } }, "seahorse", 0, false)).toBe(false);
    expect(stickerEarned({ words: { seahorse: { correct: 0 } } }, "seahorse", 0, false)).toBe(false);
  });

  it("完成一课 → 第 0 格保底点亮（其余格仍要答对）", () => {
    expect(stickerEarned(undefined, "seahorse", 0, true)).toBe(true);
    expect(stickerEarned(undefined, "jellyfish", 1, true)).toBe(false);
  });
});

describe("stickerPagesOf · 全部课贴纸页", () => {
  it("全新进度：每课一页 6 格、全部未得、计数 0", () => {
    const pages = stickerPagesOf(lessons, {});
    expect(pages).toHaveLength(lessons.length);
    for (const p of pages) {
      expect(p.total).toBe(STICKER_PAGE_SIZE);
      expect(p.slots).toHaveLength(STICKER_PAGE_SIZE);
      expect(p.earnedCount).toBe(0);
      expect(p.slots.every((s) => !s.earned)).toBe(true);
    }
  });

  it("完成 l4 全部玩法 → l4 至少有 1 张可见贴纸（保底），且只有 l4 亮", () => {
    const pages = stickerPagesOf(lessons, { l4: { completed: activityKeys(l4) } });
    const page4 = pages.find((p) => p.lesson.id === "l4")!;
    expect(page4.earnedCount).toBeGreaterThanOrEqual(1);
    expect(page4.slots[0].earned).toBe(true);
    expect(pages.filter((p) => p.earnedCount > 0)).toHaveLength(1);
  });

  it("答对某个词 → 该词所在格解锁（id = lessonId:wordId）", () => {
    const page4Words = stickerPagesOf(lessons, {}).find((p) => p.lesson.id === "l4")!.slots;
    const target = page4Words[2].word;
    const pages = stickerPagesOf(lessons, { l4: { words: { [target.id]: { correct: 1 } } } });
    const page4 = pages.find((p) => p.lesson.id === "l4")!;
    expect(page4.earnedCount).toBe(1);
    const slot = page4.slots.find((s) => s.word.id === target.id)!;
    expect(slot.id).toBe(stickerId("l4", target.id));
    expect(slot.earned).toBe(true);
  });
});
