// @vitest-environment jsdom
/**
 * 页面冒烟测试（每个页面挂载一遍，断言渲染出关键内容且没有 Vue 报错）。
 *
 * 为什么需要它：2026-09-27 奖励经济从"贴纸"改成"英雄形态"后，
 * MyView / ReportView 还在读 `rewards.stickers`（已删除的字段），
 * 两个页面**线上直接白屏** —— 而当时它们还是 JS 模式的 SFC，`type-check` 覆盖不到，
 * 组件测试又只测了单个组件。这层"每页都挂一次"的护栏就是为了堵住这一类事故。
 *
 * 2026-10-25 重整：
 *  - 路由表**直接用生产 `appRoutes`**——旧版手抄一份，/learn → /course 重构后还在测
 *    旧路径、memory/order 两条漏登记（漂移不可见）。守卫不挂：守卫行为有专属测试
 *    （gateGuard/parentGuard/redirect），这层只回答"页面渲染得出来吗"。
 *  - 新增**全课 × 全玩法参数化挂载**：加一节新课后，CI 自动验证它的每个玩法都渲染
 *    得出来——这是「标准新课 = 组件零改动」验收线的机器化（见 docs/ACTIVITY-VARIANTS.md）。
 *  - 补齐从未覆盖的页面：磨耳朵 / 应用口令 / 家长中心 / 闯关玩法页。
 */
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia, type Pinia } from "pinia";
import { createMemoryHistory, createRouter, type Router } from "vue-router";

/** jsdom 缺的浏览器 API：必须在被测模块 import 之前补上（vi.hoisted 会提升到 import 之前） */
vi.hoisted(() => {
  const w = globalThis as unknown as {
    window?: Record<string, unknown>;
    matchMedia?: unknown;
  };
  if (typeof w.window === "undefined") return;
  w.window.matchMedia =
    w.window.matchMedia ||
    ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
  w.window.scrollTo = w.window.scrollTo || (() => {});
});

vi.mock("../../services/speech", () => ({
  speak: vi.fn(),
  speakZh: vi.fn(),
  speakGuide: vi.fn(),
  stopSpeaking: vi.fn(),
}));
vi.mock("../../services/effects", () => ({
  sfxTap: vi.fn(),
  sfxCorrect: vi.fn(),
  sfxWrong: vi.fn(),
  sfxMatch: vi.fn(),
  sfxCoin: vi.fn(),
  sfxSticker: vi.fn(),
  sfxChestOpen: vi.fn(),
  sfxCollect: vi.fn(),
  sfxPop: vi.fn(),
  sfxAim: vi.fn(),
  sfxFire: vi.fn(),
  sfxWhoosh: vi.fn(),
  sfxStar: vi.fn(),
  sfxLevelClear: vi.fn(),
  celebrate: vi.fn(),
  bigCelebrate: vi.fn(),
}));

import LearnView from "../../views/learn/LearnView.vue";
import GameView from "../game/GameView.vue";
import QuestView from "../game/QuestView.vue";
import CourseDetailView from "../course/CourseDetailView.vue";
import CourseAboutView from "../course/CourseAboutView.vue";
import ReportView from "../me/ReportView.vue";
import ParentView from "../me/ParentView.vue";
import TreasureView from "../me/TreasureView.vue";
import ReviewView from "../learn/ReviewView.vue";
import LessonView from "../learn/LessonView.vue";
import HeroDetailView from "../me/HeroDetailView.vue";
import CalendarView from "../me/CalendarView.vue";
import ListenView from "../listen/ListenView.vue";
import GateView from "../../views/GateView.vue";
import { appRoutes } from "../../router";
import { usePlayerStore } from "../../stores/player";
import { useProgressStore } from "../../stores/progress";
import { useAuthStore } from "../../stores/auth";
import { lessons, activityKeys, splitActKey } from "../../data/lessons";
import { lessonLevels } from "../../data/pathLevels";
import { levelChapters } from "../../utils/levelChapters";

/** jsdom 没有 ResizeObserver（LearnView/GamePath 会用到） */
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;

/** 玩法 key → 路由段（历史原因：quiz 的路径段叫 hear） */
const STAGE_PATH: Record<string, string> = { quiz: "hear" };

async function mountPage(component: unknown, path: string, query: Record<string, string> = {}, pinia?: Pinia) {
  const router: Router = createRouter({ history: createMemoryHistory(), routes: appRoutes });
  await router.push({ path, query });
  await router.isReady();
  // pinia 可注入：测试需要"先播种 store 再挂载"时（如磨耳朵正在播详情），
  // 用同一个 pinia 实例——否则播种落在无主 pinia 上，组件读到的是另一份空 store
  return mount(component as never, { global: { plugins: [pinia ?? createPinia(), router] } });
}

describe("页面冒烟：每个页面都能渲染（无 Vue 报错）", () => {
  const errors: string[] = [];
  beforeEach(() => {
    localStorage.clear();
    errors.length = 0;
    vi.spyOn(console, "error").mockImplementation((...args) => {
      errors.push(String(args[0]));
    });
    vi.spyOn(console, "warn").mockImplementation((...args) => {
      // Vue 的"渲染期未捕获错误"走 warn，也当作失败
      if (String(args[0]).includes("Unhandled error")) errors.push(String(args[0]));
    });
  });
  afterEach(() => vi.restoreAllMocks());

  /* ---------- 四域主页面 ---------- */

  it("学习主页（今日门：主门指向今日课 + 乐乐鸟导览 + 脚印只露走过的小岛与一格下一课剪影）", async () => {
    const w = await mountPage(LearnView, "/course");
    const door = w.find(".adv-door");
    expect(door.exists()).toBe(true);
    expect(door.text()).toMatch(/开始玩|继续玩|今日冒险/);
    // 全新开始：主门指向 date 最早的课（l5 I Am the Music Man）
    expect(door.text()).toContain("I Am the Music Man");
    // 动线逐个铺开：不再一屏把 10 课小岛全摊出来
    expect(w.findAll(".island")).toHaveLength(0);
    expect(w.text()).not.toContain("Walking In The Jungle");
    // 乐乐鸟导览条：一句带字幕的话 + 可重听（进入 1.2s 内开口）
    const guide = w.find(".home-guide");
    expect(guide.exists()).toBe(true);
    expect(guide.text()).toContain("I Am the Music Man");
    expect(guide.text()).toContain("今天去");
    expect(guide.find(".guide-replay").attributes("aria-label")).toBe("再听一次");
    // 下一课只露一格不可点的剪影（不露封面/标题，只有一个问号）
    const ghost = w.find(".island-ghost");
    expect(ghost.exists()).toBe(true);
    expect(ghost.element.tagName).not.toBe("BUTTON");
    expect(ghost.find("button").exists()).toBe(false);
    expect(ghost.text().trim()).toBe("?");
    expect(ghost.attributes("aria-label")).toBe("下一课，还没解锁");
    // 其余课时藏在后面，不再以文字报数（无字化）
    expect(w.find(".islands-note").exists()).toBe(false);
    // 一级屏入口：左上宝箱 + 右上家长小门（低对比次要入口）
    expect(w.find(".home-chest").attributes("aria-label")).toBe("宝箱");
    expect(w.find(".home-parent").attributes("aria-label")).toBe("家长入口");
    w.unmount();
    expect(errors).toEqual([]);
  });

  it("学习主页：宝箱圆键 → 宝箱页 /me/treasure（替代旧「我的」一级 tab）", async () => {
    const w = await mountPage(LearnView, "/course");
    await w.find(".home-chest").trigger("click");
    await flushPromises();
    const router = (w.vm as unknown as { $router: Router }).$router;
    expect(router.currentRoute.value.path).toBe("/me/treasure");
    w.unmount();
    expect(errors).toEqual([]);
  });

  it("学习主页：家长小门未解锁时先弹算术门（不直接进家长区）", async () => {
    const w = await mountPage(LearnView, "/course");
    await w.find(".home-parent").trigger("click");
    await flushPromises();
    expect(w.find(".gate-card").exists()).toBe(true);
    w.unmount();
    expect(errors).toEqual([]);
  });

  it("学习主页：导览静音后重听钮显示「语音已静音」，字幕照常显示", async () => {
    const { useMascot, __resetMascotState } = await import("../../composables/useMascot");
    __resetMascotState();
    useMascot().setGuideMuted(true);
    const w = await mountPage(LearnView, "/course");
    expect(w.find(".guide-text").text()).toContain("今天去");
    expect(w.find(".guide-replay").attributes("aria-label")).toBe("语音已静音");
    w.unmount();
    useMascot().setGuideMuted(false);
    __resetMascotState();
    expect(errors).toEqual([]);
  });

  it("学习足迹小岛点击 → 直接进本课关卡世界 #/course/:id（学完的课可回放，不再经过介绍长文）", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useProgressStore();
    const ordered = [...lessons].sort((a, b) =>
      (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31")
    );
    const first = ordered[0];
    for (const k of activityKeys(first)) store.setGameStars(first.id, k, 2);
    const w = await mountPage(LearnView, "/course", {}, pinia);
    // 学完 l5 → 主门自动换成上课顺序里的下一课，学习足迹只列走过的 l5 + 一格下一课剪影
    expect(w.find(".adv-door").text()).toContain(ordered[1].title);
    const islands = w.findAll(".island");
    expect(islands).toHaveLength(1);
    // 无字化：封面 + 无障碍标签承载课名与状态
    expect(islands[0].attributes("aria-label")).toContain("I Am the Music Man");
    expect(islands[0].attributes("aria-label")).toContain("已通关");
    await islands[0].trigger("click");
    await flushPromises();
    const router = (w.vm as unknown as { $router: Router }).$router;
    expect(router.currentRoute.value.path).toBe(`/course/${first.id}`);
    expect(errors).toEqual([]);
  });

  it("主门：有进行中的课进那课地图（_last 优先，不识字也能点最大那颗）", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useProgressStore();
    store.setLastLesson("l10");
    store.setGameStars("l10", "learn", 2);
    const w = await mountPage(LearnView, "/course", {}, pinia);
    const door = w.find(".adv-door");
    expect(door.text()).toContain("继续玩");
    expect(door.text()).toContain("Walking In The Jungle");
    await door.trigger("click");
    await flushPromises();
    const router = (w.vm as unknown as { $router: Router }).$router;
    expect(router.currentRoute.value.path).toBe("/course/l10");
    w.unmount();
    expect(errors).toEqual([]);
  });

  it("磨耳朵", async () => {
    const w = await mountPage(ListenView, "/listen");
    expect(w.find(".listen").exists()).toBe(true);
    expect(errors).toEqual([]);
  });

  it("磨耳朵：有加载过的歌时从别的 tab 切进来，直接落到正在播详情（2026-11-08）", async () => {
    // jsdom 没有媒体实现，静音掉 play/pause 的 not-implemented 噪声
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    // 先播种 player store 再挂载（同一个 pinia），模拟"在别的 tab 点过歌"的状态
    const pinia = createPinia();
    setActivePinia(pinia);
    usePlayerStore().playSong(0);
    const w = await mountPage(ListenView, "/listen", {}, pinia);
    // 详情页（课程播放页）渲染、课程列表行不渲染（.listen 是页面根，恒在）；
    // 收起键一下回列表
    expect(w.find(".player").exists()).toBe(true);
    expect(w.find(".course-row").exists()).toBe(false);
    // 「去这一课」圆钮：直达当前歌所属的课程详情（多轨 id 已剥轨号）
    const lessonBtn = w.find('.lp-head-actions button[aria-label="去这一课"]');
    expect(lessonBtn.exists()).toBe(true);
    await lessonBtn.trigger("click");
    await flushPromises();
    type RouteProbe = { currentRoute: { value: { path: string } } };
    // mountPage 把 component 断言成 never（兼容各页组件类型），这里补回实例类型
    const vm = w.vm as unknown as { $: { appContext: { config: { globalProperties: { $router: RouteProbe } } } } };
    expect(vm.$.appContext.config.globalProperties.$router.currentRoute.value.path).toBe("/course/l5");
  });

  it("应用口令页", async () => {
    const w = await mountPage(GateView, "/gate");
    expect(w.text()).not.toContain("闲思杂记"); // 口令屏不显示博客站名
    expect(w.text()).not.toContain("丞丞"); // 合规：门禁页不暴露孩子真名
    expect(w.find("input").attributes("placeholder")).toContain("家长口令");
    // ICP 备案号：管局抽查可能直达 /app/ 任意路由，口令页必须悬挂（与根落地页同号同链接）
    const beian = w.find(".gate__beian");
    expect(beian.exists()).toBe(true);
    expect(beian.text()).toContain("豫ICP备2026054893号");
    expect(beian.attributes("href")).toBe("https://beian.miit.gov.cn/");
    expect(beian.attributes("target")).toBe("_blank");
    expect(errors).toEqual([]);
  });

  it("家长中心（2026-11-07 瘦身：速览/周视图并入学习报告，只留管理项）", async () => {
    const w = await mountPage(ParentView, "/me/parent");
    // 本地模式：孩子管理卡不显示（仅云模式），报告入口在首位
    expect(w.text()).toContain("家长报告");
    expect(w.text()).toContain("设置");
    expect(w.text()).not.toContain("每周学习时长"); // 已并入报告页
    expect(errors).toEqual([]);
  });

  it("离线包下载收在家长中心设置：每节课各自一行，不占课程详情页", async () => {
    // jsdom 没有 Cache API，家长中心默认整卡隐藏；补一个空实现验证渲染结构
    vi.stubGlobal("caches", {
      open: async () => ({
        keys: async () => [],
        match: async () => undefined,
      }),
    });
    try {
      const w = await mountPage(ParentView, "/me/parent");
      await flushPromises();
      expect(w.text()).toContain("下载课程离线包");
      // 行数跟课时数走（加课不用改测试）
      expect(w.findAll(".dl-row")).toHaveLength(lessons.length);
      // 第一行是 l5，按钮初始为“下载”
      expect(w.findAll(".dl-row")[0].text()).toContain("我是一个音乐人");
      expect(w.findAll(".dl-btn")[0].text()).toContain("下载");
      expect(errors).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("游戏总地图（独立路由 /game）", async () => {
    const w = await mountPage(GameView, "/game");
    expect(w.text()).toContain("游戏闯关");
    expect(errors).toEqual([]);
  });

  /* ---------- 课程域 ---------- */

  it("课程详情 game 视图（闯关小径：只露当前关 + 下一关剪影，序号本课内）", async () => {
    const w = await mountPage(CourseDetailView, "/course/l10", { view: "game" });
    // 顶栏标题显示本课英文名（课程详情顶栏不再显示中文 titleZh）
    expect(w.text()).toContain("Walking In The Jungle");
    // 全新进度：只露 1 关可点（song 学童谣）+ 1 格下一关剪影，其余关藏在雾里
    const rows = w.findAll(".lll-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].classes()).toContain("is-current");
    expect(rows[0].find("button").attributes("aria-label")).toContain("第1关");
    expect(rows[0].text()).toContain("学童谣");
    // 下一关是剪影：不是按钮、不露玩法名（学单词）与图标
    const ghost = rows[1];
    expect(ghost.classes()).toContain("trail-step--ghost");
    expect(ghost.find("button").exists()).toBe(false);
    expect(ghost.classes()).not.toContain("lll-row--chest");
    expect(ghost.text()).toContain("下一关");
    expect(ghost.text()).not.toContain("学单词");
    // 未露面的关只报数，不预先把入口/名字铺出来
    expect(w.find(".trail-more").text()).toContain("后面还有");
    expect(w.html()).not.toContain("第22关");
    // 卡片列表自持纵向滚动容器
    expect(w.find(".lll-scroll").exists()).toBe(true);
    expect(errors).toEqual([]);
  });

  it("闯关小径：过一关后当前关前移、走过的关可回放，下一关仍只露剪影", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useProgressStore();
    store.setGameStars("l13", "song", 3);
    const w = await mountPage(CourseDetailView, "/course/l13", { view: "game" }, pinia);
    const rows = w.findAll(".lll-row");
    // song 走过 → pop 当前（第2关）→ learn 剪影
    expect(rows).toHaveLength(3);
    expect(rows[0].classes()).toContain("is-done");
    expect(rows[0].text()).toContain("学童谣");
    expect(rows[0].find(".trail-check").exists()).toBe(true);
    expect(rows[1].classes()).toContain("is-current");
    expect(rows[1].text()).toContain("第 2 关");
    expect(rows[2].classes()).toContain("trail-step--ghost");
    expect(rows[2].find("button").exists()).toBe(false);
    // 走过的关可点回去再玩（回放走同一闯关路由）
    await rows[0].find("button").trigger("click");
    await flushPromises();
    const router = (w.vm as unknown as { $router: Router }).$router;
    expect(router.currentRoute.value.path).toBe("/course/l13/game/quest");
    expect(router.currentRoute.value.query.step).toBe("song");
    expect(errors).toEqual([]);
  });

  it("闯关小径：走到最后才露出奖励站宝箱，站牌编号按分站数不按关卡数", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useProgressStore();
    const play = lessonLevels(lessons.find((l) => l.id === "l16")!).filter((lv) => lv.actKey !== "chest");
    for (const lv of play) store.setGameStars("l16", lv.actKey, 3);
    const w = await mountPage(CourseDetailView, "/course/l16", { view: "game" }, pinia);
    await flushPromises();
    const chest = w.find(".lll-row--chest.is-current");
    expect(chest.exists()).toBe(true);
    expect(chest.find(".lll-btn").attributes("aria-label")).toBe("打开宝箱");
    expect(w.find(".lll-hint").text()).toContain("开宝箱");
    const sign = w.find('.trail-sign[data-kind="chest"]');
    expect(sign.exists()).toBe(true);
    expect(sign.text()).toContain("奖励站");
    const stationNo = levelChapters(play.map((lv) => ({ actKey: lv.actKey })), 3).length + 1;
    expect(sign.find(".trail-sign__badge").text()).toBe(String(stationNo));
    // 宝箱是当前关时不再有剪影/雾里提示
    expect(w.find(".trail-step--ghost").exists()).toBe(false);
    expect(w.find(".trail-more").exists()).toBe(false);
    expect(errors).toEqual([]);
  });

  it("学习页顶部不再放简介入口（内容都在课程详情页）", async () => {
    const w = await mountPage(CourseDetailView, "/course/l13", { view: "game" });
    expect(w.find(".intro").exists()).toBe(false);
    expect(w.text()).not.toContain("课程简介");
    // 闯关小径从第一关开始：当前关 + 下一关剪影
    const rows = w.findAll(".lll-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].text()).toContain("学童谣");
    expect(rows[0].classes()).toContain("is-current");
    expect(errors).toEqual([]);
  });

  it("课程详情页：进度 + 开始学习（课程卡片的落地页）", async () => {
    const w = await mountPage(CourseAboutView, "/course/l13/about");
    expect(w.text()).toContain("课程详情");
    expect(w.find(".progress-card").text()).toContain("已完成 0/11 关");
    expect(w.find(".cta").text()).toContain("开始学习");
    await w.find(".cta").trigger("click");
    await flushPromises();
    const router = (w.vm as unknown as { $router: Router }).$router;
    expect(router.currentRoute.value.path).toBe("/course/l13");
    expect(errors).toEqual([]);
  });

  it("课程详情页：错过的词进“需要加强”区，练过一关后主按钮变“继续学习”", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useProgressStore();
    store.recordWord("l13", "gorilla", { seen: 1, wrong: 1 });
    store.setGameStars("l13", "song", 1);
    const w = await mountPage(CourseAboutView, "/course/l13/about", {}, pinia);
    const weak = w.find(".weak-list");
    expect(weak.exists()).toBe(true);
    expect(weak.text()).toContain("gorilla");
    expect(weak.text()).toContain("错过 1 次");
    expect(w.find(".progress-card").text()).toContain("已完成 1/11 关");
    expect(w.find(".cta").text()).toContain("继续学习");
    expect(errors).toEqual([]);
  });

  it("课程介绍页：绘本故事 + 词卡 + 拓展词汇与句子", async () => {
    const w = await mountPage(CourseAboutView, "/course/l13/about");
    expect(w.text()).toContain("绘本故事");
    expect(w.text()).toContain("重点词汇");
    expect(w.text()).toContain("gorilla");
    expect(w.text()).toContain("拓展词汇");
    expect(w.text()).toContain("Good night, zoo.");
    // 8 个词各一张词卡（图 + 英 + 中）；"重点词汇：…"那段由词卡承担，不重复渲染
    expect(w.findAll(".word")).toHaveLength(8);
    expect(w.text()).not.toContain("重点词汇：");
    expect(errors).toEqual([]);
  });

  it("课程详情 menu 视图（玩法瓷片，顺序 = activityKeys：song 打头）", async () => {
    const w = await mountPage(CourseDetailView, "/course/l4", { view: "menu" });
    const tiles = w.findAll(".tile").map((t) => t.text());
    expect(tiles[0]).toContain("学童谣");
    // 2026-12-09 起 song 之后先插游戏关「戳泡泡」，再进正课
    expect(tiles[1]).toContain("戳泡泡");
    expect(tiles[2]).toContain("学单词");
    expect(tiles[3]).toContain("听音选图");
    expect(w.text()).not.toContain("闯关挑战");
    // 离线包下载入口已收进家长中心设置，不再出现在课程详情页
    expect(w.text()).not.toContain("下载本课离线包");
    expect(w.find(".dl-bar").exists()).toBe(false);
  });

  it("关卡世界：l16 有「今日冒险」金键进 puzzle?adventure=1；l4 无金键仍有关卡", async () => {
    const router: Router = createRouter({ history: createMemoryHistory(), routes: appRoutes });
    await router.push("/course/l16");
    await router.isReady();
    const w16 = mount(CourseDetailView, { global: { plugins: [createPinia(), router] } });
    await flushPromises();
    expect(w16.find(".lll-adv").exists()).toBe(true);
    expect(w16.find(".lll-adv").text()).toContain("今日冒险");
    expect(w16.findAll(".lll-row").length).toBeGreaterThan(0);
    await w16.find(".lll-adv").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/course/l16/puzzle");
    expect(router.currentRoute.value.query.adventure).toBe("1");
    expect(lessons.find((l) => l.id === "l16")?.games?.includes("cannon")).toBe(true);

    const w4 = await mountPage(CourseDetailView, "/course/l4");
    await flushPromises();
    expect(w4.find(".lll-adv").exists()).toBe(false);
    expect(w4.findAll(".lll-row").length).toBeGreaterThan(0);
    expect(lessons.find((l) => l.id === "l4")?.games?.includes("cannon") ?? false).toBe(false);
    expect(errors).toEqual([]);
  });

  it("闯关玩法页（quest 薄壳 → LessonView，闯关身份由路由名识别）", async () => {
    const w = await mountPage(QuestView, "/course/l4/game/quest", { step: "learn" });
    await flushPromises();
    expect(w.find(".lesson").exists()).toBe(true);
    expect(errors).toEqual([]);
  });

  it("玩法直达子路径 /course/:id/:stage 能渲染（#/course/l4/learn）", async () => {
    const w = await mountPage(LessonView, "/course/l4/learn");
    // 子路径直达应直接进入看图学词（而不是菜单）
    expect(w.text()).toContain("点图片听发音");
    expect(errors).toEqual([]);
  });

  /* ---------- 我的域（宝箱 /me/treasure 为一级页） ---------- */

  it("宝箱：孩子层先看到宝贝入口（收藏册/学习日历）+ 贝壳 + 英雄图鉴，家长区默认收起", async () => {
    const w = await mountPage(TreasureView, "/me/treasure");
    expect(w.text()).toContain("宝箱");
    expect(w.text()).toContain("我的收藏册");
    expect(w.text()).toContain("学习日历");
    expect(w.text()).toContain("贝壳");
    expect(w.text()).toContain("英雄图鉴");
    // 家长速览/家长中心/主题开关收进家长角，不占孩子首屏
    expect(w.find(".glance").exists()).toBe(false);
    expect(w.text()).not.toContain("家长中心");
    expect(w.text()).not.toContain("夜间模式");
    expect(w.find(".parent-entry").exists()).toBe(true);
    // 点入口先弹算术门（未解锁不直接展开）
    await w.find(".parent-entry").trigger("click");
    expect(w.find(".gate-card").exists()).toBe(true);
    expect(w.find(".glance").exists()).toBe(false);
    expect(errors).toEqual([]);
  });

  it("宝箱 · 家长门解锁后展开家长角：速览条/家长中心/夜间模式/乐乐鸟语音导览开关", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    useAuthStore().unlockParent();
    const w = await mountPage(TreasureView, "/me/treasure", {}, pinia);
    expect(w.find(".glance").text()).toContain("今天");
    expect(w.find(".glance").text()).toContain("本周");
    expect(w.text()).toContain("家长中心");
    expect(w.text()).toContain("夜间模式");
    expect(w.text()).toContain("乐乐鸟语音导览");
    // 导览静音开关（shadcn Switch / role=switch）：默认开（aria-checked=true），点一下关掉并持久化
    const sw = w.find(".switch-root");
    expect(sw.exists()).toBe(true);
    expect(sw.attributes("role")).toBe("switch");
    expect(sw.attributes("aria-checked")).toBe("true");
    await sw.trigger("click");
    expect(sw.attributes("aria-checked")).toBe("false");
    expect(localStorage.getItem("kids-english-guide-muted-v1")).toBe("1");
    await sw.trigger("click");
    expect(sw.attributes("aria-checked")).toBe("true");
    // 专属页：分数/目标明细仍在学习报告，宝箱不复述
    expect(w.text()).not.toContain("目标：复习");
    expect(errors).toEqual([]);
  });

  it("宝箱：收藏册入口 → /me/collection", async () => {
    const w = await mountPage(TreasureView, "/me/treasure");
    const entry = w.findAll(".vault-card").find((c) => c.text().includes("我的收藏册"));
    expect(entry).toBeTruthy();
    await entry!.trigger("click");
    const router = (w.vm as unknown as { $router: Router }).$router;
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/me/collection"));
    expect(errors).toEqual([]);
  });

  it("学习日历（已合并原连击日历）", async () => {
    const w = await mountPage(CalendarView, "/me/calendar");
    // 合并后一页同时承载：连击口径 + 本月学习汇总 + 月网格
    expect(w.text()).toContain("天连击");
    expect(w.text()).toContain("本月打卡");
    expect(w.text()).toContain("本月学习");
    expect(errors).toEqual([]);
  });

  it("家长报告", async () => {
    const w = await mountPage(ReportView, "/me/report");
    expect(w.text()).toContain("掌握度趋势");
    expect(w.text()).toContain("英雄图鉴");
    expect(errors).toEqual([]);
  });

  it("宝藏罐（英雄图鉴）", async () => {
    const w = await mountPage(TreasureView, "/me/treasure");
    expect(w.text()).toContain("英雄图鉴");
    expect(w.text()).toContain("迪迦");
    expect(errors).toEqual([]);
  });

  it("角色详情页（宝藏库奥特曼）", async () => {
    const w = await mountPage(HeroDetailView, "/me/treasure/hero/tiga");
    expect(w.text()).toContain("迪迦");
    expect(w.text()).toContain("介绍");
    expect(w.text()).toContain("招牌技能");
    expect(errors).toEqual([]);
  });

  it("到期复习", async () => {
    const w = await mountPage(ReviewView, "/course/review");
    expect(w.text()).toContain("到期复习");
    expect(errors).toEqual([]);
  });

  /* ---------- 变体行为（数据驱动的玩法变体，回归锁） ---------- */

  it("l11 词群入口化：学单词·颜色直达锁群，无页内切换器；?group=animals 直达动物组", async () => {
    // 词群入口化后（2026-10-25）：learn 在菜单/地图拆成 学单词·颜色 / 学单词·动物，
    // 玩法内不再有 Colors/Animals 切换器——词群由 URL 锁死（?group= 或闯关 step 复合键）。
    const w = await mountPage(LessonView, "/course/l11/learn");
    await flushPromises();
    expect(w.findAll(".group-switch__btn").length).toBe(0);
    // 无 ?group= 时默认第一组（l11：colors），只有颜色词
    const words = () => w.findAll(".word-card .word").map((e) => e.text());
    expect(words()).toContain("brown");
    expect(words()).not.toContain("bear");
    // 动物组直达：?group=animals 锁群，只出动物词
    const w2 = await mountPage(LessonView, "/course/l11/learn", { group: "animals" });
    await flushPromises();
    const words2 = () => w2.findAll(".word-card .word").map((e) => e.text());
    expect(words2()).toContain("bear");
    expect(words2()).not.toContain("brown");
  });

  it("l11 学童谣仍按词群切歌（song 保留页内切换）：默认第一轨 Brown Bear（Animals），可切 Colors", async () => {
    const w = await mountPage(LessonView, "/course/l11/song");
    await flushPromises();
    const chipText = () => w.findAll(".words-strip .chip").map((c) => c.text()).join(" ");
    // 默认跟第一轨的词群（Brown Bear 动物歌）——课程主打歌不该藏在切换后面
    expect(chipText()).toContain("bear");
    expect(chipText()).not.toContain("brown");
    // 切到 Colors：换成颜色歌的颜色词
    await w.findAll(".group-switch__btn").find((b) => b.text().includes("Colors"))!.trigger("click");
    await flushPromises();
    expect(chipText()).toContain("brown");
    expect(chipText()).not.toContain("bear");
  });

  it("学童谣的领星入口是真按钮（曾因 SongView 丢 BaseButton 导入渲染成 <basebutton>，点了没反应）", async () => {
    const w = await mountPage(LessonView, "/course/l11/song");
    await flushPromises();
    const finish = w.find(".finish");
    expect(finish.exists()).toBe(true);
    expect(finish.element.tagName).toBe("BUTTON"); // 解析失败的组件会渲染成 <basebutton>
    expect(finish.text()).toContain("星星");
  });

  /* ---------- 全课 × 全玩法：加课的机器验收 ----------
   * 加新课（含其全部变体数据）后，这里自动长出该课 × 其全部玩法的挂载用例；
   * 哪课哪个玩法白屏，用例名直接点名。这是「标准新课 = 组件零改动」的验收线。 */
  for (const lesson of lessons) {
    for (const key of activityKeys(lesson)) {
      it(`${lesson.id}（${lesson.titleZh}）· ${key} 渲染冒烟`, async () => {
        // 词群入口化：key 可能是复合键（learn:colors）——路由段用裸玩法，
        // 词群经 ?group= 锁（与 open() 的 URL 拼装同构）
        const { act, group } = splitActKey(key);
        const seg = STAGE_PATH[act] ?? act;
        const w = await mountPage(
          LessonView,
          `/course/${lesson.id}/${seg}`,
          group ? { group } : undefined
        );
        await flushPromises();
        expect(w.find(".lesson").exists()).toBe(true);
        expect(errors).toEqual([]);
      });
    }
  }
});
