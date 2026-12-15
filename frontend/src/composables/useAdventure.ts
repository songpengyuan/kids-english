/**
 * 短冒险会话（docs/gamification）：`?adventure=1` 时抽阵容、裁词表、算下一关与进度。
 *
 * 与 useQuest（闯关地图）并列：quest 改星级/宝箱；adventure 不改通关口径，只串样板课四关。
 *
 * 阵容写入 sessionStorage：puzzle→cannon 换路由若 remount LessonView，仍是同一组运动员。
 */
import { computed, ref, watch, type Ref } from "vue";
import { activityKeys, actDisplayName, type Lesson, type Word } from "../data/lessons";
import {
  ADVENTURE_SEQ,
  adventureCast,
  adventureNextKey,
  adventureProgressOf,
  adventureRound,
  type AdventureNext,
  type AdventureProgress,
} from "../utils/adventurePack";

function castStorageKey(lessonId: string) {
  return `kids-adv-cast:${lessonId}`;
}

function readStoredCast(lesson: Lesson): Word[] | null {
  try {
    const raw = sessionStorage.getItem(castStorageKey(lesson.id));
    if (!raw) return null;
    const ids = JSON.parse(raw) as unknown;
    if (!Array.isArray(ids) || ids.length < 2) return null;
    const byId = new Map(lesson.words.map((w) => [w.id, w]));
    const restored = ids
      .map((id) => (typeof id === "string" ? byId.get(id) : undefined))
      .filter((w): w is Word => !!w);
    return restored.length >= 2 ? restored : null;
  } catch {
    return null;
  }
}

function writeStoredCast(lessonId: string, words: readonly Word[]) {
  try {
    sessionStorage.setItem(castStorageKey(lessonId), JSON.stringify(words.map((w) => w.id)));
  } catch {
    /* private mode / quota */
  }
}

function clearStoredCast(lessonId: string) {
  try {
    sessionStorage.removeItem(castStorageKey(lessonId));
  } catch {
    /* ignore */
  }
}

export function useAdventure(opts: {
  enabled: () => boolean;
  lesson: () => Lesson | null;
  /** 当前玩法 key；结算页应传入上一关 act（不是 "result"） */
  currentAct: () => string;
  onResult: () => boolean;
}) {
  const cast = ref<Word[]>([]);

  watch(
    () => [opts.lesson()?.id, opts.enabled()] as const,
    () => {
      const lesson = opts.lesson();
      if (!opts.enabled() || !lesson) {
        if (lesson?.id) clearStoredCast(lesson.id);
        cast.value = [];
        return;
      }
      const stored = readStoredCast(lesson);
      if (stored) {
        cast.value = stored;
        return;
      }
      const next = adventureCast(lesson.words ?? []);
      cast.value = next;
      writeStoredCast(lesson.id, next);
    },
    { immediate: true }
  );

  const words = computed(() => adventureRound(cast.value, opts.currentAct()));

  const next = computed((): AdventureNext | null => {
    const lesson = opts.lesson();
    if (!opts.enabled() || !lesson) return null;
    const key = adventureNextKey(opts.currentAct(), activityKeys(lesson));
    if (!key) return null;
    return { actKey: key, name: actDisplayName(key, lesson) };
  });

  const progress = computed((): AdventureProgress | null => {
    if (!opts.enabled()) return null;
    return adventureProgressOf(opts.currentAct(), {
      onResult: opts.onResult(),
      hasNext: !!next.value,
    });
  });

  /** 再玩一次：清掉旧阵容，下次进关重新请运动员 */
  function resetCast() {
    const lesson = opts.lesson();
    if (!lesson) return;
    clearStoredCast(lesson.id);
    const nextCast = adventureCast(lesson.words ?? []);
    cast.value = nextCast;
    writeStoredCast(lesson.id, nextCast);
  }

  return {
    seq: ADVENTURE_SEQ,
    cast: cast as Ref<Word[]>,
    words,
    next,
    progress,
    resetCast,
  };
}
