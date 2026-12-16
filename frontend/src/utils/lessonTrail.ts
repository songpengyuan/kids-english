/**
 * 本课闯关小径（动线 2026-12-16）：把「本课全部关卡」从一次摊开改成**逐个铺开**。
 *
 * 前置：旧版关卡世界把 11–15 关全部列在一页（玩法全开放），五岁孩子一眼看到
 * 一堆卡片不知道点哪个、也没有"往前推进"的故事线（家长反馈"动线有点问题"）。
 * 现在只露三类节点：
 *   - done     走过的关（可回放）；
 *   - current  当前这一关（唯一可点的"下一站"）；
 *   - next     只露一格的下一关剪影（锁着，不给点、不露玩法名）；
 * 其余关藏在雾里（hidden），只告诉孩子还有几关，不把名字/图标/入口先给出来。
 *
 * 口径：
 *   - 关卡顺序 = `lessonLevels`（activityKeys + 末尾宝箱）→ 与「下一关」推进完全同源；
 *   - 完成判定 = 该玩法 key 出现在 completed（任意星即算走过）；宝箱 = completed 含 chest；
 *   - 推进规则 = 关卡序列线性推进：第一个未完成的节点就是 current；
 *   - 宝箱门槛不变：核心玩法（不含加餐）全部完成才可开；
 *   - 历史进度里若有"跳着玩"留下的远处完成节点，仍照常显示为 done（可回放），
 *     但不会因为它们在后面就提前露出中间的关卡。
 */
import { isBonusActivity } from "../data/lessons";
import type { Lesson } from "../data/lessons";
import { lessonLevels, type PathLevel } from "../data/pathLevels";

export type TrailNodeState = "done" | "current" | "next" | "hidden";

export interface TrailNode {
  lv: PathLevel;
  /** 已走过（可回放） */
  done: boolean;
  /** 获得的星数（宝箱/童谣可能为 0） */
  stars: number;
  /** 加餐关：可以玩，但不进通关与宝箱门槛 */
  bonus: boolean;
  isChest: boolean;
  state: TrailNodeState;
}

export interface LessonTrail {
  /** 全部节点（玩法关 + 末尾宝箱），按闯关顺序 */
  nodes: TrailNode[];
  /** 已走过的节点，按顺序 */
  done: TrailNode[];
  /** 当前这一关；全部完成后为 null */
  current: TrailNode | null;
  /** 只露一格的下一关剪影；没有则为 null */
  next: TrailNode | null;
  /** 实际渲染的节点（done / current / next），其余隐藏在雾里 */
  visible: TrailNode[];
  /** 还没露面、藏在雾里的关数（不含宝箱） */
  hiddenCount: number;
  /** 核心玩法进度（不含加餐，口径与宝箱/通关一致） */
  coreDone: number;
  coreTotal: number;
  pct: number;
  chestDone: boolean;
  chestOpenable: boolean;
  chestRemain: number;
}

export function buildLessonTrail(
  lesson: Lesson,
  rec: Record<string, unknown> | undefined
): LessonTrail {
  const completed = new Set<string>((rec?.completed as string[] | undefined) ?? []);
  const levels = lessonLevels(lesson);

  const nodes: TrailNode[] = levels.map((lv) => {
    const isChest = lv.actKey === "chest";
    const raw = rec?.[lv.actKey];
    return {
      lv,
      done: completed.has(lv.actKey),
      stars: typeof raw === "number" ? raw : 0,
      bonus: !isChest && isBonusActivity(lv.actKey),
      isChest,
      state: "hidden",
    };
  });

  let current: TrailNode | null = null;
  let next: TrailNode | null = null;
  const firstOpen = nodes.findIndex((n) => !n.done);
  if (firstOpen >= 0) {
    current = nodes[firstOpen];
    current.state = "current";
    // 下一格剪影：current 之后第一个还没完成的节点（历史进度里远处已完成的跳过）
    const nextNode = nodes.slice(firstOpen + 1).find((n) => !n.done) ?? null;
    if (nextNode) {
      nextNode.state = "next";
      next = nextNode;
    }
  }
  // 已完成的节点永远可见（含历史进度里跳着玩留下的）；其余未露面的保持 hidden
  const done = nodes.filter((n) => n.done);
  for (const n of done) n.state = "done";

  const core = nodes.filter((n) => !n.isChest && !n.bonus);
  const coreDone = core.filter((n) => n.done).length;
  const coreTotal = core.length;
  const chestNode = nodes.find((n) => n.isChest);
  const chestDone = !!chestNode?.done;
  const chestOpenable = !chestDone && coreTotal > 0 && coreDone === coreTotal;

  const visible = nodes.filter((n) => n.state !== "hidden");
  const hiddenCount = nodes.filter((n) => n.state === "hidden" && !n.isChest).length;

  return {
    nodes,
    done,
    current,
    next,
    visible,
    hiddenCount,
    coreDone,
    coreTotal,
    pct: coreTotal ? Math.round((coreDone / coreTotal) * 100) : 0,
    chestDone,
    chestOpenable,
    chestRemain: Math.max(0, coreTotal - coreDone),
  };
}
