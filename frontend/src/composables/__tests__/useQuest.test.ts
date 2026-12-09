// @vitest-environment jsdom
/**
 * useQuest 行为测试（2026-10-17 本课作用域收口）。
 *
 * 锁死三件事——这三件都是"把总地图直接挪进课程"暴露出来的真实 bug：
 *  1. 关卡序号是本课内的（l4 第 1 关…第 7 关），不是全站累计的「第 8 关」；
 *  2. 「下一关」只在本课内推进，本课最后一个玩法（spinner）之后为 null；
 *  3. 从本课地图点进去的单关，序号/下一关与地图节点顺序一致（song 打头）。
 */
import { describe, expect, it } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { createMemoryHistory, createRouter, useRoute } from "vue-router";
import { activityKeys, getLesson, type Lesson } from "../../data/lessons";
import { ACT_NAMES } from "../../data/pathLevels";
import { useQuest, type QuestAct, type UseQuest } from "../useQuest";

/** 按课程玩法顺序构造 activities（与 LessonView 的编排一致） */
function actsOf(lesson: Lesson): QuestAct[] {
  return activityKeys(lesson).map((k) => ({
    key: k,
    name: ACT_NAMES[k] ?? k,
    game: k,
    tone: "blue",
    desc: "",
    icon: undefined as never,
  }));
}

async function boot(url: string): Promise<UseQuest> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/course/:id/game/quest", name: "quest", component: { template: "<div />" } },
      { path: "/course/:id/:stage?", name: "lesson", component: { template: "<div />" } },
      { path: "/", component: { template: "<div />" } },
    ],
  });
  const box: { quest?: UseQuest } = {};
  const Host = defineComponent({
    setup() {
      const lesson = ref<Lesson | null>(getLesson("l4"));
      const activities = computed<QuestAct[]>(() => (lesson.value ? actsOf(lesson.value) : []));
      const route = useRoute();
      box.quest = useQuest({ lesson, activities, route });
      return {};
    },
    template: "<div />",
  });
  mount(Host, { global: { plugins: [createPinia(), router] } });
  await router.push(url);
  await router.isReady();
  return box.quest!;
}

describe("useQuest 作用域", () => {
  it("quest 路由是闯关模式（其他路由不是）", async () => {
    expect((await boot("/course/l4/game/quest?step=song")).questMode.value).toBe(true);
    expect((await boot("/course/l4")).questMode.value).toBe(false);
  });

  it("本课序号从 1 起：song=第 1 关、pop=第 2 关、learn=第 3 关", async () => {
    const song = await boot("/course/l4/game/quest?step=song");
    expect(song.bootFromQuery()).toBe(0);
    expect(song.questLevel.value).toBe(1);

    const pop = await boot("/course/l4/game/quest?step=pop");
    expect(pop.bootFromQuery()).toBe(1);
    expect(pop.questLevel.value).toBe(2);

    const learn = await boot("/course/l4/game/quest?step=learn");
    expect(learn.bootFromQuery()).toBe(2);
    expect(learn.questLevel.value).toBe(3);
  });

  it("下一关在本课内推进：song → pop → learn，speak → order", async () => {
    const song = await boot("/course/l4/game/quest?step=song");
    song.bootFromQuery();
    expect(song.nextLevel.value).toMatchObject({ lessonId: "l4", actKey: "pop", name: "戳泡泡" });

    const pop = await boot("/course/l4/game/quest?step=pop");
    pop.bootFromQuery();
    expect(pop.nextLevel.value).toMatchObject({ lessonId: "l4", actKey: "learn", name: "学单词" });

    const speak = await boot("/course/l4/game/quest?step=speak");
    speak.bootFromQuery();
    expect(speak.nextLevel.value).toMatchObject({ lessonId: "l4", actKey: "order", name: "拼句子" });
  });

  it("本课最后一个玩法（puzzle）之后没有下一关（不会跨到下一课）", async () => {
    const talk = await boot("/course/l4/game/quest?step=talk");
    expect(talk.bootFromQuery()).toBe(8);
    expect(talk.nextLevel.value).toMatchObject({ lessonId: "l4", actKey: "spinner", name: "转盘" });

    const spinner = await boot("/course/l4/game/quest?step=spinner");
    expect(spinner.bootFromQuery()).toBe(9);
    expect(spinner.nextLevel.value).toMatchObject({ lessonId: "l4", actKey: "puzzle", name: "拼一拼" });

    const puzzle = await boot("/course/l4/game/quest?step=puzzle");
    expect(puzzle.bootFromQuery()).toBe(10);
    expect(puzzle.nextLevel.value).toBeNull();
  });
});
