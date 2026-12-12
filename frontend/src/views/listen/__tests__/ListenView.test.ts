// @vitest-environment jsdom
/**
 * 磨耳朵课程播放页（ListenView）：
 *  - 首页只按课程列，不再有「歌曲 / 视频 / 词句」三个顶层 tab
 *  - 点课 → 默认歌曲模式；顶部课程标题三模式共用
 *  - 页内切换歌曲 / 视频 / 词句，切换不换课
 *  - 歌曲模式 transport 三键 + 循环胶囊 + 歌词行；课程内队列不串课
 *  - 词句 / 视频播放器以 embedded 形态接入，不再各自铺浮层头
 *
 * 播放状态由 player store 驱动（openLyrics 真实调用，audio 的 play/pause 打桩）。
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { createRouter, createMemoryHistory } from "vue-router";
import { mount, flushPromises } from "@vue/test-utils";
import ListenView from "../ListenView.vue";
import VideoPlayer from "../../../components/listen/VideoPlayer.vue";
import LessonClipPlayer from "../../../components/listen/LessonClipPlayer.vue";
import { usePlayerStore } from "../../../stores/player";
import { lessons } from "../../../data/lessons";

vi.hoisted(() => {
  const w = globalThis as unknown as Record<string, unknown>;
  w.matchMedia =
    w.matchMedia ||
    ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
  // 模块级 new Audio() 的播放/暂停
  Object.defineProperty(window.HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
  Object.defineProperty(window.HTMLMediaElement.prototype, "pause", {
    configurable: true,
    value: vi.fn(),
  });
});

vi.mock("../../../services/haptics", () => ({ hapticTap: vi.fn() }));
vi.mock("../../../services/speech", () => ({ speak: vi.fn(), speakText: vi.fn(), speakZh: vi.fn() }));

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }],
  });
}

async function mountListen() {
  const router = makeRouter();
  await router.push("/listen");
  await router.isReady();
  const w = mount(ListenView, { global: { plugins: [createPinia(), router] } });
  await flushPromises();
  return w;
}

/** 点第一张课程卡进播放页（默认歌曲） */
async function openPlayer(w: Awaited<ReturnType<typeof mountListen>>) {
  await w.findAll(".course-row")[0].trigger("click");
  await flushPromises();
}

async function switchMode(w: Awaited<ReturnType<typeof mountListen>>, label: string) {
  const btn = w.findAll(".seg-btn").find((b) => b.text() === label);
  expect(btn).toBeTruthy();
  await btn!.trigger("click");
  await flushPromises();
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("ListenView · 课程首页", () => {
  it("只按课程列，没有歌曲/视频/词句的顶层 tab", async () => {
    const w = await mountListen();
    expect(w.findAll(".course-row").length).toBeGreaterThanOrEqual(7);
    expect(w.find(".type-tabs").exists()).toBe(false);
    expect(w.find(".seg-btn").exists()).toBe(false);
    expect(w.text()).toContain("今天听了");
    expect(w.text()).toContain("I Am the Music Man");
  });

  it("课程行同时提示歌曲 / 视频 / 单词 / 亲子口语，但都不是导航", async () => {
    const w = await mountListen();
    const first = w.findAll(".course-row")[0];
    expect(first.text()).toContain("歌曲");
    expect(first.text()).toContain("视频");
    expect(first.text()).toContain("词");
    expect(first.text()).toContain("句");
    expect(first.find(".course-play").exists()).toBe(true);
  });

  it("儿歌歌单：4 首纯听歌单列在课程之后，不属于任何课时", async () => {
    const w = await mountListen();
    expect(w.text()).toContain("儿歌歌单");
    const extraRows = w.findAll(".extra-row");
    expect(extraRows.length).toBe(4);
    expect(extraRows[0].text()).toContain("Five Little Monkeys");
    expect(extraRows.map((r) => r.text()).join("|")).toContain("纯听");
  });

  it("点纯听儿歌进播放页：页头是歌名，没有「去这一课」和视频/词句分段", async () => {
    const w = await mountListen();
    await w.findAll(".extra-row")[0].trigger("click");
    await flushPromises();
    expect(w.find(".player").exists()).toBe(true);
    expect(w.find(".lp-title").text()).toBe("Five Little Monkeys");
    expect(w.find(".lp-sub").text()).toContain("儿歌歌单");
    // 纯听没有课时：不显示「去这一课」，也没有视频/词句切换
    expect(w.find('[aria-label="去这一课"]').exists()).toBe(false);
    expect(w.find(".lp-tabs").exists()).toBe(false);
    // 歌单 4 首 → 播放列表入口在（点开是整张歌单）
    expect(w.find('[aria-label="打开播放列表"]').exists()).toBe(true);
    // 首页列表必须整块收起：只判断 activeLesson 会让它在播放页底下透出来
    expect(w.findAll(".course-row").length).toBe(0);
    expect(w.text()).not.toContain("儿歌歌单 · 纯听");
  });
});

describe("ListenView · 课程播放页", () => {
  it("点课默认进入歌曲模式：共用课程标题 + 三个页内模式", async () => {
    const w = await mountListen();
    await openPlayer(w);
    expect(w.find(".player").exists()).toBe(true);
    expect(w.find(".lp-title").text()).toBe("I Am the Music Man");
    expect(w.findAll(".seg-btn").map((b) => b.text())).toEqual(["歌曲", "视频", "词句"]);
    expect(w.find(".seg-btn.on").text()).toBe("歌曲");
    expect(w.find(".pl-transport").exists()).toBe(true);
    expect(w.findAll(".pl-line").length).toBeGreaterThan(5);
    expect(w.find(".pl-progress").exists()).toBe(true);
  });

  it("页内切到词句：共用标题不变，词句播放器不再带自己的浮层头", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await switchMode(w, "词句");
    expect(w.find(".lp-title").text()).toBe("I Am the Music Man");
    expect(w.find(".clip-player").exists()).toBe(true);
    expect(w.find(".clip-player--embedded").exists()).toBe(true);
    expect(w.find(".cp-bar").exists()).toBe(false);
    expect(w.find(".cp-kind").text()).toBe("单词");
    expect(w.find(".pl-transport").exists()).toBe(false);
  });

  it("切回歌曲模式：恢复歌曲控制与歌词，仍停在同一课", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await switchMode(w, "词句");
    await switchMode(w, "歌曲");
    expect(w.find(".lp-title").text()).toBe("I Am the Music Man");
    expect(w.find(".pl-transport").exists()).toBe(true);
    expect(w.find(".clip-player").exists()).toBe(false);
    expect(w.find(".seg-btn.on").text()).toBe("歌曲");
  });

  it("页内切到视频：视频以 embedded 形态占内容区，没有独立关闭键", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await switchMode(w, "视频");
    expect(w.find(".lp-title").text()).toBe("I Am the Music Man");
    expect(w.find(".vp--embedded").exists()).toBe(true);
    expect(w.find(".vp-close").exists()).toBe(false);
    expect(w.find(".pl-transport").exists()).toBe(false);
  });

  it("默认放本课的 video 列表，另把全站视频池传进去给「全部课程循环」用", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await switchMode(w, "视频");
    const vp = w.findComponent(VideoPlayer);
    const videos = (vp.props("videos") ?? []) as Array<{ id: string }>;
    expect(videos.length).toBeGreaterThan(0);
    // 默认口径不变：本课列表每一条都属于当前课（l11 是主曲 + Colors Song 两条）
    const lid = videos[0].id.replace(/-t\d+$/, "");
    expect(videos.every((v) => v.id.replace(/-t\d+$/, "") === lid)).toBe(true);
    // 池子是全站的：跨了不止一门课（只有用户显式切到「全部课程循环」才会用到）
    const pool = (vp.props("pool") ?? []) as Array<{ id: string }>;
    expect(new Set(pool.map((v) => v.id.replace(/-t\d+$/, ""))).size).toBeGreaterThan(1);
  });

  it("循环胶囊仍是列表循环 → 单曲循环 → 随机 → 列表循环", async () => {
    const w = await mountListen();
    await openPlayer(w);
    const label = () => w.find(".pl-mode-label").text();
    expect(label()).toBe("列表循环");
    await w.find(".pl-mode").trigger("click");
    expect(label()).toBe("单曲循环");
    await w.find(".pl-mode").trigger("click");
    expect(label()).toBe("随机");
    await w.find(".pl-mode").trigger("click");
    expect(label()).toBe("列表循环");
  });

  it("主键播放/暂停切换（aria-label 跟随）", async () => {
    const w = await mountListen();
    await openPlayer(w);
    const main = w.find(".pl-main");
    expect(main.attributes("aria-label")).toBe("暂停");
    await main.trigger("click");
    expect(w.find(".pl-main").attributes("aria-label")).toBe("播放");
    await main.trigger("click");
    expect(w.find(".pl-main").attributes("aria-label")).toBe("暂停");
  });

  it("收起（左上圆键）回课程列表", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await w.find('button[aria-label="收起播放页"]').trigger("click");
    await flushPromises();
    expect(w.find(".player").exists()).toBe(false);
    expect(w.findAll(".course-row").length).toBeGreaterThan(0);
  });

  it("去这一课：直达当前歌所属课程详情", async () => {
    const w = await mountListen();
    await openPlayer(w);
    const lessonBtn = w.find('.lp-head-actions button[aria-label="去这一课"]');
    expect(lessonBtn.exists()).toBe(true);
    await lessonBtn.trigger("click");
    await flushPromises();
    type RouteProbe = { currentRoute: { value: { path: string } } };
    const vm = w.vm as unknown as { $: { appContext: { config: { globalProperties: { $router: RouteProbe } } } } };
    expect(vm.$.appContext.config.globalProperties.$router.currentRoute.value.path).toBe("/course/l5");
  });
});

describe("ListenView · 词句内容", () => {
  it("亲子口语句子也带图：l5 第 8 句 What can you play? 用音符拟物图", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await switchMode(w, "词句");
    for (let i = 0; i < 7; i++) {
      await w.find('button[aria-label="下一句"]').trigger("click");
    }
    // 2026-12-12 默认范围是「本课」：计数器只算这一课（词+句），不再显示全站流的总数
    const l5 = lessons.find((l) => l.id === "l5")!;
    expect(w.find(".cp-kind-count").text()).toBe(`8 / ${l5.words.length + l5.phrases.length}`);
    expect(w.find(".cp-kind").text()).toBe("亲子口语");
    expect(w.find(".cp-visual").exists()).toBe(true);
    expect(w.find(".cp-img").attributes("src")).toContain("/phrases/play.webp");
  });

  it("词句循环方式仍可切换：列表循环 → 单句循环 → 随机 → 列表循环", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await switchMode(w, "词句");
    const label = () => w.find(".cp-mode span").text();
    expect(label()).toBe("列表循环");
    await w.find(".cp-mode").trigger("click");
    expect(label()).toBe("单句循环");
    await w.find(".cp-mode").trigger("click");
    expect(label()).toBe("随机播放");
    await w.find(".cp-mode").trigger("click");
    expect(label()).toBe("列表循环");
  });
});

describe("ListenView · 循环范围（本课 / 全部课）", () => {
  it("页头有范围开关，默认本课；点一下变全部课并记住", async () => {
    const w = await mountListen();
    await openPlayer(w);
    const pill = () => w.find(".pl-scope");
    expect(pill().exists()).toBe(true);
    expect(pill().text()).toContain("本课");
    expect(pill().classes()).not.toContain("on");
    await pill().trigger("click");
    await flushPromises();
    expect(pill().text()).toContain("全部课");
    expect(pill().classes()).toContain("on");
    expect(localStorage.getItem("kc-listen-scope")).toBe("all");
  });

  it("范围开关三种形态都在（歌曲/视频/词句共用页头那一个）", async () => {
    const w = await mountListen();
    await openPlayer(w);
    expect(w.find(".pl-scope").exists()).toBe(true);
    await switchMode(w, "视频");
    expect(w.find(".pl-scope").exists()).toBe(true);
    await switchMode(w, "词句");
    expect(w.find(".pl-scope").exists()).toBe(true);
  });

  it("全部课：视频播放器拿到的 scope=all、词句池换成全部课", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await w.find(".pl-scope").trigger("click");
    await flushPromises();

    await switchMode(w, "视频");
    expect(w.findComponent(VideoPlayer).props("scope")).toBe("all");

    await switchMode(w, "词句");
    const pool = w.findComponent(LessonClipPlayer).props("lessons") as typeof lessons;
    // 池子不再只有本课：计数器分母 = 池子里所有课的词+句
    expect(pool.length).toBeGreaterThan(1);
    const sum = pool.reduce((n, l) => n + l.words.length + l.phrases.length, 0);
    expect(w.find(".cp-kind-count").text()).toBe(`1 / ${sum}`);
  });

  it("本课：词句池只有这一课，切到全部课后池子变大、计数器跟着换分母", async () => {
    const w = await mountListen();
    await openPlayer(w);
    await switchMode(w, "词句");
    const only = w.findComponent(LessonClipPlayer).props("lessons") as typeof lessons;
    expect(only.length).toBe(1);
    const one = only[0].words.length + only[0].phrases.length;
    expect(w.find(".cp-kind-count").text()).toBe(`1 / ${one}`);

    await w.find(".pl-scope").trigger("click");
    await flushPromises();
    const all = w.findComponent(LessonClipPlayer).props("lessons") as typeof lessons;
    expect(all.length).toBeGreaterThan(1);
    const sum = all.reduce((n, l) => n + l.words.length + l.phrases.length, 0);
    expect(sum).toBeGreaterThan(one);
    expect(w.find(".cp-kind-count").text()).toBe(`1 / ${sum}`);
  });

  it("范围=全部课时，歌曲队列换成全站课程歌（纯听儿歌不掺进来）", async () => {
    const w = await mountListen();
    await openPlayer(w);
    const player = usePlayerStore();
    const spy = vi.spyOn(player, "setQueue");
    await w.find(".pl-scope").trigger("click");
    await flushPromises();

    expect(spy).toHaveBeenCalled();
    const q = spy.mock.calls.at(-1)![0];
    expect(q.length).toBeGreaterThan(1);
    // 覆盖不止一节课，且每条都能反查到课时（纯听儿歌 id 不是课时 id，不在这条队列里）
    const lessonIds = new Set(q.map((i) => player.SONG_LIST[i].id.replace(/-t\d+$/, "")));
    expect(lessonIds.size).toBeGreaterThan(1);
    expect([...lessonIds].every((id) => lessons.some((l) => l.id === id))).toBe(true);
    expect(q.every((i) => lessons.some((l) => l.id === player.SONG_LIST[i].id.replace(/-t\d+$/, "")))).toBe(true);
  });

  it("纯听儿歌没有课时，不显示范围开关", async () => {
    const w = await mountListen();
    await w.findAll(".extra-row")[0].trigger("click");
    await flushPromises();
    expect(w.find(".player").exists()).toBe(true);
    expect(w.find(".pl-scope").exists()).toBe(false);
  });
});

describe("ListenView · 从其他 tab 回来", () => {
  it("有加载过的歌时直接落到课程播放页", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    usePlayerStore().playSong(0);
    const router = makeRouter();
    await router.push("/listen");
    await router.isReady();
    const w = mount(ListenView, { global: { plugins: [pinia, router] } });
    await flushPromises();
    expect(w.find(".player").exists()).toBe(true);
    expect(w.find(".course-row").exists()).toBe(false);
  });
});
