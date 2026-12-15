import { shuffleWith } from "./quizSession";

/**
 * L16 短冒险编排（docs/gamification/03-l16.md）。
 *
 * 认识(拼图前 2 位) → 寻找(单词炮) → 拍中(打地鼠) → 开口(转盘)。
 * 序列与阵容规则集中在此；LessonView 只消费，不手写下一关算法。
 */
export const ADVENTURE_SEQ = ["puzzle", "cannon", "whack", "spinner"] as const;
export type AdventureAct = (typeof ADVENTURE_SEQ)[number];

/** 文档样板四位：前两位进拼图「认识伙伴」（海豹、大象），后两位一起找/拍/说。 */
export const ADVENTURE_PREFERRED_IDS = ["seal", "elephant", "monkey", "penguin"] as const;

/** 关卡页 / 进度条上的四步路标 */
export const ADVENTURE_STEPS = [
  { actKey: "puzzle" as const, name: "认识伙伴", short: "拼图" },
  { actKey: "cannon" as const, name: "找到伙伴", short: "单词炮" },
  { actKey: "whack" as const, name: "拍一拍", short: "打地鼠" },
  { actKey: "spinner" as const, name: "一起表演", short: "转盘" },
] as const;

/** 短冒险固定 4 位运动员；拼图先认识其中 2 位，后面三关用同一组。 */
export const ADVENTURE_CAST = 4;
export const ADVENTURE_PUZZLE = 2;

export type AdventureNext = { actKey: AdventureAct; name: string };
export type AdventureProgress = { index: number; total: number; done: boolean };

export function isAdventureAct(act: string): act is AdventureAct {
  return (ADVENTURE_SEQ as readonly string[]).includes(act);
}

export function adventureIndex(act: string): number {
  return ADVENTURE_SEQ.indexOf(act as AdventureAct);
}

export function adventureStepMeta(act: string) {
  return ADVENTURE_STEPS.find((s) => s.actKey === act) ?? null;
}

/** 优先文档四位；不足再用洗牌补齐到 4。 */
export function adventureCast<T extends { id: string }>(
  words: readonly T[],
  rng: () => number = Math.random
): T[] {
  if (!words.length) return [];
  const byId = new Map(words.map((w) => [w.id, w]));
  const preferred = ADVENTURE_PREFERRED_IDS.map((id) => byId.get(id)).filter(
    (w): w is T => !!w
  );
  if (preferred.length >= ADVENTURE_CAST) return preferred.slice(0, ADVENTURE_CAST);
  const taken = new Set(preferred.map((w) => w.id));
  const rest = shuffleWith(
    words.filter((w) => !taken.has(w.id)),
    rng
  );
  return [...preferred, ...rest].slice(0, Math.min(ADVENTURE_CAST, words.length));
}

/** 拼图只用阵容前 2 位；单词炮 / 打地鼠 / 转盘用完整阵容。 */
export function adventureRound<T>(cast: readonly T[], act: string): T[] {
  if (act === "puzzle") return cast.slice(0, Math.min(ADVENTURE_PUZZLE, cast.length));
  return [...cast];
}

/** 下一关 key；不在本课 activityKeys 里则视为无下一关（老课没开 cannon 不会误跳）。 */
export function adventureNextKey(act: string, available: readonly string[]): AdventureAct | null {
  const i = adventureIndex(act);
  if (i < 0 || i >= ADVENTURE_SEQ.length - 1) return null;
  const next = ADVENTURE_SEQ[i + 1];
  return available.includes(next) ? next : null;
}

/**
 * 结算页/局内冒险进度。
 * done：末关已出结算，且没有下一关。
 */
export function adventureProgressOf(
  act: string,
  opts: { onResult: boolean; hasNext: boolean }
): AdventureProgress | null {
  const i = adventureIndex(act);
  if (i < 0) return null;
  return {
    index: i + 1,
    total: ADVENTURE_SEQ.length,
    done: opts.onResult && !opts.hasNext && i === ADVENTURE_SEQ.length - 1,
  };
}
