/**
 * 领域事件层入口（阶段 1 · 2026-12-16）
 *
 * 分层：
 *   domain/events.ts     事件词汇表（类型与载荷）
 *   domain/bus.ts        进程内同步事件总线（无框架依赖）
 *   domain/projectors/   投影器：掌握度 / 今日学情 / 连击 / 埋点
 *   domain/index.ts      装配（单例总线 + Pinia store 惰性解析）+ 发送辅助函数
 *
 * 用法（玩法组件）：
 *   import { emitItemAnswered } from "../domain";
 *   emitItemAnswered({ lessonId, wordId, correct: true, firstTry: true, activity: "quiz", source: "lesson" });
 *
 * 或者直接用 `useActivityRuntime`（组合了 useQuizSession + 事件上报 + 会话摘要）。
 */
import { domainBus } from "./bus";
import type { DomainEventPayloads, DomainEventType } from "./events";
import { registerDomainProjectors } from "./projectors";
import { track } from "../services/telemetry";
import { useProgressStore } from "../stores/progress";
import { useStreakStore } from "../stores/streak";

export * from "./events";
export * from "./bus";
export * from "./learning";
export type {
  ProgressProjection,
  ProjectorDependencies,
  StreakProjection,
  Unregister,
} from "./projectors";

let installed = false;

/**
 * 装配领域投影器（幂等）。应用入口 main.ts 显式调用；
 * 事件发送辅助函数也会兜底调用，保证独立挂载的组件 / 组件单测里事件
 * 不会因为"没人装配"静默丢失。
 */
export function ensureDomainProjectors(): void {
  if (installed) return;
  installed = true;
  registerDomainProjectors(domainBus, {
    // 惰性解析：事件发生时取当前激活 Pinia 的 store（多实例测试/换 pinia 都安全）
    progress: () => useProgressStore(),
    streak: () => useStreakStore(),
    track,
  });
}

function dispatch<K extends DomainEventType>(type: K, payload: DomainEventPayloads[K]): void {
  ensureDomainProjectors();
  domainBus.emit(type, payload);
}

export function emitItemAnswered(payload: DomainEventPayloads["item_answered"]): void {
  dispatch("item_answered", payload);
}

export function emitWordSeen(payload: DomainEventPayloads["word_seen"]): void {
  dispatch("word_seen", payload);
}

export function emitSpeakAttempted(payload: DomainEventPayloads["speak_attempted"]): void {
  dispatch("speak_attempted", payload);
}

export function emitSessionCompleted(payload: DomainEventPayloads["session_completed"]): void {
  dispatch("session_completed", payload);
}
