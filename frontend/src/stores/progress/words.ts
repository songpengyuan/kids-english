/**
 * 单词掌握度域：学习事件记录 + 间隔重复（SRS）队列 + 掌握度概览。
 * 不依赖数据层（lessons）——队列条目不含词面信息，en/zh 由调用方查。
 *
 * 阶段 2 起并存两套记忆状态（见 ADR-009）：
 * - 旧 SRS（stage/dueAt，1/3/7/14 天）：词级粗粒度，老数据与既有测试依赖它；
 *   没有维度数据（words[..].dims.listen 缺失）的词继续走它。
 * - 维度化记忆（dims：listen/read/speak，FSRS-lite）：每个维度独立的
 *   稳定性/难度/到期时间；只要存在 listen 维度，复习队列/掌握判定就以它为准。
 */
import {
  MASTERED_STAGE,
  isMastered,
  onCorrect,
  onWrong,
  seedFromCounts,
  type SrsState,
} from "../../utils/reviewSchedule";
import {
  SKILL_DIMENSIONS,
  createMemoryState,
  isMemoryMastered,
  isNewMemory,
  reviewMemory,
  type Rating,
  type SkillDimension,
} from "../../domain/learning";
import { countsOf, isLessonKey, srsOf, type ProgressMap, type ReviewItem, type WordStat } from "./shared";

/** 单个维度的掌握度统计（家长报告分项展示） */
export interface DimensionStat {
  /** 有该维度学习记录的词数 */
  tracked: number;
  /** 该维度已掌握词数 */
  mastered: number;
  /** 该维度已到期词数 */
  due: number;
}

export interface WordMasteryDomain {
  recordWord: (
    lessonId: string,
    wordId: string,
    delta: {
      seen?: number;
      correct?: number;
      wrong?: number;
      answered?: number;
      firstTryRight?: number;
    }
  ) => void;
  /**
   * 维度化记忆更新（阶段 2 · FSRS-lite）：按评分推进某维度记忆状态。
   * 由 domain 的 memory 投影器调用（领域写入口）；组件不直接调用。
   */
  recordDimension: (
    lessonId: string,
    wordId: string,
    dimension: SkillDimension,
    rating: Rating,
    now?: number
  ) => void;
  getReviewQueue: (now?: number) => ReviewItem[];
  getUnmasteredWords: (now?: number) => ReviewItem[];
  masterySummary: (now?: number) => { tracked: number; mastered: number; learning: number; due: number };
  /** 分项（听/认/说）掌握度概览：家长报告展示维度化掌握度 */
  dimensionSummary: (now?: number) => Record<SkillDimension, DimensionStat>;
}

export function createWordMastery(opts: {
  progress: ProgressMap;
  /** 持久化 + 触发云上报（门面 save()，见 index.ts） */
  save: () => void;
}): WordMasteryDomain {
  const { progress, save } = opts;

  /**
   * 记录一个单词的一次学习事件（幂等累加）。
   * @param lessonId 词所属课时
   * @param wordId   词 id
   * @param delta    本次事件：{ seen?: 1, correct?: 1, wrong?: 1 }（只传发生的那项）
   */
  function recordWord(
    lessonId: string,
    wordId: string,
    delta: {
      seen?: number;
      correct?: number;
      wrong?: number;
      answered?: number;
      firstTryRight?: number;
    }
  ) {
    const l = (progress[lessonId] || { words: {} }) as ProgressMap[string];
    l.words = l.words || {};
    const w = (l.words[wordId] = l.words[wordId] || {});
    const now = Date.now();
    // 本次更新之前的计数：老单词对象没有 SRS 字段时用它折算初始 stage
    const before = {
      correct: (w.correct || 0) - (delta.correct || 0),
      wrong: (w.wrong || 0) - (delta.wrong || 0),
      lastAt: w.lastAt,
    };
    if (delta.seen) w.seen = (w.seen || 0) + delta.seen;
    if (delta.correct) w.correct = (w.correct || 0) + delta.correct;
    if (delta.wrong) w.wrong = (w.wrong || 0) + delta.wrong;
    // 首答率口径：分母 = 作答次数，分子 = 第一下就对的次数（家长报告用）
    if (delta.answered) w.answered = (w.answered || 0) + delta.answered;
    if (delta.firstTryRight) w.firstTryRight = (w.firstTryRight || 0) + delta.firstTryRight;
    // 间隔重复：答错打回 stage 0，答对进一级（1/3/7/14 天 → 掌握）
    const prevSrs: SrsState =
      typeof w.stage === "number" && typeof w.dueAt === "number"
        ? { stage: w.stage, dueAt: w.dueAt }
        : seedFromCounts(before, now);
    // 按次数逐次推进（调用方通常一次一个：答对 +1 / 答错 +1；多条一起报也按序折算）
    let srs: SrsState = prevSrs;
    for (let i = 0; i < Math.max(0, delta.correct || 0); i++) srs = onCorrect(srs, now);
    for (let i = 0; i < Math.max(0, delta.wrong || 0); i++) srs = onWrong(srs, now);
    w.stage = srs.stage;
    w.dueAt = srs.dueAt;
    w.lastAt = now;
    progress[lessonId] = l;
    save();
  }

  /**
   * 维度化记忆更新（阶段 2 · FSRS-lite）：一个词的一个维度独立排期。
   * 只由 domain 的 memory 投影器消费 item_answered 后调用（唯一写入口）。
   */
  function recordDimension(
    lessonId: string,
    wordId: string,
    dimension: SkillDimension,
    rating: Rating,
    now = Date.now()
  ) {
    const l = (progress[lessonId] || { words: {} }) as ProgressMap[string];
    l.words = l.words || {};
    const w = (l.words[wordId] = l.words[wordId] || {});
    const dims = (w.dims = w.dims || {});
    const prev = dims[dimension] ?? createMemoryState(now);
    dims[dimension] = reviewMemory(prev, rating, now);
    w.lastAt = now;
    progress[lessonId] = l;
    save();
  }

  /**
   * 词的有效 SRS 状态（内部统一口径）：
   * - 有 listen 维度记忆 → 用 FSRS-lite 的掌握/到期（stage 由连续成功次数折算，仅供展示）；
   * - 没有维度数据（老数据 / 未迁移写法）→ 退回旧的 stage/dueAt（行为与阶段 1 完全一致）。
   */
  function effectiveSrs(w: WordStat, now: number): SrsState {
    const listen = w.dims?.listen;
    if (listen && !isNewMemory(listen)) {
      const mastered = isMemoryMastered(listen);
      return {
        stage: mastered ? MASTERED_STAGE : Math.min(MASTERED_STAGE - 1, Math.max(0, listen.reps)),
        dueAt: mastered ? 0 : listen.dueAt,
      };
    }
    return srsOf(w, now);
  }

  /**
   * 到期需要复习的词（间隔重复队列）：未掌握 且 已到期，按到期时间升序。
   * 返回不含词面信息（en/zh 由调用方经 lessons 数据查询），保持 store 不依赖数据层。
   */
  function getReviewQueue(now = Date.now()): ReviewItem[] {
    const out: ReviewItem[] = [];
    for (const id of Object.keys(progress)) {
      if (!isLessonKey(id)) continue;
      const words = progress[id]?.words;
      if (!words) continue;
      for (const wordId of Object.keys(words)) {
        const s = effectiveSrs(words[wordId], now);
        if (isMastered(s) || s.dueAt > now) continue;
        out.push({ lessonId: id, wordId, stage: s.stage, dueAt: s.dueAt, ...countsOf(words[wordId]) });
      }
    }
    out.sort((a, b) => a.dueAt - b.dueAt);
    return out;
  }

  /** 尚未掌握的词（家长报告"待巩固"清单），按到期时间升序（最该练的在前面） */
  function getUnmasteredWords(now = Date.now()): ReviewItem[] {
    const out: ReviewItem[] = [];
    for (const id of Object.keys(progress)) {
      if (!isLessonKey(id)) continue;
      const words = progress[id]?.words;
      if (!words) continue;
      for (const wordId of Object.keys(words)) {
        const s = effectiveSrs(words[wordId] as WordStat, now);
        if (isMastered(s)) continue;
        out.push({ lessonId: id, wordId, stage: s.stage, dueAt: s.dueAt, ...countsOf(words[wordId]) });
      }
    }
    out.sort((a, b) => a.dueAt - b.dueAt);
    return out;
  }

  /**
   * 掌握度概览（家长报告 + 今日目标用）：
   * tracked = 有学习记录的词数、mastered = 已掌握、due = 今天到期该复习的词数。
   * 课程总词数由调用方（数据层）提供，store 不依赖 lessons。
   */
  function masterySummary(now = Date.now()) {
    let tracked = 0;
    let mastered = 0;
    let due = 0;
    for (const id of Object.keys(progress)) {
      if (!isLessonKey(id)) continue;
      const words = progress[id]?.words;
      if (!words) continue;
      for (const wordId of Object.keys(words)) {
        tracked++;
        const s = effectiveSrs(words[wordId], now);
        if (isMastered(s)) mastered++;
        else if (s.dueAt <= now) due++;
      }
    }
    return { tracked, mastered, learning: tracked - mastered, due };
  }

  /**
   * 分项（听/认/说）掌握度概览：只统计有对应维度记忆状态的词。
   * 家长报告的分项展示用；老数据（无 dims）不计入，不虚报。
   */
  function dimensionSummary(now = Date.now()): Record<SkillDimension, DimensionStat> {
    const out = {
      listen: { tracked: 0, mastered: 0, due: 0 },
      read: { tracked: 0, mastered: 0, due: 0 },
      speak: { tracked: 0, mastered: 0, due: 0 },
    } as Record<SkillDimension, DimensionStat>;
    for (const id of Object.keys(progress)) {
      if (!isLessonKey(id)) continue;
      const words = progress[id]?.words;
      if (!words) continue;
      for (const wordId of Object.keys(words)) {
        const dims = words[wordId]?.dims;
        if (!dims) continue;
        for (const dim of SKILL_DIMENSIONS) {
          const st = dims[dim];
          if (!st || isNewMemory(st)) continue;
          out[dim].tracked++;
          if (isMemoryMastered(st)) out[dim].mastered++;
          else if (st.dueAt <= now) out[dim].due++;
        }
      }
    }
    return out;
  }

  return { recordWord, recordDimension, getReviewQueue, getUnmasteredWords, masterySummary, dimensionSummary };
}
