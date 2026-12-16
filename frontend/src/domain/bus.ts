/**
 * 领域事件总线（进程内同步发布订阅）。
 *
 * 为什么不用 Pinia / 全局 watch：
 * - 事件是**一次性事实**，不是状态。投影器消费事件更新状态（progress/streak/...），
 *   订阅方不需要对"事件队列"做响应式追踪；
 * - 同步派发保证学习行为与落库/连击/埋点在同一调用栈内完成 —— 既有测试与
 *   既有交互（点一下立刻看到星数变化）语义不变；
 * - 独立小模块，不依赖 Vue / Pinia，单测可用 `createDomainEventBus()` 造隔离实例。
 */
import type { DomainEvent, DomainEventPayloads, DomainEventType } from "./events";

export type DomainEventHandler<K extends DomainEventType> = (event: DomainEvent<K>) => void;
export type DomainEventErrorHandler = (error: unknown, event: DomainEvent) => void;

export interface DomainEventBus {
  /** 订阅事件；返回退订函数 */
  on<K extends DomainEventType>(type: K, handler: DomainEventHandler<K>): () => void;
  /** 同步派发事件；单个投影器抛错不影响其余订阅方（错误交给 onError） */
  emit<K extends DomainEventType>(type: K, payload: DomainEventPayloads[K], at?: number): void;
  /** 某事件的订阅者数量（调试/测试用） */
  listenerCount(type: DomainEventType): number;
  /** 清空全部订阅（测试用） */
  clear(): void;
}

const ALL_TYPES: readonly DomainEventType[] = [
  "item_answered",
  "word_seen",
  "speak_attempted",
  "session_completed",
  "daily_goal_reached",
];

export function createDomainEventBus(onError?: DomainEventErrorHandler): DomainEventBus {
  const handlers = new Map<DomainEventType, Set<(event: DomainEvent) => void>>();
  for (const type of ALL_TYPES) handlers.set(type, new Set());

  const report: DomainEventErrorHandler =
    onError ??
    ((error, event) => {
      console.error(`[domain] 投影器处理 ${event.type} 失败`, error);
    });

  return {
    on(type, handler) {
      const set = handlers.get(type)!;
      const wrapped = handler as (event: DomainEvent) => void;
      set.add(wrapped);
      return () => {
        set.delete(wrapped);
      };
    },

    emit(type, payload, at) {
      const set = handlers.get(type);
      if (!set || set.size === 0) return;
      const event = { type, payload, at: at ?? Date.now() } as DomainEvent;
      // 快照遍历：投影器内部可能再 emit（如 daily_goal_reached）或退订，
      // 直接遍历原 Set 会漏掉/多执行本次派发的订阅方。
      for (const handler of [...set]) {
        try {
          handler(event);
        } catch (error) {
          report(error, event);
        }
      }
    },

    listenerCount(type) {
      return handlers.get(type)?.size ?? 0;
    },

    clear() {
      for (const set of handlers.values()) set.clear();
    },
  };
}

/** 应用级单例（由 domain/index.ts 装配投影器；单测可另造隔离实例） */
export const domainBus = createDomainEventBus();
