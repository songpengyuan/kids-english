/**
 * 拼图拼一拼（puzzle）的纯逻辑：切块布局 + 落位判定 + 星级。
 *
 * 与 Vue / 音效 / store 解耦，便于单测（组件层只做拖拽胶水）。
 *
 * 设计取舍（2026-12-09）：
 * - **一块 = 图上一个固定格子**。格子序号按课内词序（不是洗牌序），拼完才和原图对得上；
 *   只有**托盘里的顺序**洗牌，所以孩子不能靠"从左往右依次拖"白拿。
 * - 最多 6 块（3 列 × 2 行）。5 岁孩子拖 9 块会烦，6 块刚好收在一屏内，
 *   而 16:9 的封面切成 3×2 每块近似正方形，看得清内容。
 * - 目标格按从左到右、从上到下的顺序推进（可预期），不是随机点哪格就哪格 ——
 *   随机会让"图逐渐长出来"变成"东一块西一块"，失去拼图的推进感。
 */
import { computed, ref, shallowRef } from "vue";
import { shuffleWith } from "../utils/quizSession";
import type { Word } from "../data/lessons";

/** 单块最大数量：3 列 × 2 行 */
export const PUZZLE_MAX_PIECES = 6;

export interface PuzzlePiece {
  word: Word;
  /** 图上的格子序号（0 起，按行优先）；拼完必须各就各位 */
  cell: number;
}

export interface PuzzleLayout {
  /** 托盘里的块（已洗牌） */
  pieces: PuzzlePiece[];
  cols: number;
  rows: number;
}

/** 切块：取课内前 N 个词（N ≤ 6），词序 = 图上格子序 */
export function buildPuzzle(words: readonly Word[], rng: () => number = Math.random): PuzzleLayout {
  const n = Math.min(words.length, PUZZLE_MAX_PIECES);
  const cols = n <= 3 ? Math.max(1, n) : 3;
  const rows = Math.max(1, Math.ceil(n / cols));
  const pieces: PuzzlePiece[] = words.slice(0, n).map((word, cell) => ({ word, cell }));
  return { pieces: shuffleWith(pieces, rng), cols, rows };
}

export type PlaceResult = "ok" | "miss" | "done";

export interface PuzzleSessionHooks {
  /** 放对一块 */
  onPlace?: (piece: PuzzlePiece) => void;
  /** 拖到了错的格子（块弹回） */
  onMiss?: (piece: PuzzlePiece) => void;
  /** 全部拼完 */
  onComplete?: () => void;
}

export function usePuzzleSession(words: () => Word[], hooks: PuzzleSessionHooks = {}, rng: () => number = Math.random) {
  const layout = shallowRef<PuzzleLayout>(buildPuzzle(words(), rng));
  /** 已落位的格子 */
  const placed = ref<Set<number>>(new Set());
  /** 拖错次数（星级依据，与连一连的「按连错次数」同口径） */
  const misses = ref(0);

  const total = computed(() => layout.value.pieces.length);
  const doneCount = computed(() => placed.value.size);
  /** 当前该拼的格子：从左到右、从上到下第一个还没落位的 */
  const targetCell = computed(() => {
    for (let c = 0; c < total.value; c++) if (!placed.value.has(c)) return c;
    return -1;
  });
  const finished = computed(() => placed.value.size >= total.value && total.value > 0);
  const percent = computed(() => (total.value ? Math.round((placed.value.size / total.value) * 100) : 0));
  /** 0 次拖错 3 星 / ≤2 次 2 星 / 其余 1 星 */
  const stars = computed(() => (misses.value === 0 ? 3 : misses.value <= 2 ? 2 : 1));

  /**
   * 落位。`cell` = 落在哪一格，`pieceCell` = 手上这块原本属于哪一格
   * （点按路径两者相同；拖拽路径要分开传 —— 把对的那块拖进错格子必须算错，
   *  否则"拖进错格子才扣星"这条规则永远触发不了，每次都是 3 星）。
   */
  function place(cell: number, pieceCell: number = cell): PlaceResult {
    if (finished.value) return "miss";
    const piece = layout.value.pieces.find((p) => p.cell === pieceCell);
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
    if (next.size >= total.value) {
      hooks.onComplete?.();
      return "done";
    }
    return "ok";
  }

  /** 重开（复习页"再练一次"）：清空落位与错误计数，重新洗牌 */
  function reset() {
    layout.value = buildPuzzle(words(), rng);
    placed.value = new Set();
    misses.value = 0;
  }

  return {
    layout,
    placed,
    misses,
    total,
    doneCount,
    targetCell,
    finished,
    percent,
    stars,
    place,
    reset,
  };
}
