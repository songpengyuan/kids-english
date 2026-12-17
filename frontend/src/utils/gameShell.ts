/**
 * 沉浸式游戏壳登记（Kid-First P2 起：13 个玩法统一用 components/activities/ActivityFrame.vue）。
 *
 * 沉浸关：整屏世界 + ActivityFrame 的统一「头」（✕ 回家 + 星星路 + 乐乐鸟题干气泡），
 * 不挂全局 HeaderBar（LessonView 只在 menu/result 渲染顶栏）。
 * 页面型玩法（menu 卡片、长文案）不要塞进来。
 *
 * 新关一律包 ActivityFrame（label / done / total / hint / scene|tone / #hint / #right）；
 * 场景可以完全自定义（单词炮扇形天空、打地鼠洞位），但壳还是同一副。
 */
export const IMMERSIVE_STAGES: ReadonlySet<string> = new Set([
  // L16 样板四核 + 试点动作关
  "cannon",
  "whack",
  "spot",
  "catch",
  "puzzle",
  "pop",
  "spinner",
  // 听音选图 / 翻牌 / 拼句子
  "quiz",
  "memory",
  "order",
  // 连一连 / 跟我读 / 点读卡
  "match",
  "speak",
  "learn",
  // 收口：唱童谣 / 亲子对话也进整屏世界（L16 全关同一套回家手感）
  "song",
  "talk",
]);

export function isImmersiveStage(stage: string): boolean {
  return IMMERSIVE_STAGES.has(stage);
}
