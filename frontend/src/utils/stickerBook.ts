/**
 * 贴纸册（Kid-First P3 · S4）—— 贴纸数据的纯派生口径。
 *
 * 每课一页贴纸（3×2 = 6 格），每格 = 本课一个词的模切贴纸：
 * - 选词：≤6 个词全上；多于 6 个按等距取样（覆盖首尾与中间，长课不会只剩开头几个颜色词）；
 * - 解锁：答对过该词（progress.words[wordId].correct >= 1）→ 这张贴纸落进册子；
 * - 保底：本课全部玩法关都玩过（completed 含全部 activityKeys）→ 第 0 格必亮
 *   「完成一课必定获得一张可见贴纸」，不依赖某道题恰好答对；
 * - **零新存储**：全部由 progress 派生（localStorage 离线可看 + 进度上云后换设备同一份）。
 *   「新」角标是设备本地的已看记录，不参与云同步（见 composables/useStickerBook.ts）。
 */
import { activityKeys, type Lesson, type Word } from "../data/lessons";
import type { LessonProgress } from "../stores/progress/shared";

/** 每页格数：3 列 × 2 行（S4 贴纸页） */
export const STICKER_PAGE_SIZE = 6;

/** 设备本地「已看过的新贴纸」存储键（仅角标用，丢了只是角标不再显示，不影响收集） */
export const STICKER_SEEN_KEY = "kids-english-stickers-seen-v1";

/** 玩过整课所需的字段（activityKeys 的入参子集，测试可只给这几个字段） */
type ActivityLesson = Pick<Lesson, "phrases" | "words" | "wordGroups" | "spinner" | "song" | "games">;
type PlayedLesson = ActivityLesson & Pick<Lesson, "id">;

export interface StickerSlot {
  /** 贴纸 id：`${lessonId}:${wordId}`（已看记录与测试选择器共用） */
  id: string;
  word: Word;
  earned: boolean;
}

export interface StickerPage {
  lesson: Lesson;
  slots: StickerSlot[];
  /** 本页已得张数 */
  earnedCount: number;
  /** 本页总格数（= slots.length，通常 6） */
  total: number;
}

export function stickerId(lessonId: string, wordId: string): string {
  return `${lessonId}:${wordId}`;
}

/**
 * 一页上放哪几个词的贴纸。
 * ≤ max 时原样全上；更多时在词表上等距取样（n > max 时下标严格递增、不重复，首尾必含）。
 */
export function stickerWords(words: readonly Word[], max = STICKER_PAGE_SIZE): Word[] {
  if (max <= 0) return [];
  if (words.length <= max) return words.slice(0, max);
  const out: Word[] = [];
  for (let i = 0; i < max; i++) {
    out.push(words[Math.round((i * (words.length - 1)) / (max - 1))]);
  }
  return out;
}

/** 本课全部玩法关都玩过（completed 含全部 activityKeys）——「完成一课」口径 */
export function lessonAllPlayed(lesson: PlayedLesson, lp?: LessonProgress): boolean {
  const completed = (lp?.completed as string[] | undefined) || [];
  const keys = activityKeys(lesson);
  return keys.length > 0 && keys.every((k) => completed.includes(k));
}

/**
 * 单格是否已解锁：
 * - 答对过这个词（correct >= 1）→ 已得；
 * - 本课全部玩法玩过 → 第 0 格保底点亮（完成一课必得一张）。
 */
export function stickerEarned(
  lp: LessonProgress | undefined,
  wordId: string,
  slotIndex: number,
  lessonDone: boolean
): boolean {
  const correct = lp?.words?.[wordId]?.correct || 0;
  return correct >= 1 || (slotIndex === 0 && lessonDone);
}

/** 全部课的贴纸页（每课一页，3×2 格） */
export function stickerPagesOf(
  lessons: readonly Lesson[],
  progress: Record<string, LessonProgress | undefined>
): StickerPage[] {
  return lessons.map((lesson) => {
    const lp = progress[lesson.id];
    const done = lessonAllPlayed(lesson, lp);
    const slots = stickerWords(lesson.words).map<StickerSlot>((word, i) => ({
      id: stickerId(lesson.id, word.id),
      word,
      earned: stickerEarned(lp, word.id, i, done),
    }));
    return {
      lesson,
      slots,
      earnedCount: slots.filter((s) => s.earned).length,
      total: slots.length,
    };
  });
}
