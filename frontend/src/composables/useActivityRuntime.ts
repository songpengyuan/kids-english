/**
 * 玩法运行时（Activity Runtime · 阶段 1，2026-12-16）
 *
 * 把「听音答题」类玩法共用的这一段从组件里收出来：
 *   出题 / 判定 / 错题加赛 / 星级（委托 useQuizSession）
 *   → 领域事件上报（item_answered / word_seen）
 *   → 会话计时与结算摘要
 *
 * 边界（与 ADR-008 一致）：
 * - 领域副作用（掌握度落库、复习连击、埋点）由 domain/ 投影器消费事件完成，
 *   玩法组件不再直接 import progress store 写掌握度；
 * - 表现层副作用（音效、朗读、飞鸟动画、吉祥物）经 hooks 注入，运行时本身
 *   不碰 DOM / 音频，可在 jsdom 单测；
 * - 课时级结算（写星数、今日学情、连击新学关卡、activity_done 埋点）不在这里
 *   发 —— 由 useLessonFlow 收到 done 后统一发 session_completed，避免同一次
 *   会话被组件与页面各结算一次（重复计时/重复埋点）。
 */
import { ref } from "vue";
import { emitItemAnswered, emitWordSeen } from "../domain";
import type { QuizWord } from "../utils/quizSession";
import { useQuizSession } from "./useQuizSession";

export interface ActivityRuntimeOptions<T extends QuizWord> {
  /** 玩法 key（写入事件与摘要，如 quiz / review） */
  activity: string;
  /** 会话场景：lesson=课内玩法；review=到期复习（答对计入今日目标） */
  source?: "lesson" | "review";
  words: () => T[];
  /** 干扰项池（默认同 words；复习页传全词库） */
  distractors?: () => T[];
  /** 词的唯一键（默认 id；复习页用 lessonId:id） */
  keyOf?: (word: T) => string;
  /** 保持传入词序（自适应队列用；默认洗牌） */
  preserveOrder?: boolean | (() => boolean);
  /** 选错标红停留时长（毫秒） */
  wrongFlashMs?: number;
  /** 表现层钩子：先发领域事件，再回调这里做音效/朗读/动画 */
  onCorrect?: (word: T, firstTry: boolean) => void;
  onWrong?: (picked: T, target: T) => void;
  onExplore?: (word: T) => void;
  onProgress?: (percent: number) => void;
}

/** 一次玩法会话的结算摘要（供页面结算 / 埋点 / 后续自适应引擎使用） */
export interface ActivitySummary {
  activity: string;
  lessonId: string;
  stars: number;
  durationSec: number;
  itemCount: number;
  correctCount: number;
  wrongCount: number;
}

export interface ActivityNextResult {
  done: boolean;
  stars: number;
  /** 会话完成时为本次摘要，未完成时为 null */
  summary: ActivitySummary | null;
}

export function useActivityRuntime<T extends QuizWord>(options: ActivityRuntimeOptions<T>) {
  const source = options.source ?? "lesson";
  const startedAt = ref(Date.now());
  const correctCount = ref(0);
  const wrongCount = ref(0);

  const session = useQuizSession<T>(options.words, {
    wrongFlashMs: options.wrongFlashMs,
    distractors: options.distractors,
    keyOf: options.keyOf,
    preserveOrder: options.preserveOrder,
    onProgress: (percent) => options.onProgress?.(percent),
    onCorrect: (word, firstTry) => {
      correctCount.value += 1;
      emitItemAnswered({
        lessonId: word.lessonId,
        wordId: word.id,
        correct: true,
        firstTry,
        activity: options.activity,
        source,
      });
      options.onCorrect?.(word, firstTry);
    },
    onWrong: (picked, target) => {
      wrongCount.value += 1;
      emitItemAnswered({
        lessonId: picked.lessonId,
        wordId: picked.id,
        correct: false,
        firstTry: false,
        activity: options.activity,
        source,
      });
      options.onWrong?.(picked, target);
    },
    onExplore: (word) => {
      emitWordSeen({
        lessonId: word.lessonId,
        wordId: word.id,
        activity: options.activity,
      });
      options.onExplore?.(word);
    },
  });

  function summarize(stars: number): ActivitySummary {
    const word = session.q.value?.target ?? options.words()[0];
    return {
      activity: options.activity,
      lessonId: word?.lessonId ?? "",
      stars,
      durationSec: Math.max(0, (Date.now() - startedAt.value) / 1000),
      itemCount: session.total.value,
      correctCount: correctCount.value,
      wrongCount: wrongCount.value,
    };
  }

  /**
   * 点「继续」/ 自动推进：会话完成时额外给出摘要。
   * 保留 useQuizSession.next 的 `{ done, stars }` 语义（可安全多取字段）。
   */
  function next(): ActivityNextResult {
    const result = session.next();
    return {
      ...result,
      summary: result.done ? summarize(result.stars) : null,
    };
  }

  /** 重开一轮（复习页「再练一次」）：清空作答状态并重置会话计时 */
  function reset() {
    session.reset();
    startedAt.value = Date.now();
    correctCount.value = 0;
    wrongCount.value = 0;
  }

  return {
    ...session,
    next,
    reset,
    summarize,
    correctCount,
    wrongCount,
  };
}
