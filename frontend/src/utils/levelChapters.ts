/**
 * 本课关卡「语义分站」：按玩法角色归站，再把过长站切成 2–3 关一屏。
 * 比硬切 wordChapters 更像一条旅程（热身 → 练 → 说 → 玩 → 表演）。
 */
import { splitActKey } from "../data/lessons";
import { wordChapters } from "./wordChapters";

export type LevelChapterKind = "warm" | "practice" | "speak" | "play" | "finale";

export type LevelChapterMeta = {
  kind: LevelChapterKind;
  title: string;
  hint: string;
};

const META: Record<LevelChapterKind, Omit<LevelChapterMeta, "kind">> = {
  warm: { title: "热身站", hint: "听歌 · 学词" },
  practice: { title: "练一练", hint: "听音 · 认图" },
  speak: { title: "说一说", hint: "开口练习" },
  play: { title: "运动会", hint: "游戏闯关" },
  finale: { title: "表演站", hint: "转盘 · 拼图" },
};

const KIND_OF: Record<string, LevelChapterKind> = {
  song: "warm",
  pop: "warm",
  learn: "warm",
  quiz: "practice",
  hear: "practice",
  memory: "practice",
  match: "practice",
  speak: "speak",
  order: "speak",
  talk: "speak",
  cannon: "play",
  whack: "play",
  catch: "play",
  spot: "play",
  spinner: "finale",
  puzzle: "finale",
};

export type LevelChapterItem = { actKey: string };

export type LevelChapter<T extends LevelChapterItem> = LevelChapterMeta & {
  items: T[];
};

function kindOf(actKey: string): LevelChapterKind {
  return KIND_OF[splitActKey(actKey).act] ?? "practice";
}

/**
 * 按关卡序列「连续」切站：同站玩法连续出现才并站，站序与「第 N 关」同向递增。
 * （旧实现按固定 ORDER 分桶，l16 的转盘排在游戏关之后、拼图又在游戏关之后，
 *  会把表演站提到运动会前面，导致站序号与关卡序号错位。）
 *
 * @param rows 玩法关（不含宝箱），按 activityKeys 顺序
 * @param maxPer 单站最多几关（默认 3）；超出再切多屏同名站（加 1/2 序号）
 */
export function levelChapters<T extends LevelChapterItem>(
  rows: readonly T[],
  maxPer = 3
): LevelChapter<T>[] {
  if (!rows.length) return [];

  // 1) 先按连续同类归并成「段」
  const runs: { kind: LevelChapterKind; items: T[] }[] = [];
  for (const r of rows) {
    const k = kindOf(r.actKey);
    const last = runs[runs.length - 1];
    if (last && last.kind === k) last.items.push(r);
    else runs.push({ kind: k, items: [r] });
  }

  // 2) 每段再按 maxPer 切屏；同名站出现多次时统一编号，避免出现两个「表演站」
  const kindTotals = new Map<LevelChapterKind, number>();
  const split = runs.map((run) => {
    const chunks = splitStation(run.items, maxPer);
    kindTotals.set(run.kind, (kindTotals.get(run.kind) ?? 0) + chunks.length);
    return { kind: run.kind, chunks };
  });

  const kindSeen = new Map<LevelChapterKind, number>();
  const out: LevelChapter<T>[] = [];
  for (const { kind, chunks } of split) {
    const meta = META[kind];
    const total = kindTotals.get(kind) ?? 1;
    chunks.forEach((items) => {
      const idx = (kindSeen.get(kind) ?? 0) + 1;
      kindSeen.set(kind, idx);
      out.push({
        kind,
        title: total > 1 ? `${meta.title} ${idx}` : meta.title,
        hint: meta.hint,
        items,
      });
    });
  }
  return out;
}

/** 单站过长再切：优先每屏 2–3；4 关时 2+2，避免「余 1 并回」变成 4 挤一屏。 */
function splitStation<T>(list: T[], maxPer: number): T[][] {
  if (list.length <= maxPer) return [list];
  if (list.length === maxPer + 1) {
    const half = Math.ceil(list.length / 2);
    return [list.slice(0, half), list.slice(half)];
  }
  return wordChapters(list, maxPer);
}
