import { describe, expect, it } from "vitest";
import { emojiCoverUrl } from "../emojiCover";
import lessonsRaw from "../../data/lessons.json";

const lessons = (Array.isArray(lessonsRaw) ? lessonsRaw : (lessonsRaw as any).lessons) as {
  id: string;
  emoji?: string;
}[];
const lessonEmoji = Object.fromEntries(lessons.map((l) => [l.id, l.emoji]));

describe("emojiCoverUrl", () => {
  it("每节课都有自托管封面：不许回退成系统 emoji", () => {
    // l14 🦁 / l15 🦘 / l16 🐧 曾因没登记码位，课程列表最后三课直接显示系统 emoji，
    // 和前七课的插画封面画风对不上。这条用例把"漏登记"钉死。
    // （文件是否真的在 public/covers 下，由 scripts/validate-data.mjs 查盘兜底）
    const missing = lessons.filter((l) => !emojiCoverUrl(l.emoji)).map((l) => `${l.id}:${l.emoji ?? "-"}`);
    expect(missing).toEqual([]);
  });

  it("课程 emoji 一律映射到 512 透明 WebP 封面路径", () => {
    expect(emojiCoverUrl(lessonEmoji.l14)).toBe("/covers/1f981.webp");
    expect(emojiCoverUrl(lessonEmoji.l15)).toBe("/covers/1f998.webp");
    expect(emojiCoverUrl(lessonEmoji.l16)).toBe("/covers/1f427.webp");
    expect(emojiCoverUrl(lessonEmoji.l17)).toBe("/covers/1f479.webp");
  });

  it("资产集外的 emoji 返回 null，由调用方回退文本", () => {
    expect(emojiCoverUrl("🦄")).toBeNull();
    expect(emojiCoverUrl("👨‍👩‍👧")).toBeNull();
    expect(emojiCoverUrl(null)).toBeNull();
  });

  it("过滤变体选择符 FE0F 后仍能命中", () => {
    expect(emojiCoverUrl("👆\uFE0F")).toBe("/covers/1f446.webp");
  });
});