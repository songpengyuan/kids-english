/**
 * 学习引擎（阶段 2 · 2026-12-16，见 ADR-009）
 *
 *   skills.ts   技能图：词 × 维度（listen / read / speak）+ 玩法 → 维度映射
 *   fsrs.ts     FSRS-lite 记忆排期（稳定性 / 难度 / 可提取度）
 *   adaptive.ts 自适应选练：next-item / next-skill / 队列排序
 *
 * 本目录是纯函数域：不依赖 Vue / Pinia / 数据层，单测直接调用。
 */
export * from "./skills";
export * from "./fsrs";
export * from "./adaptive";
