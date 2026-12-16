/**
 * 领域投影器装配：一个事件会被多个互不依赖的投影器消费。
 * 每个投影器只管自己的域（掌握度 / 今日学情 / 连击 / 埋点），新增消费者
 * 只要在这里加一行订阅，不需要改玩法组件。
 */
import type { DomainEventBus } from "../bus";
import { registerCourseProjector } from "./course";
import { registerDailyProjector } from "./daily";
import { registerMasteryProjector } from "./mastery";
import { registerMemoryProjector } from "./memory";
import { registerStreakProjector } from "./streak";
import { registerTelemetryProjector } from "./telemetry";
import type { ProjectorDependencies, Unregister } from "./types";

export * from "./types";

export function registerDomainProjectors(
  bus: DomainEventBus,
  deps: ProjectorDependencies
): Unregister {
  const unregisters = [
    registerMasteryProjector(bus, deps),
    registerMemoryProjector(bus, deps),
    registerCourseProjector(bus, deps),
    registerDailyProjector(bus, deps),
    registerStreakProjector(bus, deps),
    registerTelemetryProjector(bus, deps),
  ];
  return () => {
    for (const off of unregisters) off();
  };
}
