/**
 * 领域事件总线（纯模块，无 Vue / Pinia 依赖）：
 * 订阅/退订、事件信封时间戳、嵌套派发、错误隔离、清空。
 */
import { describe, expect, it, vi } from "vitest";
import { createDomainEventBus } from "../bus";

describe("domain event bus", () => {
  it("同步派发事件信封：type / payload / at（可注入时间）", () => {
    const bus = createDomainEventBus();
    const handler = vi.fn();
    bus.on("word_seen", handler);
    bus.emit("word_seen", { lessonId: "l4", wordId: "boat", activity: "learn" }, 123456);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({
      type: "word_seen",
      payload: { lessonId: "l4", wordId: "boat", activity: "learn" },
      at: 123456,
    });
  });

  it("退订后不再收到事件；只收自己订阅的类型", () => {
    const bus = createDomainEventBus();
    const seen = vi.fn();
    const answered = vi.fn();
    const off = bus.on("word_seen", seen);
    bus.on("item_answered", answered);

    bus.emit("word_seen", { lessonId: "l4", wordId: "a", activity: "learn" });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(answered).not.toHaveBeenCalled();
    expect(bus.listenerCount("item_answered")).toBe(1);

    off();
    expect(bus.listenerCount("word_seen")).toBe(0);
    bus.emit("word_seen", { lessonId: "l4", wordId: "a", activity: "learn" });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("投影器内部再派发派生事件（如 daily_goal_reached）不会漏发或重入", () => {
    const bus = createDomainEventBus();
    const order: string[] = [];
    bus.on("session_completed", () => {
      order.push("completed");
      bus.emit("daily_goal_reached", { date: "2026-12-16", streak: 3 });
    });
    bus.on("daily_goal_reached", ({ payload }) => {
      order.push(`reached:${payload.streak}`);
    });
    bus.emit("session_completed", {
      lessonId: "l4",
      activity: "quiz",
      stars: 3,
      durationSec: 10,
      firstTime: true,
    });
    expect(order).toEqual(["completed", "reached:3"]);
  });

  it("单个处理器抛错不影响其余订阅方，错误交给 onError", () => {
    const onError = vi.fn();
    const bus = createDomainEventBus(onError);
    const after = vi.fn();
    bus.on("word_seen", () => {
      throw new Error("boom");
    });
    bus.on("word_seen", after);

    bus.emit("word_seen", { lessonId: "l4", wordId: "a", activity: "learn" }, 99);
    expect(after).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    const [error, event] = onError.mock.calls[0];
    expect((error as Error).message).toBe("boom");
    expect((event as { type: string }).type).toBe("word_seen");
  });

  it("clear 清空全部订阅", () => {
    const bus = createDomainEventBus();
    bus.on("speak_attempted", vi.fn());
    bus.on("item_answered", vi.fn());
    bus.clear();
    expect(bus.listenerCount("speak_attempted")).toBe(0);
    expect(bus.listenerCount("item_answered")).toBe(0);
  });
});
