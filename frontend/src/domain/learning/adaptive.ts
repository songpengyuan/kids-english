/**
 * 自适应选练（next-item · 阶段 2，见 ADR-009）
 *
 * 输入：候选词 + 每个目标维度的记忆状态；输出：按"此刻最该练"排序的词 / 下一个技能。
 *
 * 优先级（纯函数、确定性，便于单测与解释）：
 * - 未学过（没有状态）→ NEW_PRIORITY，排在到期/将到期词之后、已掌握词之前；
 * - 学过：base = 1 - R（可提取度越低越紧迫），到期额外 +0.25，遗忘次数最多 +0.12；
 * - 已掌握：0.05（除非又被答错——那会打回低稳定性，自动重新进入队列）。
 *
 * 排序是**稳定排序**：同优先级保持传入顺序，所以旧数据（无维度状态）的队列顺序
 * 原样保留，不会因引入引擎而打乱已有复习节奏。
 */
import {
  isMemoryDue,
  isMemoryMastered,
  isNewMemory,
  retrievability,
  type MemoryState,
} from "./fsrs";
import type { SkillDimension } from "./skills";

/** 未学过的新词/新技能的基础优先级 */
export const NEW_SKILL_PRIORITY = 0.35;

export interface AdaptiveOptions<T> {
  /** 本次要练的维度（如复习页 = ["listen"]） */
  dimensions: readonly SkillDimension[];
  /** 查某词某维度的记忆状态（没有 = 未学过） */
  stateOf: (word: T, dimension: SkillDimension) => MemoryState | undefined;
  /** 基准时间（缺省 Date.now；测试注入固定时间） */
  now?: number;
}

/** 单条记忆状态在 now 时刻的"该练程度"（越大越该先练） */
export function skillPriority(state: MemoryState | undefined, now: number): number {
  if (!state || isNewMemory(state)) return NEW_SKILL_PRIORITY;
  if (isMemoryMastered(state)) return 0.05;
  const r = retrievability(state, now);
  let score = 1 - r;
  if (isMemoryDue(state, now)) score += 0.25;
  score += 0.04 * Math.min(3, state.lapses);
  return score;
}

/** 一个词在目标维度里的最高优先级（任一维度该练就算该练） */
export function wordPriority<T>(
  word: T,
  options: Pick<AdaptiveOptions<T>, "dimensions" | "stateOf" | "now">
): number {
  const now = options.now ?? Date.now();
  let best = 0;
  for (const dim of options.dimensions) {
    const p = skillPriority(options.stateOf(word, dim), now);
    if (p > best) best = p;
  }
  return best;
}

/** 按优先级降序重排候选词（稳定排序：同优先级保持原顺序） */
export function rankAdaptive<T>(words: readonly T[], options: AdaptiveOptions<T>): T[] {
  const now = options.now ?? Date.now();
  return words
    .map((word, index) => ({
      word,
      index,
      priority: wordPriority(word, { dimensions: options.dimensions, stateOf: options.stateOf, now }),
    }))
    .sort((a, b) => b.priority - a.priority || a.index - b.index)
    .map((x) => x.word);
}

/** 生成自适应练习队列（可截断到 limit 个） */
export function planAdaptiveQueue<T>(
  words: readonly T[],
  options: AdaptiveOptions<T> & { limit?: number }
): T[] {
  const ranked = rankAdaptive(words, options);
  return options.limit != null ? ranked.slice(0, Math.max(0, options.limit)) : ranked;
}

/** 下一个该练的词（next-item）：按优先级取第一个；可排除已练过的词 */
export function pickNextItem<T>(
  words: readonly T[],
  options: AdaptiveOptions<T> & { exclude?: (word: T) => boolean }
): T | null {
  const pool = options.exclude ? words.filter((w) => !options.exclude!(w)) : words;
  return rankAdaptive(pool, options)[0] ?? null;
}

export interface SkillPick<T> {
  word: T;
  dimension: SkillDimension;
  priority: number;
}

/**
 * 下一个该练的"词 × 维度"技能点：遍历所有候选词的目标维度，取优先级最高者。
 * 同分时按候选词顺序 + 维度顺序（listen → read → speak）稳定取先。
 */
export function pickNextSkill<T>(
  words: readonly T[],
  options: AdaptiveOptions<T>
): SkillPick<T> | null {
  const now = options.now ?? Date.now();
  let best: SkillPick<T> | null = null;
  for (const word of words) {
    for (const dimension of options.dimensions) {
      const priority = skillPriority(options.stateOf(word, dimension), now);
      if (!best || priority > best.priority) best = { word, dimension, priority };
    }
  }
  return best;
}
