/**
 * 听音选图（quiz）的纯逻辑：出题、洗牌、首次答对率到星级的换算。
 * 与 Vue / 音效 / store 解耦，便于单测（组件层只做胶水）。
 */
import { starsForRatio } from "./stars";

export interface QuizWord {
  id: string;
  en: string;
  lessonId: string;
}

export interface QuizQuestion<T extends QuizWord> {
  target: T;
  options: T[];
}

/** 每题选项数：1 个正确 + 3 个干扰 */
export const QUIZ_OPTIONS = 4;

/** Fisher-Yates 洗牌（可注入 rng 便于测试；不改变入参） */
export function shuffleWith<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 出题选项（阶段 2 新增：自适应队列需要保持既定顺序，不洗牌） */
export interface QuizBuildOptions {
  /** 保持传入词序（自适应队列的"最该练的先出"）；默认 false = 洗牌 */
  preserveOrder?: boolean;
}

/** 只留字母：标点/空格/大小写不参与"像不像"的判断（"ice cream" 与 "icecream" 同词） */
function normalizeEn(s: string): string {
  return s.toLowerCase().replace(/[^a-z]/g, "");
}

/** 编辑距离（Levenshtein，词都很短，两重循环足够） */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1, // 删
        cur[j - 1] + 1, // 增
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1) // 换
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 听起来容易混的辅音组（c/k、b/p、d/t 这类，孩子是靠"嘴型+首音"分辨的） */
const SOUND_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["c", "k"],
  ["b", "p"],
  ["d", "t"],
  ["g", "k"],
  ["f", "v"],
  ["s", "z"],
  ["m", "n"],
  ["l", "r"],
];

function sameSoundGroup(x: string, y: string): boolean {
  if (!x || !y) return false;
  return SOUND_PAIRS.some(([a, b]) => (x === a && y === b) || (x === b && y === a));
}

/**
 * "像不像"打分（越小越像）：同首音 > 同韵尾 > 长度相同 > 拼写距离近。
 * 用于挑**最小对立**干扰项——孩子答错时才真的在分辨 /b/ 与 /p/，
 * 而不是在四个毫不相干的词里排除三个。
 */
export function confusability(a: string, b: string): number {
  const x = normalizeEn(a);
  const y = normalizeEn(b);
  if (!x || !y) return 999;
  let score = editDistance(x, y) * 10;
  if (x[0] === y[0]) score -= 6;
  else if (sameSoundGroup(x[0], y[0])) score -= 4;
  if (x[x.length - 1] === y[y.length - 1]) score -= 4; // 同韵尾（cat / hat）
  if (x.length === y.length) score -= 1;
  return score;
}

/**
 * 出题：每个单词一题，选项 = 正确项 + 干扰项。
 *
 * @param words   本次要考的词（每题一个）
 * @param pool    干扰项来源（默认同 words；复习页会传全词库做跨课干扰）
 * @param keyOf   词的唯一键（默认 word.id；复习页用 lessonId:id，避免跨课同 id 串味）
 * @param options preserveOrder=true 时保持传入顺序（自适应队列），否则洗牌
 */
export function buildQuizQuestions<T extends QuizWord>(
  words: readonly T[],
  rng: () => number = Math.random,
  pool: readonly T[] = words,
  keyOf: (w: T) => string = (w) => w.id,
  options: QuizBuildOptions = {}
): QuizQuestion<T>[] {
  const ordered = options.preserveOrder ? [...words] : shuffleWith(words, rng);
  return ordered.map((target) => {
    const need = QUIZ_OPTIONS - 1;
    // 先洗一次：既是随机基准，也当"同等像"时的随机次序用（避免每题干扰项完全固定）
    const cands = shuffleWith(
      pool.filter((w) => keyOf(w) !== keyOf(target)),
      rng
    );
    const distractors: T[] = [];
    // 1) 至少一个"最小对立"：在最像的候选里挑一个（拼写/首音/韵尾足够接近才算）
    let best: T | null = null;
    let bestScore = Infinity;
    for (const c of cands) {
      const sc = confusability(target.en, c.en);
      if (sc < bestScore) {
        bestScore = sc;
        best = c;
      }
    }
    // 30 ≈ 编辑距离 3 且无共同首音/韵尾；更小的分数才是真正"容易混"
    if (best && bestScore < 30) {
      distractors.push(best);
    }
    // 2) 其余名额从洗过的候选里补：保证每题的干扰项组合不完全一样
    for (const c of cands) {
      if (distractors.length >= need) break;
      if (!distractors.includes(c)) distractors.push(c);
    }
    return { target, options: shuffleWith([target, ...distractors], rng) };
  });
}

/**
 * 星级 = 首次答对率。
 *
 * 为什么不是"总答对数"：本玩法规则是"答错不推进、必须选对才能下一题"，
 * 所以总答对数在结束时必然等于题数（恒 3 星）。
 * 改成"第一下就选对的比例"，星级才真正反映掌握程度，
 * 也与连一连（按连错次数）、跟我读（按首次通过率）的口径一致。
 */
export function starsForFirstTry(firstTryRight: number, total: number): number {
  if (total <= 0) return 1;
  return starsForRatio(firstTryRight / total);
}
