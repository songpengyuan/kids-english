/**
 * 首页「学习旅程」（动线 2026-12-16）：课时也不再一次全摊给孩子。
 *
 * 旧版首页把 10 门课的小岛全部铺成一屏（5×2），五岁孩子不识字、看不完也选不动；
 * 参考叽里呱啦 / 学而思的「今天学什么 + 学习路径」：
 *   - current：今天要学的那一课（大主门直达）；
 *   - walked ：已经走过的课（学完 = done，学过一半 = walked，可点回去接着玩）；
 *   - next   ：只露一格的下一课剪影（未解锁，不给点）；
 *   - 其余课时藏在后面（hiddenCount），不把封面/标题/入口先给出来。
 *
 * 完成口径：这一课所有玩法（activityKeys）都至少完成过一次即算「学完」。
 * 刻意不用 `isCompleted`（要求满星阈值）——那会让孩子一次小失误就永远卡在当前课、
 * 下一课永远不露头；星级阈值仍归通关判定/家长报告，不动它。
 */
import { activityKeys, type Lesson } from "../data/lessons";

export type JourneyStepStatus = "done" | "walked";

export interface JourneyStep {
  lesson: Lesson;
  status: JourneyStepStatus;
}

export interface HomeJourney {
  /** 今天要学的那一课（大主门指向它）；空课表为 null */
  current: Lesson | null;
  /** 当前课是否已玩过（有任一完成记录） */
  currentPlayed: boolean;
  /** 已走过的课（不含当前），按上课顺序 */
  walked: JourneyStep[];
  /** 只露一格的下一课剪影（未解锁） */
  next: Lesson | null;
  /** 还藏在后面的课数 */
  hiddenCount: number;
  total: number;
  /** 全部课时都学完了 */
  allDone: boolean;
}

/** 这一课是否已「学完」：所有玩法 key 都出现在 completed 里（不看星级） */
export function lessonFinished(
  lesson: Lesson,
  rec: Record<string, unknown> | undefined
): boolean {
  const completed = (rec?.completed as string[] | undefined) ?? [];
  const keys = activityKeys(lesson);
  return keys.length > 0 && keys.every((k) => completed.includes(k));
}

export function buildHomeJourney(
  ordered: readonly Lesson[],
  opts: {
    /** 每课进度记录（completed 数组口径） */
    record: (id: string) => Record<string, unknown> | undefined;
    /** 是否玩过（任一玩法完成记录） */
    played: (id: string) => boolean;
    /** 最近进入的课时 id（_last） */
    lastLessonId: string | null;
  }
): HomeJourney {
  const total = ordered.length;
  if (!total) {
    return {
      current: null,
      currentPlayed: false,
      walked: [],
      next: null,
      hiddenCount: 0,
      total: 0,
      allDone: false,
    };
  }

  const played = ordered.map((l) => opts.played(l.id));
  const finished = ordered.map((l) => lessonFinished(l, opts.record(l.id)));
  const lastIdx = opts.lastLessonId
    ? ordered.findIndex((l) => l.id === opts.lastLessonId)
    : -1;
  const allDone = finished.every(Boolean);

  let currentIdx: number;
  if (allDone) {
    // 全部学完：停在最近那一课（主门变「再玩一次」）
    currentIdx = lastIdx >= 0 ? lastIdx : total - 1;
  } else if (lastIdx >= 0 && !finished[lastIdx]) {
    // 上次那课还没学完 → 继续它
    currentIdx = lastIdx;
  } else if (lastIdx >= 0) {
    // 上次那课学完了 → 顺着上课顺序找下一门没学完的
    const after = ordered.findIndex((_, i) => i > lastIdx && !finished[i]);
    currentIdx = after >= 0 ? after : ordered.findIndex((_, i) => !finished[i]);
  } else {
    const firstOpen = ordered.findIndex((_, i) => !finished[i]);
    currentIdx = firstOpen >= 0 ? firstOpen : 0;
  }

  const walked: JourneyStep[] = [];
  for (let i = 0; i < total; i++) {
    if (i === currentIdx) continue;
    if (finished[i]) walked.push({ lesson: ordered[i], status: "done" });
    else if (played[i]) walked.push({ lesson: ordered[i], status: "walked" });
  }

  const next = allDone
    ? null
    : ordered.find((_, i) => i > currentIdx && !finished[i] && !played[i]) ?? null;

  const visible = walked.length + 1 + (next ? 1 : 0);

  return {
    current: ordered[currentIdx],
    currentPlayed: played[currentIdx],
    walked,
    next,
    hiddenCount: Math.max(0, total - visible),
    total,
    allDone,
  };
}
