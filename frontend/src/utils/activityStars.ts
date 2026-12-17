/**
 * 星星路（Kid-First P2 · `ActivityFrame` 顶栏唯一进度）的折算规则。
 *
 * 为什么是 4 颗而不是「步数颗」：
 *  - 老 HUD 按 total 画一排种子/圆点，词多的课 12～24 颗连成一串，5 岁孩子
 *    数不清"还剩几个"，也读不出"我快到了"；
 *  - 设计稿 S3 把顶栏收成固定 4 颗里程碑星（★★★☆）：孩子只要看"亮了几颗"，
 *    就能判断"做到第几段"；数字计数挪出玩法页（家长区/结算看）。
 *
 * 折算：`floor(done * 4 / total)`，封顶 4。
 *  - done=0 → 0 颗亮（第 1 颗是"进行中"）；
 *  - done=total → 4 颗全亮（没有"进行中"）；
 *  - total<=0（不计步的玩法）→ 0 颗亮，第 1 颗当"进行中"。
 * 纯函数、无 Vue 依赖：组件与单测共用同一口径。
 */
export const STAR_PATH_SLOTS = 4;

export type StarState = "on" | "now" | "off";

/** 已点亮的星数（0..4） */
export function starPathLit(done: number, total: number): number {
  if (!(total > 0) || !(done > 0)) return 0;
  return Math.min(STAR_PATH_SLOTS, Math.max(0, Math.floor((done * STAR_PATH_SLOTS) / total)));
}

/** 每颗星的状态：亮过 / 进行中（下一颗）/ 还没到 */
export function starPathStates(done: number, total: number): StarState[] {
  const lit = starPathLit(done, total);
  return Array.from({ length: STAR_PATH_SLOTS }, (_, i): StarState => {
    if (i < lit) return "on";
    return i === lit ? "now" : "off";
  });
}
