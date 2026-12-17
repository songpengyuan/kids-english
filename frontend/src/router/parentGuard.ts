/**
 * 家长区守卫判定（纯函数，真实路由与单测共用单一来源）。
 *
 * 双模式壳层的门禁部分：
 *  - 亲子模式（默认）：孩子直接进学习 / 宝箱，零文字依赖、所见皆可点读；
 *  - 家长模式：/me/parent（家庭账号/报告/设置）等 meta.requiresParent 路由
 *    需要家长门禁。未解锁时重定向回首页 `/course?parentGate=1`，
 *    PracticeView 检测该 query 弹出算术题门禁（ParentGate），答对解锁后放行。
 *
 * 2026-12-17 Kid-First P1：底部「我的」tab 取消、/me 重定向到宝箱后，
 * 门禁落点从 /me（MyView 已收编进宝箱）改到首页 /course —— 与首页右上角「家长」小门同一套门禁。
 */
import type { RouteLocationNormalizedLoadedGeneric } from "vue-router";

export interface ParentGateRedirect {
  path: string;
  query: Record<string, string>;
  replace: boolean;
}

export function parentGateDecision(
  to: RouteLocationNormalizedLoadedGeneric,
  parentUnlocked: boolean,
): true | ParentGateRedirect {
  if (to.meta.requiresParent && !parentUnlocked) {
    return { path: "/course", query: { parentGate: "1" }, replace: true };
  }
  return true;
}
