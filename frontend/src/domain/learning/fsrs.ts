/**
 * FSRS-lite —— 单词维度级记忆排期（阶段 2 学习引擎，见 ADR-009）
 *
 * 与 `utils/reviewSchedule.ts` 的旧 SRS 关系：
 * - 旧 SRS（stage 0..4 + 1/3/7/14 天）继续保留：它是"词级"粗粒度状态，
 *   老数据没有维度信息、已有测试也锁着它的语义；
 * - 本文件是"维度级"记忆模型（listen / read / speak 各自独立）：
 *   用稳定性（stability，天）+ 难度（difficulty，1..10）描述一条记忆，
 *   复习时按"当前可提取度 R"推算下次到期时间。间隔由记忆模型算出，
 *   记得越牢间隔越长，不是固定 1/3/7/14 阶梯。
 *
 * 为什么叫 FSRS-lite 而不是直接上 fsrs.js：
 * - 面向 5 岁孩子的词量（≤几百词）不需要参数拟合/训练；固定权重、确定性输出
 *   更便于单测与解释（家长能看懂"这个词你隔了多久还记得"）；
 * - 仓库零外部算法依赖、事件/存储离线优先，纯函数实现可以随事件投影器同步调用。
 *
 * 数学内核沿用 FSRS-4.5 的幂曲线（R(t,S) = (1 + 19/81 · t/S)^-0.5）：
 * - t = S 时 R = 0.9（目标保持率），因此"间隔（天）≈ 稳定性 S"；
 * - 答对时按 (1-R)、评分、难度放大稳定性：低可提取度下回忆成功，记忆增益更大；
 * - 答错（again）打回低稳定性并记为遗忘，明天再来（与旧 SRS"明天见"一致）；
 * - 难度影响稳定性增幅（越难记的词增幅越小），评分会反向修正难度。
 */
import { DAY_MS } from "../../utils/reviewSchedule";

export { DAY_MS };

/** 评分：1 忘记 / 2 勉强（提示后才对） / 3 记得（独立答对） / 4 轻松 */
export type Rating = 1 | 2 | 3 | 4;

export const RATINGS = { again: 1, hard: 2, good: 3, easy: 4 } as const;

/** 一条记忆状态（按词 × 技能维度存储，见 WordStat.dims） */
export interface MemoryState {
  /** 记忆稳定性（天）：可提取度降到 90% 所需的时间 */
  stability: number;
  /** 难度（1..10，越高越难记） */
  difficulty: number;
  /** 下次到期时间（毫秒时间戳） */
  dueAt: number;
  /** 连续成功复习次数（答错归零） */
  reps: number;
  /** 累计遗忘次数（答错次数） */
  lapses: number;
  /** 上一次复习时间（毫秒时间戳；0 = 从未复习） */
  lastAt: number;
  /** 上一次评分（可缺省：旧数据/手工构造状态没有） */
  lastRating?: Rating;
}

/** 达到该稳定性（天）且连续答对够次数 → 视为"已掌握" */
export const MASTERED_STABILITY_DAYS = 14;
export const MASTERED_MIN_REPS = 3;

/** 首次作答（新词）各评分对应的初始稳定性（天）与初始难度 */
export const INITIAL_STABILITY: Record<Rating, number> = { 1: 1, 2: 1.5, 3: 2.5, 4: 4 };
export const INITIAL_DIFFICULTY: Record<Rating, number> = { 1: 6.5, 2: 5.5, 3: 4.5, 4: 3.5 };

const MIN_STABILITY = 0.5;
const MAX_STABILITY = 365;
const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 10;
const DEFAULT_DIFFICULTY = 5;

/** FSRS-4.5 的幂曲线参数：R(t,S) = (1 + FACTOR · t / S)^DECAY，t=S 时 R=0.9 */
const FSRS_DECAY = -0.5;
const FSRS_FACTOR = 19 / 81;

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}

/** 一条"从未学过"的记忆状态（stability 0 / lastAt 0 即 isNewMemory） */
export function createMemoryState(now: number): MemoryState {
  return {
    stability: 0,
    difficulty: DEFAULT_DIFFICULTY,
    dueAt: now,
    reps: 0,
    lapses: 0,
    lastAt: 0,
  };
}

/** 是否还没有任何复习记录（新词 / 空状态） */
export function isNewMemory(state: MemoryState): boolean {
  return state.stability <= 0 || state.lastAt <= 0;
}

/**
 * 当前可提取度 R ∈ (0,1]：上次复习后到 now 还记得的概率估计。
 * 新词返回 0；刚复习/时间倒退按 1 处理。
 */
export function retrievability(state: MemoryState, now: number): number {
  if (isNewMemory(state)) return 0;
  if (now <= state.lastAt) return 1;
  const elapsedDays = (now - state.lastAt) / DAY_MS;
  const r = Math.pow(1 + FSRS_FACTOR * (elapsedDays / state.stability), FSRS_DECAY);
  return clamp(r, 0, 1);
}

/** 稳定性（天）→ 下次复习间隔（天，至少 1 天；90% 保持率下间隔≈稳定性） */
export function intervalDaysFor(stability: number): number {
  return Math.max(1, Math.round(stability));
}

/** 评分 → 是否算一次成功回忆（2/3/4 成功，1 遗忘） */
export function isSuccessRating(rating: Rating): boolean {
  return rating >= 2;
}

/**
 * 复习一次后的新记忆状态（纯函数）。
 *
 * 语义：
 * - 新词：按评分取初始稳定性/难度；答错（again）明天再来，答对其间隔≈初始稳定性；
 * - 已学词答错：遗忘次数 +1、连续成功归零、稳定性大幅回落（最多 2 天）、明天再来；
 * - 已学词答对：稳定性按评分 × 难度 × "低可提取度补偿 (1+1.2(1-R))"放大，
 *   难度按评分微调（hard 更难、good 略降、easy 明显降低），到期 = now + round(稳定性)。
 */
export function reviewMemory(state: MemoryState, rating: Rating, now: number): MemoryState {
  if (isNewMemory(state)) {
    const stability = INITIAL_STABILITY[rating];
    const difficulty = INITIAL_DIFFICULTY[rating];
    return {
      stability,
      difficulty,
      dueAt: now + (rating === 1 ? 1 : intervalDaysFor(stability)) * DAY_MS,
      reps: rating === 1 ? 0 : 1,
      lapses: rating === 1 ? 1 : 0,
      lastAt: now,
      lastRating: rating,
    };
  }

  const r = retrievability(state, now);

  if (rating === 1) {
    return {
      // 遗忘后记忆回到"很浅"的状态（保留一点残留，最多 2 天），固定明天再复习
      stability: clamp(Math.min(state.stability * 0.25, 2), MIN_STABILITY, MAX_STABILITY),
      difficulty: clamp(state.difficulty + 1.2, MIN_DIFFICULTY, MAX_DIFFICULTY),
      dueAt: now + DAY_MS,
      reps: 0,
      lapses: state.lapses + 1,
      lastAt: now,
      lastRating: rating,
    };
  }

  const difficultyFactor = 0.6 + 0.4 * ((11 - state.difficulty) / 7);
  const ease = rating === 2 ? 0.55 : rating === 3 ? 1 : 1.3;
  const successBonus = 1 + 1.2 * (1 - r);
  const growth = 1 + ease * difficultyFactor * successBonus;
  const stability = clamp(state.stability * growth, MIN_STABILITY, MAX_STABILITY);
  const difficulty = clamp(
    state.difficulty + (rating === 2 ? 0.4 : rating === 3 ? -0.1 : -0.4),
    MIN_DIFFICULTY,
    MAX_DIFFICULTY
  );
  return {
    stability,
    difficulty,
    dueAt: now + intervalDaysFor(stability) * DAY_MS,
    reps: state.reps + 1,
    lapses: state.lapses,
    lastAt: now,
    lastRating: rating,
  };
}

/** 是否已掌握：连续成功 ≥3 次且稳定性 ≥14 天（记住后间隔两周以上仍能回忆） */
export function isMemoryMastered(state: MemoryState): boolean {
  return state.reps >= MASTERED_MIN_REPS && state.stability >= MASTERED_STABILITY_DAYS;
}

/** 是否到期：未掌握且 dueAt 已到（新词/空状态不算到期） */
export function isMemoryDue(state: MemoryState, now: number): boolean {
  if (isNewMemory(state) || isMemoryMastered(state)) return false;
  return state.dueAt <= now;
}

/** 一次答题结果 → FSRS 评分（5 岁场景的保守映射：先答对才算 good，提示后对算 hard） */
export function ratingForOutcome(outcome: { correct: boolean; firstTry?: boolean }): Rating {
  if (!outcome.correct) return 1;
  return outcome.firstTry === false ? 2 : 3;
}
