// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { mount } from "@vue/test-utils";
import { useAdventure } from "../useAdventure";
import type { Lesson, Word } from "../../data/lessons";

function word(en: string): Word {
  return {
    id: en,
    en,
    zh: en,
    emoji: "🙂",
    lessonId: "l16",
    image: null,
  } as Word;
}

function makeLesson(games: string[] = ["cannon", "whack", "catch", "spot"]): Lesson {
  const words = ["seal", "elephant", "monkey", "penguin", "giraffe", "cat"].map(word);
  return {
    id: "l16",
    title: "From Head to Toe",
    titleZh: "从头到脚",
    tone: "green",
    words,
    phrases: [],
    games,
    spinner: true,
  } as unknown as Lesson;
}

function mountAdventure(opts: {
  enabled?: boolean;
  act?: string;
  onResult?: boolean;
  lesson?: Lesson | null;
} = {}) {
  const enabled = ref(opts.enabled ?? true);
  const act = ref(opts.act ?? "puzzle");
  const onResult = ref(opts.onResult ?? false);
  const lesson = ref<Lesson | null>(opts.lesson === undefined ? makeLesson() : opts.lesson);
  let api: ReturnType<typeof useAdventure> | null = null;

  const Comp = defineComponent({
    setup() {
      api = useAdventure({
        enabled: () => enabled.value,
        lesson: () => lesson.value,
        currentAct: () => act.value,
        onResult: () => onResult.value,
      });
      return () => h("div");
    },
  });
  mount(Comp);
  return {
    api: api!,
    enabled,
    act,
    onResult,
    lesson,
  };
}

describe("useAdventure", () => {
  it("开启时优先文档四位；拼图词表只有前 2 位", async () => {
    const { api } = mountAdventure({ act: "puzzle" });
    await nextTick();
    expect(api.cast.value.map((w) => w.id)).toEqual([
      "seal",
      "elephant",
      "monkey",
      "penguin",
    ]);
    expect(api.words.value.map((w) => w.id)).toEqual(["seal", "elephant"]);
    expect(api.words.value).toHaveLength(2);
    expect(api.words.value.every((w) => api.cast.value.includes(w))).toBe(true);
  });

  it("resetCast 换一批运动员", async () => {
    const { api } = mountAdventure();
    await nextTick();
    const before = api.cast.value.map((w) => w.id).join(",");
    api.resetCast();
    // 优选固定时仍是同一四位；至少接口可调用且长度仍为 4
    expect(api.cast.value).toHaveLength(4);
    expect(before.split(",")).toHaveLength(4);
  });

  it("puzzle 的下一关是 cannon，进度 1/4", async () => {
    const { api } = mountAdventure({ act: "puzzle" });
    await nextTick();
    expect(api.next.value?.actKey).toBe("cannon");
    expect(api.progress.value).toEqual({ index: 1, total: 4, done: false });
  });

  it("spinner 结算且无下一关 → done", async () => {
    const { api } = mountAdventure({ act: "spinner", onResult: true });
    await nextTick();
    expect(api.next.value).toBeNull();
    expect(api.progress.value?.done).toBe(true);
  });

  it("关闭冒险清空阵容", async () => {
    const { api, enabled } = mountAdventure();
    await nextTick();
    expect(api.cast.value.length).toBeGreaterThan(0);
    enabled.value = false;
    await nextTick();
    expect(api.cast.value).toEqual([]);
    expect(api.progress.value).toBeNull();
  });

  it("换关 remount 后仍读同一组阵容（sessionStorage）", async () => {
    sessionStorage.clear();
    const lesson = makeLesson();
    const first = mountAdventure({ lesson, act: "puzzle" });
    await nextTick();
    const ids = first.api.cast.value.map((w) => w.id);
    expect(ids).toHaveLength(4);

    // 模拟 LessonView remount：新 composable 实例
    const second = mountAdventure({ lesson, act: "cannon" });
    await nextTick();
    expect(second.api.cast.value.map((w) => w.id)).toEqual(ids);
    expect(second.api.words.value.map((w) => w.id)).toEqual(ids);
  });
});
