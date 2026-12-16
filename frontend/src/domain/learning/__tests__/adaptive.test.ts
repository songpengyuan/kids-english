/**
 * 自适应选练（next-item）：优先级、稳定排序、队列截断、下一技能点。
 */
import { describe, expect, it } from "vitest";
import { DAY_MS } from "../../../utils/reviewSchedule";
import { NEW_SKILL_PRIORITY, pickNextItem, pickNextSkill, planAdaptiveQueue, rankAdaptive, skillPriority, wordPriority } from "../adaptive";
import { createMemoryState, reviewMemory, type MemoryState } from "../fsrs";
import type { SkillDimension } from "../skills";

const T0 = new Date("2026-12-01T09:00:00").getTime();

interface W {
  lessonId: string;
  id: string;
}

const stateOfMap =
  (states: Record<string, Partial<Record<SkillDimension, MemoryState>>>) =>
  (w: W, dim: SkillDimension): MemoryState | undefined =>
    states[`${w.lessonId}:${w.id}`]?.[dim];

/** 错一次（明天到期） */
function wrongAt(t: number): MemoryState {
  return reviewMemory(createMemoryState(t), 1, t);
}

describe("优先级", () => {
  it("未学过 = NEW_SKILL_PRIORITY；已掌握 = 0.05", () => {
    expect(skillPriority(undefined, T0)).toBe(NEW_SKILL_PRIORITY);
    expect(skillPriority(createMemoryState(T0), T0)).toBe(NEW_SKILL_PRIORITY);
    const mastered: MemoryState = {
      stability: 20,
      difficulty: 4,
      dueAt: T0 + 20 * DAY_MS,
      reps: 4,
      lapses: 0,
      lastAt: T0,
    };
    expect(skillPriority(mastered, T0 + 10 * DAY_MS)).toBe(0.05);
  });

  it("到期弱词 > 未学新词 > 刚复习过的牢固词；拖得越久越紧迫", () => {
    const wrong = wrongAt(T0); // stability 1，明天到期，lapses 1
    const good = reviewMemory(createMemoryState(T0), 3, T0); // stability 2.5，3 天后到期
    const atDue = skillPriority(wrong, T0 + DAY_MS);
    expect(atDue).toBeCloseTo(0.1 + 0.25 + 0.04, 5); // R=0.9 + 到期 + 1 次遗忘
    const strongNow = skillPriority(good, T0 + DAY_MS);
    expect(atDue).toBeGreaterThan(NEW_SKILL_PRIORITY);
    expect(strongNow).toBeLessThan(NEW_SKILL_PRIORITY);
    // 拖到 4 天后：R 更低，优先级更高
    expect(skillPriority(wrong, T0 + 4 * DAY_MS)).toBeGreaterThan(atDue);
  });
});

describe("排序与队列", () => {
  const cand: W[] = [
    { lessonId: "l4", id: "strong" },
    { lessonId: "l4", id: "weak" },
    { lessonId: "l4", id: "overdue" },
    { lessonId: "l4", id: "new" },
  ];
  const now = T0 + 4 * DAY_MS;
  const states = {
    "l4:strong": { listen: reviewMemory(createMemoryState(now - DAY_MS), 3, now - DAY_MS) },
    "l4:weak": { listen: wrongAt(T0) },
    "l4:overdue": { listen: wrongAt(T0) },
  };
  // overdue 更早到期（T0 之前）才有区分：给它更小的 lastAt
  states["l4:overdue"] = { listen: wrongAt(T0 - 2 * DAY_MS) };

  it("weak > new > strong，拖最久的排第一（稳定排序）", () => {
    const ranked = rankAdaptive(cand, { dimensions: ["listen"], stateOf: stateOfMap(states), now });
    expect(ranked.map((w) => w.id)).toEqual(["overdue", "weak", "new", "strong"]);
  });

  it("planAdaptiveQueue 支持 limit；同优先级保持传入顺序", () => {
    const list = cand.slice(0, 3);
    const q = planAdaptiveQueue(list, { dimensions: ["listen"], stateOf: stateOfMap({}), now });
    expect(q.map((w) => w.id)).toEqual(["strong", "weak", "overdue"]);
    const limited = planAdaptiveQueue(cand, {
      dimensions: ["listen"],
      stateOf: stateOfMap(states),
      now,
      limit: 2,
    });
    expect(limited.map((w) => w.id)).toEqual(["overdue", "weak"]);
    expect(planAdaptiveQueue(cand, { dimensions: [], stateOf: stateOfMap({}), now })).toHaveLength(4);
  });

  it("wordPriority 取目标维度中的最高优先级", () => {
    const w: W = { lessonId: "l4", id: "weak" };
    const s = {
      "l4:weak": {
        listen: reviewMemory(createMemoryState(T0), 3, T0),
        speak: wrongAt(T0),
      },
    };
    const p = wordPriority(w, { dimensions: ["listen", "speak"], stateOf: stateOfMap(s), now: T0 + DAY_MS });
    expect(p).toBeCloseTo(skillPriority(s["l4:weak"].speak, T0 + DAY_MS), 6);
  });

  it("pickNextItem 取队首，可排除刚练过的词", () => {
    const opts = { dimensions: ["listen"] as SkillDimension[], stateOf: stateOfMap(states), now };
    expect(pickNextItem(cand, opts)?.id).toBe("overdue");
    expect(pickNextItem(cand, { ...opts, exclude: (w: W) => w.id === "overdue" })?.id).toBe("weak");
    expect(pickNextItem([], opts)).toBeNull();
  });
});

describe("下一个技能点（词 × 维度）", () => {
  it("在全部候选词 × 目标维度里取最紧迫的一条", () => {
    const words: W[] = [
      { lessonId: "l4", id: "x" },
      { lessonId: "l4", id: "y" },
    ];
    const states = {
      "l4:x": {
        listen: reviewMemory(createMemoryState(T0), 3, T0),
        speak: wrongAt(T0),
      },
      "l4:y": {},
    };
    const pick = pickNextSkill(words, {
      dimensions: ["listen", "read", "speak"],
      stateOf: stateOfMap(states),
      now: T0 + DAY_MS,
    });
    expect(pick?.word.id).toBe("x");
    expect(pick?.dimension).toBe("speak");
  });

  it("全从未学过时取第一个词的第一个目标维度", () => {
    const words: W[] = [
      { lessonId: "l4", id: "x" },
      { lessonId: "l4", id: "y" },
    ];
    const pick = pickNextSkill(words, {
      dimensions: ["listen", "read"],
      stateOf: stateOfMap({}),
      now: T0,
    });
    expect(pick?.word.id).toBe("x");
    expect(pick?.dimension).toBe("listen");
    expect(pick?.priority).toBe(NEW_SKILL_PRIORITY);
    expect(pickNextSkill([], { dimensions: ["listen"], stateOf: stateOfMap({}) })).toBeNull();
  });
});
