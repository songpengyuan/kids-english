/**
 * 拼图拼一拼（puzzle）的纯逻辑：一只动物一题 + 落位判定 + 星级。
 *
 * 与 Vue / 音效 / store 解耦，便于单测（组件层只做拖拽胶水）。
 *
 * 设计取舍（2026-12-10 改版，替换掉"整张绘本封面切 6 块"）：
 * - **一题 = 一只动物**。听到哪个词，就拼那只动物的词图（透明底拼贴贴纸），
 *   切成 2×2 四块。旧版拿整张封面切块，词和块对不上（听到 penguin，抓到的
 *   那块可能是天空），孩子拼完也不知道自己拼的什么。
 * - 一局拼 `PUZZLE_WORD_COUNT` 只动物，每只 4 块：托盘的 4 块**洗牌**，
 *   但格子序固定 0→1→2→3（左上→右上→左下→右下），图才拼得出来。
 * - 目标格按左上→右上→左下→右下推进（可预期），不是随机点哪格就哪格。
 * - 拼完一只进 `showcase`（停在完整图上让孩子看一眼），由视图延时调 `next()`
 *   再换下一只 —— 不留这一下，第四块刚落位板子就清空，孩子看不到自己拼成了什么。
 */
import { computed, ref, shallowRef } from "vue";
import { shuffleWith } from "../utils/quizSession";
import type { Word } from "../data/lessons";

/** 一局拼几只动物 */
export const PUZZLE_WORD_COUNT = 6;
/** 每题切成 2×2 */
export const PUZZLE_GRID = 2;
/** 每题块数 */
export const PUZZLE_CELLS = PUZZLE_GRID * PUZZLE_GRID;

export interface PuzzlePiece {
  /** 这块属于哪只动物 */
  word: Word;
  /** 图上的格子序号（0 起，行优先）；拼完必须各就各位 */
  cell: number;
}

export interface PuzzleRound {
  word: Word;
  /** 托盘里的 4 块（已洗牌） */
  pieces: PuzzlePiece[];
}

export interface PuzzleLayout {
  rounds: PuzzleRound[];
  cols: number;
  rows: number;
}

/** 取有词图的词（无图的词拼不了，直接跳过），最多 PUZZLE_WORD_COUNT 只 */
export function puzzleWords(words: readonly Word[]): Word[] {
  return words.filter((w) => Boolean(w.image)).slice(0, PUZZLE_WORD_COUNT);
}

/** 出题：每只动物一题、四块洗牌；题序 = 课内词序（不洗题目，只洗块） */
export function buildPuzzle(words: readonly Word[], rng: () => number = Math.random): PuzzleLayout {
  const rounds: PuzzleRound[] = puzzleWords(words).map((word) => ({
    word,
    pieces: shuffleWith(
      Array.from({ length: PUZZLE_CELLS }, (_, cell) => ({ word, cell })),
      rng
    ),
  }));
  return { rounds, cols: PUZZLE_GRID, rows: PUZZLE_GRID };
}

export type PlaceResult = "ok" | "miss" | "round" | "done";

export interface PuzzleSessionHooks {
  /** 放对一块 */
  onPlace?: (piece: PuzzlePiece) => void;
  /** 拖到了错的格子（块弹回） */
  onMiss?: (piece: PuzzlePiece) => void;
  /** 拼完一只动物（进入展示态，等 next()） */
  onRound?: (word: Word) => void;
  /** 一局全部拼完（最后一只 next() 之后） */
  onComplete?: () => void;
}

export function usePuzzleSession(
  words: () => Word[],
  hooks: PuzzleSessionHooks = {},
  rng: () => number = Math.random
) {
  const layout = shallowRef<PuzzleLayout>(buildPuzzle(words(), rng));
  /** 当前题号（第几只动物） */
  const roundIndex = ref(0);
  /** 当前题已落位的格子 */
  const placed = ref<Set<number>>(new Set());
  /** 展示中的完整图（拼完一只时非空，视图延时调 next() 清掉） */
  const showcase = ref<Word | null>(null);
  /** 整局是否已结算 */
  const ended = ref(false);
  /** 拖错次数（整局累计，星级依据，与连一连同口径） */
  const misses = ref(0);

  const currentRound = computed<PuzzleRound | null>(
    () => layout.value.rounds[roundIndex.value] ?? null
  );
  const roundCount = computed(() => layout.value.rounds.length);
  /** 当前要拼的那只动物（展示态就是刚拼完的那只） */
  const currentWord = computed<Word | null>(
    () => showcase.value ?? currentRound.value?.word ?? null
  );
  const total = computed(() => roundCount.value * PUZZLE_CELLS);
  const doneCount = computed(() => roundIndex.value * PUZZLE_CELLS + placed.value.size);
  /** 当前该拼的格子：左上→右上→左下→右下第一个还没落位的 */
  const targetCell = computed(() => {
    if (!currentRound.value || showcase.value) return -1;
    for (let c = 0; c < PUZZLE_CELLS; c++) if (!placed.value.has(c)) return c;
    return -1;
  });
  const finished = computed(() => ended.value);
  const percent = computed(() => (total.value ? Math.round((doneCount.value / total.value) * 100) : 0));
  /** 0 次拖错 3 星 / ≤2 次 2 星 / 其余 1 星 */
  const stars = computed(() => (misses.value === 0 ? 3 : misses.value <= 2 ? 2 : 1));

  function switchRound(next: number) {
    roundIndex.value = next;
    placed.value = new Set();
    showcase.value = null;
  }

  /**
   * 落位。`cell` = 落在哪一格，`pieceCell` = 手上这块原本属于哪一格
   * （点按路径两者相同；拖拽路径要分开传 —— 把对的那块拖进错格子必须算错，
   *  否则"拖进错格子才扣星"这条规则永远触发不了，每次都是 3 星）。
   */
  function place(cell: number, pieceCell: number = cell): PlaceResult {
    if (ended.value || showcase.value || !currentRound.value) return "miss";
    const piece = currentRound.value.pieces.find((p) => p.cell === pieceCell);
    if (!piece) return "miss";
    if (cell !== targetCell.value || pieceCell !== targetCell.value) {
      misses.value++;
      hooks.onMiss?.(piece);
      return "miss";
    }
    const next = new Set(placed.value);
    next.add(cell);
    placed.value = next;
    hooks.onPlace?.(piece);

    // 这一只拼完了：停在完整图上（showcase），等视图调 next()
    if (next.size >= PUZZLE_CELLS) {
      const word = currentRound.value.word;
      showcase.value = word;
      hooks.onRound?.(word);
      return roundIndex.value + 1 >= roundCount.value ? "done" : "round";
    }
    return "ok";
  }

  /** 展示态结束：换下一只；已经到最后一只则结算 */
  function next() {
    if (!showcase.value || ended.value) return false;
    if (roundIndex.value + 1 >= roundCount.value) {
      ended.value = true;
      showcase.value = null;
      hooks.onComplete?.();
      return true;
    }
    switchRound(roundIndex.value + 1);
    return true;
  }

  /** 重开（复习页"再练一次"）：清空进度与错次，重新洗牌 */
  function reset() {
    layout.value = buildPuzzle(words(), rng);
    ended.value = false;
    misses.value = 0;
    switchRound(0);
  }

  return {
    layout,
    roundIndex,
    currentRound,
    currentWord,
    roundCount,
    placed,
    showcase,
    misses,
    total,
    doneCount,
    targetCell,
    finished,
    percent,
    stars,
    place,
    next,
    reset,
  };
}