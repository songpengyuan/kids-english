/**
 * 投影器依赖契约：只声明投影器真正用到的能力（Pinia store 结构上满足），
 * 单测可注入假体，不需要拉起整套 store / Pinia。
 */
import type { DomainEventBus } from "../bus";
import type { Rating, SkillDimension } from "../learning";

/** 进度域投影接口（对应 useProgressStore 的对应 action） */
export interface ProgressProjection {
  recordWord(
    lessonId: string,
    wordId: string,
    delta: { seen?: number; correct?: number; wrong?: number }
  ): void;
  /** 阶段 2 学习引擎：按维度更新 FSRS-lite 记忆状态 */
  recordDimension(
    lessonId: string,
    wordId: string,
    dimension: SkillDimension,
    rating: Rating
  ): void;
  addDailyActivity(durationSec: number): void;
  addSpeakAttempt(): void;
  setGameStars(lessonId: string, game: string, stars: number): void;
}

/** 连击 / 每日目标域投影接口（对应 useStreakStore） */
export interface StreakProjection {
  markReview(n?: number): boolean;
  markNewLevel(firstTime?: boolean): boolean;
  readonly todayDone: boolean;
  readonly streak: number;
  readonly day: { date: string };
}

export type TrackFn = (type: string, payload?: Record<string, unknown>) => void;

export interface ProjectorDependencies {
  /** 惰性解析：事件发生时取当前激活 Pinia 的 store */
  progress: () => ProgressProjection;
  streak: () => StreakProjection;
  track: TrackFn;
}

export type Unregister = () => void;

export type ProjectorRegister = (bus: DomainEventBus, deps: ProjectorDependencies) => Unregister;
