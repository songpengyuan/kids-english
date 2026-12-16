/**
 * 技能图（Skill Graph · 阶段 2，见 ADR-009）
 *
 * 把"一个词"拆成三个可独立度量的技能维度，并把玩法映射到它实际训练的维度：
 *
 *   听一听 listen —— 听音辨义（听音选图 / 听音找词 / 复习页）
 *   认一认 read   —— 图文认读（看图学词 / 翻牌 / 连线-图文模式）
 *   说一说 speak  —— 开口跟读（跟我读 / 转盘 / 亲子对话）
 *
 * 图结构：
 * - 技能节点 = 词 × 维度（id: `lessonId:wordId:dimension`），跨课同名词不串；
 * - 前提边：listen → read、listen → speak（先听懂，再认读/开口；只表达学习顺序与
 *   选练优先级，不硬性锁关——孩子想先说也能说）；
 * - 活动 → 维度映射表是本文件的唯一"玩法口径"：新增玩法只要在这里登记维度，
 *   掌握度投影器 / 自适应出题就自动认识它。
 *
 * 本文件无 Vue / Pinia / 数据层依赖，输入只要求 `{ lessonId, id }` 形状，可单测。
 */

/** 技能维度（顺序即展示/选练优先级：听 → 认 → 说） */
export type SkillDimension = "listen" | "read" | "speak";

export const SKILL_DIMENSIONS: readonly SkillDimension[] = ["listen", "read", "speak"];

/** 家长报告/界面用中文名 */
export const DIMENSION_LABELS: Record<SkillDimension, string> = {
  listen: "听一听",
  read: "认一认",
  speak: "说一说",
};

/** 维度的一句话说明（报告/图例用） */
export const DIMENSION_HINTS: Record<SkillDimension, string> = {
  listen: "听音辨义",
  read: "图文认读",
  speak: "开口跟读",
};

/** 每个维度的前提维度（listen 无前提） */
export const DIMENSION_PREREQUISITES: Record<SkillDimension, readonly SkillDimension[]> = {
  listen: [],
  read: ["listen"],
  speak: ["listen"],
};

/**
 * 活动 → 训练的 skill 维度。
 *
 * key 为玩法 key（`item_answered.payload.activity` / `word_seen.payload.activity`）：
 * - 普通玩法直接用基础 key；
 * - 带变体的玩法用 `基础key:变体`（如 `match:sound` 听音配对 = listen）；
 * - 词群复合键（`learn:colors`）没有精确条目时回退到基础 key（`learn`）。
 */
export const ACTIVITY_DIMENSIONS: Readonly<Record<string, readonly SkillDimension[]>> = {
  // 听音辨义
  quiz: ["listen"],
  review: ["listen"],
  pop: ["listen"],
  cannon: ["listen"],
  whack: ["listen"],
  catch: ["listen"],
  spot: ["listen"],
  puzzle: ["listen"],
  // 图文认读
  learn: ["read"],
  memory: ["read"],
  match: ["read"],
  "match:sound": ["listen"],
  order: ["read"],
  // 开口
  "learn:dialog": ["speak"],
  speak: ["speak"],
  spinner: ["speak"],
  // 非词级测评（只做磨耳朵 / 整句对话，不进入单词维度掌握度）
  song: [],
  talk: [],
  listen: [],
};

/** 某个活动训练的维度（未登记的玩法返回空数组，不报错） */
export function dimensionsForActivity(activity: string): readonly SkillDimension[] {
  const exact = ACTIVITY_DIMENSIONS[activity];
  if (exact) return exact;
  const base = activity.split(":")[0];
  return ACTIVITY_DIMENSIONS[base] ?? [];
}

/** 词的最小输入形状（与 data/lessons 的 Word 结构兼容） */
export interface SkillWordRef {
  lessonId: string;
  id: string;
}

/** 技能节点 id：`lessonId:wordId:dimension`（与 localStorage 的复合键风格一致） */
export function skillIdOf(lessonId: string, wordId: string, dimension: SkillDimension): string {
  return `${lessonId}:${wordId}:${dimension}`;
}

/** 解析技能 id；格式不合法返回 null（脏数据不抛错） */
export function parseSkillId(
  id: string
): { lessonId: string; wordId: string; dimension: SkillDimension } | null {
  const last = id.lastIndexOf(":");
  if (last <= 0) return null;
  const dim = id.slice(last + 1);
  if (!(SKILL_DIMENSIONS as readonly string[]).includes(dim)) return null;
  const rest = id.slice(0, last);
  const sep = rest.indexOf(":");
  if (sep <= 0) return null;
  return {
    lessonId: rest.slice(0, sep),
    wordId: rest.slice(sep + 1),
    dimension: dim as SkillDimension,
  };
}

/** 技能节点：词 × 维度 + 前提技能 id 列表 */
export interface SkillNode {
  id: string;
  lessonId: string;
  wordId: string;
  dimension: SkillDimension;
  prerequisites: string[];
}

/** 前提边：from（先学）→ to（后学） */
export interface SkillEdge {
  from: string;
  to: string;
  kind: "prerequisite";
}

export interface SkillGraph {
  nodes: SkillNode[];
  edges: SkillEdge[];
  /** 按 id 查节点 */
  get: (id: string) => SkillNode | undefined;
  /** 某个词的全部技能节点（按听/认/说顺序） */
  forWord: (lessonId: string, wordId: string) => SkillNode[];
  /** 某个技能的下一层技能（被它作为前提的节点） */
  dependents: (id: string) => SkillNode[];
}

/**
 * 由词表构建技能图（纯函数）。
 * 同一 (lessonId, wordId) 重复只保留一次；输入顺序即节点/节点列表的稳定顺序。
 */
export function buildSkillGraph(words: readonly SkillWordRef[]): SkillGraph {
  const nodes: SkillNode[] = [];
  const edges: SkillEdge[] = [];
  const byId = new Map<string, SkillNode>();
  const byWord = new Map<string, SkillNode[]>();
  const dependents = new Map<string, SkillNode[]>();
  const seen = new Set<string>();

  for (const w of words) {
    const wordKey = `${w.lessonId}:${w.id}`;
    if (seen.has(wordKey)) continue;
    seen.add(wordKey);
    const list: SkillNode[] = [];
    for (const dim of SKILL_DIMENSIONS) {
      const id = skillIdOf(w.lessonId, w.id, dim);
      const prerequisites = DIMENSION_PREREQUISITES[dim].map((pre) =>
        skillIdOf(w.lessonId, w.id, pre)
      );
      const node: SkillNode = {
        id,
        lessonId: w.lessonId,
        wordId: w.id,
        dimension: dim,
        prerequisites,
      };
      nodes.push(node);
      byId.set(id, node);
      list.push(node);
      for (const from of prerequisites) {
        edges.push({ from, to: id, kind: "prerequisite" });
        const deps = dependents.get(from) ?? [];
        deps.push(node);
        dependents.set(from, deps);
      }
    }
    byWord.set(wordKey, list);
  }

  return {
    nodes,
    edges,
    get: (id) => byId.get(id),
    forWord: (lessonId, wordId) => byWord.get(`${lessonId}:${wordId}`) ?? [],
    dependents: (id) => dependents.get(id) ?? [],
  };
}
