/**
 * 每步退出率（step trace）—— 只回答一个问题：**孩子点进一个玩法后，有多少次没玩完就走了。**
 *
 * 为什么单独一个模块，而不是塞进进度 store：
 * - 这是"诊断数据"，不是孩子攒的东西。它不进 `kids-english-progress-v1`，
 *   因此不参与星级/通关判定、不参与云同步合并、后端不需要迁移
 *   （`_merge_meta` 只认 _daily / _last / _dailyLog，新字段会被静默丢掉）。
 * - 代价是**只统计本设备**：iPad 上玩的和手机上的不汇总。家长报告本来就主要在这台 iPad 上看，
 *   先看这个指标值不值得看，再决定要不要往云端走（那需要动进度文档 + 后端合并 + 迁移）。
 *
 * 口径（和流程层一一对应）：
 * - **进入**：`useLessonFlow` 的 open() / boot() 真正把 stage 切到某个玩法时记一次；
 * - **完成**：该玩法走到结算（afterGame / afterSong）时记一次；
 * - **退出**：进入后没有完成就离开（回菜单 / 返回 / 换玩法 / 关页面）。
 *   注意"退出"不等于"不会"—— 5 岁孩子换玩法是常态，所以要的是**相对值**：
 *   同一个玩法这周 10 次里 6 次没玩完，和别的玩法 10 次里 1 次，差的是设计不是孩子。
 *
 * 存储：`kids-english-steps-v1` = { v: 1, days: { "YYYY-MM-DD": { "l16:whack": {...} } } }，
 * 只保留最近 KEEP_DAYS 天（每次写入顺手裁剪），避免无限长大。
 */

const KEY = "kids-english-steps-v1";
/** 保留天数：报告看"近 7 天"，多留一周余量方便跨周对比 */
const KEEP_DAYS = 14;

/** 单个「课 × 玩法」的累计 */
export interface StepStat {
  /** 进入次数 */
  started: number;
  /** 玩到结算的次数 */
  done: number;
  /** 没玩完就离开的次数 */
  abandoned: number;
  /** 最近一次进入的毫秒时间戳（排序用） */
  lastAt: number;
}

interface StepDoc {
  v: 1;
  days: Record<string, Record<string, StepStat>>;
}

/** 报告行：展平后的「课 + 玩法 + 统计」 */
export interface StepRow extends StepStat {
  lessonId: string;
  activity: string;
}

function todayKey(now = Date.now()): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function emptyDoc(): StepDoc {
  return { v: 1, days: {} };
}

function readDoc(): StepDoc {
  try {
    if (typeof localStorage === "undefined") return emptyDoc();
    const raw = JSON.parse(localStorage.getItem(KEY) || "null") as StepDoc | null;
    if (!raw || typeof raw !== "object" || !raw.days || typeof raw.days !== "object") return emptyDoc();
    return { v: 1, days: raw.days };
  } catch {
    return emptyDoc();
  }
}

function writeDoc(doc: StepDoc): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(KEY, JSON.stringify(doc));
  } catch {
    /* 存储满了/隐私模式：诊断数据丢了就丢了，绝不能影响玩法本身 */
  }
}

/** 裁掉过老的日期（按字符串比较即可，YYYY-MM-DD 是字典序即日期序） */
function prune(doc: StepDoc, now = Date.now()): void {
  const cutoff = todayKey(now - (KEEP_DAYS - 1) * 86400000);
  for (const day of Object.keys(doc.days)) {
    if (day < cutoff) delete doc.days[day];
  }
}

function bump(lessonId: string, activity: string, field: keyof Omit<StepStat, "lastAt">, now = Date.now()): void {
  if (!lessonId || !activity) return;
  const doc = readDoc();
  const day = todayKey(now);
  const bucket = (doc.days[day] ||= {});
  const key = `${lessonId}:${activity}`;
  const row = (bucket[key] ||= { started: 0, done: 0, abandoned: 0, lastAt: now });
  row[field] += 1;
  if (field === "started") row.lastAt = now;
  prune(doc, now);
  writeDoc(doc);
}

/** 进入一个玩法（一次会话只记一次，由流程层保证不重复调用） */
export function traceStepStart(lessonId: string, activity: string): void {
  bump(lessonId, activity, "started");
}

/** 这个玩法玩到了结算 */
export function traceStepDone(lessonId: string, activity: string): void {
  bump(lessonId, activity, "done");
}

/** 进入了但没玩完就离开 */
export function traceStepAbandon(lessonId: string, activity: string): void {
  bump(lessonId, activity, "abandoned");
}

/**
 * 汇总最近 `days` 天：
 * - `rows` 按进入次数倒序（家长最想先看"孩子最常去的那几个玩法"）；
 * - `totals` 给卡片顶端一行总结。
 */
export function stepSummary(days = 7, now = Date.now()): {
  rows: StepRow[];
  totals: { started: number; done: number; abandoned: number };
} {
  const doc = readDoc();
  const cutoff = todayKey(now - (days - 1) * 86400000);
  const today = todayKey(now);
  const merged = new Map<string, StepRow>();
  for (const [day, bucket] of Object.entries(doc.days)) {
    // 上界也要卡：设备时钟被调快过一天，未来的桶不该混进"近 7 天"
    if (day < cutoff || day > today) continue;
    for (const [key, stat] of Object.entries(bucket)) {
      const i = key.indexOf(":");
      if (i <= 0) continue;
      const lessonId = key.slice(0, i);
      const activity = key.slice(i + 1);
      const row = merged.get(key) || { lessonId, activity, started: 0, done: 0, abandoned: 0, lastAt: 0 };
      row.started += stat.started || 0;
      row.done += stat.done || 0;
      row.abandoned += stat.abandoned || 0;
      row.lastAt = Math.max(row.lastAt, stat.lastAt || 0);
      merged.set(key, row);
    }
  }
  const rows = [...merged.values()].sort((a, b) => b.started - a.started || b.lastAt - a.lastAt);
  const totals = rows.reduce(
    (acc, r) => {
      acc.started += r.started;
      acc.done += r.done;
      acc.abandoned += r.abandoned;
      return acc;
    },
    { started: 0, done: 0, abandoned: 0 }
  );
  return { rows, totals };
}

/** 清空（家长/测试用；不进 UI，主要给单测和排障脚本） */
export function resetStepTrace(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
}
