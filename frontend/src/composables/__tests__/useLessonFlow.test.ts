// @vitest-environment jsdom
/**
 * useLessonFlow 行为级测试（2026-09-28 P1-5）。
 *
 * 覆盖三类关键行为（此前只有冒烟、缺行为断言）：
 * 1. 引导/深链解析：无 stage → 菜单并朗读标题；query stage → 直接玩法；
 *    子路径 stage（#/course/l4/learn）→ 直接玩法；闯关模式 → 跳过菜单开玩；
 * 2. 玩法迁移：open() 切 stage 并记时；toMenu/back 的 stage 语义；
 * 3. 结算：星数写入、首通判定（markNewLevel firstTime）、今日学情累计、
 *    庆祝档位（3 星双彩带 / 低星小彩带）、闯关模式触发 quest.finish。
 */
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, nextTick, ref, type ComputedRef } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createPinia } from "pinia";
import { createMemoryHistory, createRouter, useRoute, type Router } from "vue-router";
import { getLesson, splitActKey } from "../../data/lessons";
import { lessonLevels } from "../../data/pathLevels";
import { useProgressStore } from "../../stores/progress";
import { useStreakStore } from "../../stores/streak";
import { useQuest, type QuestAct } from "../useQuest";
import { useLessonFlow, type UseLessonFlow } from "../useLessonFlow";
import { useMascot } from "../useMascot";
import { stepSummary } from "../../services/stepTrace";

vi.mock("../../services/effects", () => ({ bigCelebrate: vi.fn(), celebrate: vi.fn() }));
vi.mock("../../services/speech", () => ({ speak: vi.fn(), speakZh: vi.fn() }));
vi.mock("../../services/haptics", () => ({ hapticTap: vi.fn() }));
// 埋点：这里只关心"上报了什么"，不关心队列实现（那部分在 telemetry 自己的测试里）
vi.mock("../../services/telemetry", () => ({ track: vi.fn() }));

import { bigCelebrate, celebrate } from "../../services/effects";
import { speak, speakZh } from "../../services/speech";
import { hapticTap } from "../../services/haptics";
import { track } from "../../services/telemetry";

const acts: QuestAct[] = [
  { key: "learn", name: "学单词", icon: undefined as never, tone: "orange", game: "learn", desc: "看图听发音" },
  { key: "quiz", name: "听音选图", icon: undefined as never, tone: "blue", game: "quiz", desc: "听声音找图片" },
  { key: "song", name: "唱童谣", icon: undefined as never, tone: "green", game: "song", desc: "听歌看视频" }
];
/** 含新增玩法的序列（memory/order）：用于验证"新玩法不会卡在菜单"这一类回归 */
const actsWithNew: QuestAct[] = [
  ...acts,
  { key: "memory", name: "翻牌记忆", icon: undefined as never, tone: "blue", game: "memory", desc: "翻牌配对图文" },
  { key: "order", name: "拼句子", icon: undefined as never, tone: "teal", game: "order", desc: "把单词拼成句子" }
];

interface Host {
  wrapper: VueWrapper;
  flow: UseLessonFlow;
  router: Router;
}

/** 挂载真实组件上下文（useRoute/useQuest/真实 stores），返回 flow 句柄 */
async function bootHost(url: string, activityList: QuestAct[] = acts): Promise<Host> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      // 2026-10-25 路由收口：课程详情 = /course/:id（?view=game|menu），
      // 旧的 /course/:id/game、/course/:id/menu 已删（真实路由表见 router/index.ts）
      { path: "/course/:id", name: "course-detail", component: { template: "<div />" } },
      { path: "/course/:id/memory", name: "lesson-memory", component: { template: "<div />" } },
      { path: "/course/:id/order", name: "lesson-order", component: { template: "<div />" } },
      { path: "/course/:id/:stage?", name: "lesson", component: { template: "<div />" } },
      { path: "/course/:id/game/quest", name: "quest", component: { template: "<div />" } },
      { path: "/", name: "home", component: { template: "<div />" } }
    ]
  });
  const pinia = createPinia();
  const Host = defineComponent({
    setup() {
      const lesson = computed(() => getLesson("l4") || null);
      const activities = computed<QuestAct[]>(() => activityList);
      const route = useRoute();
      const quest = useQuest({ lesson, activities, route });
      const flow = useLessonFlow({
        lesson,
        activities,
        route,
        router,
        progress: useProgressStore(),
        streak: useStreakStore(),
        isNarrow: ref(false) as unknown as ComputedRef<boolean>,
        quest
      });
      return { flow, quest };
    },
    template: "<div />"
  });
  const wrapper = mount(Host, { global: { plugins: [pinia, router] } });
  await router.push(url);
  await router.isReady();
  return { wrapper, flow: (wrapper.vm as unknown as { flow: UseLessonFlow }).flow, router };
}

describe("useLessonFlow 引导（深链解析）", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it("无 stage 直达：进菜单，稍后朗读课程标题", async () => {
    const { flow } = await bootHost("/course/l4");
    vi.useFakeTimers();
    flow.boot();
    expect(flow.stage.value).toBe("menu");
    vi.advanceTimersByTime(400);
    expect(speak).toHaveBeenCalledWith("A Sailor Went to Sea");
  });

  it("子路径深链 #/course/l4/order 直达拼句子（新玩法曾漏登记 → 首次点击回菜单、需点两次）", async () => {
    const { flow } = await bootHost("/course/l4/order", actsWithNew);
    flow.boot();
    expect(flow.stage.value).toBe("order");
    // 有直达 stage 时不朗读标题
    expect(speak).not.toHaveBeenCalled();
  });

  it("子路径深链 #/course/l4/memory 直达翻牌记忆", async () => {
    const { flow } = await bootHost("/course/l4/memory", actsWithNew);
    flow.boot();
    expect(flow.stage.value).toBe("memory");
  });

  it("query stage 深链：?stage=learn 直接进入学单词", async () => {
    const { flow } = await bootHost("/course/l4?stage=learn");
    flow.boot();
    expect(flow.stage.value).toBe("learn");
    // 有直达 stage 时不朗读标题
    expect(speak).not.toHaveBeenCalled();
  });

  it("子路径深链：#/lesson/l4/learn 直接进入学单词（P1-1）", async () => {
    const { flow } = await bootHost("/course/l4/learn");
    flow.boot();
    expect(flow.stage.value).toBe("learn");
  });

  it("URL 无 stage（#/lesson/l4）时 boot 幂等回菜单（防回退卡在玩法）", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    expect(flow.stage.value).toBe("learn");
    // URL 一直是 /course/:id（无 stage）：再 boot 应回菜单而非停在玩法
    flow.boot();
    expect(flow.stage.value).toBe("menu");
  });

  it("子路径优先于 query：/lesson/l4/learn?stage=quiz → learn", async () => {
    const { flow } = await bootHost("/course/l4/learn?stage=quiz");
    flow.boot();
    expect(flow.stage.value).toBe("learn");
  });

  it("闯关模式（#/quest/l4?step=quiz 独立路由）：跳过菜单直接进对应玩法", async () => {
    const { flow } = await bootHost("/course/l4/game/quest?step=quiz");
    flow.boot();
    expect(flow.stage.value).toBe("quiz");
  });
});

describe("useLessonFlow 玩法迁移", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("open() 切换到玩法 stage 并触发触感反馈", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    expect(flow.stage.value).toBe("learn");
    expect(hapticTap).toHaveBeenCalled();
  });

  it("toMenu() 回菜单", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[1]);
    flow.toMenu();
    expect(flow.stage.value).toBe("menu");
  });

  it("back()：卡片目录页返回本课闯关地图", async () => {
    const { flow, router } = await bootHost("/course/l4");
    flow.boot();
    flow.back();
    await new Promise((r) => setTimeout(r, 0));
    expect(router.currentRoute.value.name).toBe("course-detail");
    expect(router.currentRoute.value.query.view).toBe("game");
  });

  it("back()：玩法中先回本课卡片目录（view=menu）", async () => {
    const { flow, router } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    await new Promise((r) => setTimeout(r, 0));
    expect(router.currentRoute.value.path).toBe("/course/l4/" + acts[0].key);
    flow.back();
    await new Promise((r) => setTimeout(r, 0));
    expect(flow.stage.value).toBe("menu");
    expect(router.currentRoute.value.name).toBe("course-detail");
    expect(router.currentRoute.value.query.view).toBe("menu");
  });
});

describe("useLessonFlow 结算", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("自由模式满分结算：写 3 星、首通、双彩带大庆祝、累计今日学情", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    flow.afterGame(3);
    expect(flow.stage.value).toBe("result");
    expect(flow.lastStars.value).toBe(3);
    const p = useProgressStore();
    expect(p.progress.l4?.learn).toBe(3);
    expect(bigCelebrate).toHaveBeenCalled();
    expect(celebrate).not.toHaveBeenCalled();
    // 吉祥物只出气泡，语音让位给结算页报星（两句话背靠背会互相打断）
    expect(useMascot().bubble.value).toBe("太厉害了，满分三颗星");
    expect(speakZh).not.toHaveBeenCalled();
    // 今日学情：玩法会话时长被累计（actStart 在 open 时记录）
    // 会话不足 1 秒会被 round 成 0，改验证玩法计数被累计
    expect(p.todayStats.activities).toBe(1);
  });

  it("重玩低星：markNewLevel(false)、小彩带庆祝", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    // 首次通关先拿 3 星
    flow.open(acts[0]);
    flow.afterGame(3);
    vi.clearAllMocks();
    // 重玩只拿 1 星
    flow.open(acts[0]);
    flow.afterGame(1);
    expect(flow.lastStars.value).toBe(1);
    expect(bigCelebrate).not.toHaveBeenCalled();
    expect(celebrate).toHaveBeenCalled();
    expect(useMascot().bubble.value).toBe("做得好，继续加油");
    expect(speakZh).not.toHaveBeenCalled();
  });

  it("闯关模式结算：触发 quest.finish 并进大画面", async () => {
    const { flow, wrapper } = await bootHost("/course/l4/game/quest?step=0");
    flow.boot();
    flow.open(acts[0]);
    flow.afterGame(3);
    const quest = (wrapper.vm as unknown as { quest: { questDone: { value: boolean } } }).quest;
    expect(quest.questDone.value).toBe(true);
    expect(flow.stage.value).toBe("result");
    // 闯关完成大画面：吉祥物气泡报"关卡完成"（语音同样由结算页报星接管）
    expect(useMascot().bubble.value).toBe("关卡完成，太棒了");
  });

  it("闯关模式低星（1★）：小彩带，别把每关都放成满星大庆祝", async () => {
    const { flow } = await bootHost("/course/l4/game/quest?step=0");
    flow.boot();
    vi.clearAllMocks();
    flow.open(acts[0]);
    flow.afterGame(1);
    expect(flow.stage.value).toBe("result");
    // 庆祝口径与自由练习同一处：满分才双彩带，1~2★ 只给小彩带
    expect(bigCelebrate).not.toHaveBeenCalled();
    expect(celebrate).toHaveBeenCalledTimes(1);
  });

  it("收藏册贴纸：本课最后一块拼图完成 → 吉祥物气泡报新贴纸（2026-11-15）", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    const progress = useProgressStore();
    // 预置：l4 全部玩法关里只差最后一关（口径与 LessonLevelList 宝箱门一致，不含 chest）
    const l4Keys = lessonLevels(getLesson("l4")!)
      .filter((l) => l.actKey !== "chest")
      .map((l) => l.actKey);
    const lastKey = l4Keys[l4Keys.length - 1];
    progress.progress["l4"] = { completed: l4Keys.filter((k) => k !== lastKey) };
    flow.open({ key: lastKey, name: "最后一关", icon: undefined as never, tone: "blue", game: splitActKey(lastKey).act, desc: "" });
    flow.afterGame(3);
    expect(useMascot().bubble.value).toBe("集齐啦！新贴纸到手，去收藏册看看吧");
  });

  it("重玩已集齐的课：不再报新贴纸（常规结算气泡）", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    const progress = useProgressStore();
    const l4Keys = lessonLevels(getLesson("l4")!)
      .filter((l) => l.actKey !== "chest")
      .map((l) => l.actKey);
    progress.progress["l4"] = { completed: [...l4Keys] };
    flow.open({ key: l4Keys[0], name: "重玩", icon: undefined as never, tone: "blue", game: splitActKey(l4Keys[0]).act, desc: "" });
    flow.afterGame(1);
    expect(useMascot().bubble.value).toBe("做得好，继续加油");
  });

  it("afterSong 结算：进结算并累计今日学情（童谣星数由 SongView 内部记）", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[2]);
    flow.afterSong();
    expect(flow.stage.value).toBe("result");
    expect(flow.lastStars.value).toBe(1);
    const p = useProgressStore();
    // 会话不足 1 秒会被 round 成 0，改验证玩法计数被累计
    expect(p.todayStats.activities).toBe(1);
  });

  it("闯关收尾跳转：左上角返回（结算页唯一的回地图出口）→ 当前课地图", async () => {
    // 2026-10-19：结算页底部「返回闯关地图」按钮已下线（闯关完成不再开宝箱），
    // 回地图只剩左上角 ← 这一条路 —— 这条用例锁的就是这个出口不失效。
    // 2026-10-25 路由收口：地图 = course-detail（?view=game），旧 /course/:id/game 已删。
    const { flow, router } = await bootHost("/course/l4/game/quest?step=quiz");
    flow.boot();
    const push = vi.spyOn(router, "push");
    flow.back();
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ name: "course-detail", query: { view: "game" } })
    );
  });
});

describe("useLessonFlow 埋点（ADR-004）", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  /** 取某类事件的调用参数（track(type, payload)） */
  function payloadsOf(type: string): Array<Record<string, unknown>> {
    return (track as unknown as { mock: { calls: unknown[][] } }).mock.calls
      .filter((c) => c[0] === type)
      .map((c) => (c[1] ?? {}) as Record<string, unknown>);
  }

  it("玩法完成 → 上报 activity_done，带课时/玩法名/秒数", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    vi.useFakeTimers();
    flow.open(acts[1]); // quiz（听音选图）
    vi.advanceTimersByTime(4200);
    flow.afterGame(3);
    const [p] = payloadsOf("activity_done");
    expect(p).toBeDefined();
    expect(p.lesson_id).toBe("l4");
    expect(p.activity).toBe("quiz");
    expect(p.seconds).toBe(4);
  });

  it("afterSong 里 stage 已改成 result，activity 仍须是真实的玩法名", async () => {
    // 这条专防一类静默失真：结算函数在改完 stage 之后再埋点，
    // 会把所有童谣时长记成 activity="result"，看板上还看不出异常
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    vi.useFakeTimers();
    flow.open(acts[2]); // song（唱童谣）
    vi.advanceTimersByTime(9000);
    flow.afterSong();
    expect(flow.stage.value).toBe("result");
    const [p] = payloadsOf("activity_done");
    expect(p.activity).toBe("song");
    expect(p.seconds).toBe(9);
  });

  it("不足 1 秒的点击视为误触，不上报（防菜单来回点刷出大量 0 秒事件）", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    vi.useFakeTimers();
    flow.open(acts[0]);
    vi.advanceTimersByTime(300);
    flow.afterGame(1);
    expect(payloadsOf("activity_done")).toHaveLength(0);
  });

  it("闯关模式过关 → 上报 level_pass（本课内关卡序号，不是全站累计）", async () => {
    const { flow } = await bootHost("/course/l4/game/quest?step=quiz");
    flow.boot();
    flow.open(acts[1]);
    flow.afterGame(3);
    const [p] = payloadsOf("level_pass");
    expect(p).toBeDefined();
    expect(p.lesson_id).toBe("l4");
    // l4 本课顺序 song→pop→learn→quiz…（2026-12-09 加了游戏关），quiz = 第 4 关；
    // 旧实现报的是全站累计值（l4-quiz 曾是第 9 关）
    expect(p.level).toBe(4);
  });

  it("自由模式结算（非闯关）不应误报 level_pass", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    vi.useFakeTimers();
    flow.open(acts[0]);
    vi.advanceTimersByTime(2000);
    flow.afterGame(3);
    expect(payloadsOf("level_pass")).toHaveLength(0);
  });
});

/**
 * 每步退出率（2026-12-17）：口径见 services/stepTrace.ts。
 * 这里守的是**流程层不会记错**：结算算完成、离开算退出、换玩法不重复算进入、
 * boot 幂等重入（路由 watch 会重复调）不能把进入数翻倍。
 */
describe("useLessonFlow 每步退出率", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  /** 取某个玩法的统计（无记录时返回 undefined） */
  const rowOf = (activity: string) => stepSummary(7).rows.find((r) => r.activity === activity);

  it("open 进入 → afterGame 结算：记 1 次进入 + 1 次玩完，不算退出", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    await nextTick();
    expect(rowOf("learn")).toMatchObject({ started: 1, done: 0, abandoned: 0 });
    flow.afterGame(2);
    await nextTick();
    expect(rowOf("learn")).toMatchObject({ started: 1, done: 1, abandoned: 0 });
  });

  it("进入后回菜单：算 1 次中途退出，不算玩完", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    await nextTick();
    flow.toMenu();
    await nextTick();
    expect(rowOf("learn")).toMatchObject({ started: 1, done: 0, abandoned: 1 });
  });

  it("玩法之间直接互切：上一局算退出，新的一局重新记进入（不叠同一条）", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    await nextTick();
    flow.open(acts[1]);
    await nextTick();
    expect(rowOf("learn")).toMatchObject({ started: 1, done: 0, abandoned: 1 });
    expect(rowOf("quiz")).toMatchObject({ started: 1, done: 0, abandoned: 0 });
  });

  it("结算后再离开不会把已完成的一局记成退出", async () => {
    const { flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    flow.afterGame(3);
    await nextTick();
    flow.toMenu();
    await nextTick();
    expect(rowOf("learn")).toMatchObject({ started: 1, done: 1, abandoned: 0 });
  });

  it("boot 幂等：同一玩法被重复引导只记一次进入", async () => {
    const { flow } = await bootHost("/course/l4/learn");
    flow.boot();
    flow.boot();
    await nextTick();
    expect(rowOf("learn")).toMatchObject({ started: 1 });
  });

  it("组件卸载（关页面）时还没结算的那局记退出", async () => {
    const { wrapper, flow } = await bootHost("/course/l4");
    flow.boot();
    flow.open(acts[0]);
    await nextTick();
    wrapper.unmount();
    expect(rowOf("learn")).toMatchObject({ started: 1, done: 0, abandoned: 1 });
  });
});
