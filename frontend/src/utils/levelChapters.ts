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

const ORDER: LevelChapterKind[] = ["warm", "practice", "speak", "play", "finale"];

export type LevelChapterItem = { actKey: string };

export type LevelChapter<T extends LevelChapterItem> = LevelChapterMeta & {
  items: T[];
};

function kindOf(actKey: string): LevelChapterKind {
  return KIND_OF[splitActKey(actKey).act] ?? "practice";
}

/**
 * @param rows 玩法关（不含宝箱）
 * @param maxPer 单站最多几关（默认 3）；超出再横向切成多屏同名站
 */
export function levelChapters<T extends LevelChapterItem>(
  rows: readonly T[],
  maxPer = 3
): LevelChapter<T>[] {
  if (!rows.length) return [];

  const buckets = new Map<LevelChapterKind, T[]>();
  for (const r of rows) {
    const k = kindOf(r.actKey);
    const list = buckets.get(k) ?? [];
    list.push(r);
    buckets.set(k, list);
  }

  const out: LevelChapter<T>[] = [];
  for (const kind of ORDER) {
    const list = buckets.get(kind);
    if (!list?.length) continue;
    const meta = META[kind];
    const chunks = splitStation(list, maxPer);
    chunks.forEach((items, i) => {
      const multi = chunks.length > 1;
      out.push({
        kind,
        title: multi ? `${meta.title} ${i + 1}` : meta.title,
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
