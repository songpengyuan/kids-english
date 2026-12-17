// @vitest-environment jsdom
/**
 * 底部导航 · 两把玩具钥匙（Kid-First UI · P1）回归测试。
 *
 * 锁住的语义：
 *  1. **只有两把钥匙**：学习（/course）与听歌（/listen），旧「小家/我的」文字 tab 取消
 *     （宝箱入口在首页左上角，家长入口在首页右上角小门）。
 *  2. **听歌键永远是入口**：任何播放状态下点它都导航 /listen，绝不做播放控制；
 *     正在播只在图标右下角叠三颗跳动的声波徽章（状态显示，不是键）。
 *     真实事故（2026-10-17）：中间位曾被写成"有歌就换成播放键"，那颗键的 @click.stop
 *     盖住命中区，孩子从别的 tab 点中间只能暂停、回不去磨耳朵。
 *  3. 两把钥匙都是 <button>（role=tab），选中态 on + aria-selected + 顶部指示灯。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createRouter, createMemoryHistory, type Router } from "vue-router";
import { defineComponent } from "vue";
import BottomNav from "../BottomNav.vue";
import { usePlayerStore } from "../../../stores/player";

const Blank = defineComponent({ template: "<div />" });

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/course", name: "learn", component: Blank },
      { path: "/listen", name: "listen", component: Blank },
      { path: "/me/treasure", name: "treasure", component: Blank },
    ],
  });
}

/** 听歌键（第 2 个 tab）——两把钥匙结构完全一致，都是 <button class="bn-tab"> */
function listenTab(w: ReturnType<typeof mount>) {
  return w.findAll(".bn-tab")[1];
}
/** 学习键（第 1 个 tab） */
function learnTab(w: ReturnType<typeof mount>) {
  return w.findAll(".bn-tab")[0];
}

describe("BottomNav · 听歌键永远是入口，图标只表达状态", () => {
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    setActivePinia(createPinia());
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    router = makeRouter();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("没在播：听歌键是拟物耳机入口，点和图标都能导航到 /listen", async () => {
    await router.push("/course");
    await router.isReady();

    const w = mount(BottomNav, { global: { plugins: [router] } });
    expect(listenTab(w).find(".bn-img").attributes("src")).toContain("/nav/listen.webp");
    expect(w.find(".bn-eq").exists()).toBe(false);

    // 点的是格子里**看得见的那块图标**：手指不会精确区分图标与空白
    await listenTab(w).find(".bn-zone > *").trigger("click");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/listen"));
  });

  it("正在播 + 在别的页：图标换成声波条，点它只导航、绝不暂停", async () => {
    const player = usePlayerStore();
    player.playSong(0);
    await router.push("/course");
    await router.isReady();

    const w = mount(BottomNav, { global: { plugins: [router] } });
    expect(player.playing).toBe(true);

    // 状态显示：耳机图标保留，右下角叠三根声波徽章（不再是"长着暂停脸的键"）
    expect(w.find(".bn-eq").exists()).toBe(true);
    expect(listenTab(w).find(".bn-img").exists()).toBe(true);
    expect(w.find(".bn-play").exists()).toBe(false);
    expect(listenTab(w).attributes("aria-label")).toBe("听歌（正在播放）");

    await listenTab(w).find(".bn-zone > *").trigger("click");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/listen"));

    // 关键回归点：旧版这一步会被那颗 @click.stop 的键吃掉 → 只暂停、不导航
    expect(player.playing).toBe(true); // 导航不动播放状态（跨 tab 续播）
  });

  it("悬浮播放小圆钮不复活（2026-11-08 移除：浮在内容上被误触成暂停）", async () => {
    const player = usePlayerStore();
    player.playSong(0);
    await router.push("/course");
    await router.isReady();
    const w = mount(BottomNav, { global: { plugins: [router] } });
    // 暂停职责已由「听歌页 transport」+「锁屏 MediaSession」接管
    expect(w.find(".play-chip").exists()).toBe(false);
    expect(player.playing).toBe(true);
  });

  it("站在听歌页 + 正在播：听歌键也不做播放控制（点它不会暂停）", async () => {
    const player = usePlayerStore();
    player.playSong(0);
    await router.push("/listen");
    await router.isReady();

    const w = mount(BottomNav, { global: { plugins: [router] } });
    expect(w.find(".bn-eq").exists()).toBe(true);

    await listenTab(w).trigger("click");
    expect(player.playing).toBe(true); // 不是播放键，点了不该有副作用
    expect(router.currentRoute.value.path).toBe("/listen"); // 也不跳走
  });

  it("听歌页没有选曲时：听歌键是拟物耳机入口，点击不报错也不跳走", async () => {
    await router.push("/listen");
    await router.isReady();

    const w = mount(BottomNav, { global: { plugins: [router] } });
    expect(listenTab(w).find(".bn-img").exists()).toBe(true);

    await listenTab(w).trigger("click");
    expect(router.currentRoute.value.path).toBe("/listen");
  });
});

describe("BottomNav · 两把玩具钥匙（Kid-First P1）", () => {
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    setActivePinia(createPinia());
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    router = makeRouter();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("只有两把钥匙：学习 / 听歌，不再有「小家 / 我的」文字 tab", async () => {
    await router.push("/course");
    await router.isReady();
    const w = mount(BottomNav, { global: { plugins: [router] } });
    const tabs = w.findAll(".bn-tab");
    expect(tabs).toHaveLength(2);
    expect(tabs.map((t) => t.find(".bn-cap").text())).toEqual(["学习", "听歌"]);
    expect(w.text()).not.toContain("小家");
    expect(w.text()).not.toContain("乐园");
    expect(w.find(".bn-tab[aria-label='我的']").exists()).toBe(false);
  });

  it("两把钥匙都是 <button>（role=tab），含拟物图标与指示灯", async () => {
    const player = usePlayerStore();
    player.playSong(0);
    await router.push("/listen");
    await router.isReady();

    const w = mount(BottomNav, { global: { plugins: [router] } });
    for (const tab of w.findAll(".bn-tab")) {
      expect(tab.element.tagName.toLowerCase()).toBe("button");
      expect(tab.attributes("role")).toBe("tab");
      expect(tab.find(".bn-img").exists()).toBe(true);
      expect(tab.find(".bn-lamp").exists()).toBe(true);
    }
    expect(w.findAll(".bn-lamp")).toHaveLength(2);
  });

  it("学习键：从听歌页点它导航回 /course", async () => {
    await router.push("/listen");
    await router.isReady();
    const w = mount(BottomNav, { global: { plugins: [router] } });
    await learnTab(w).trigger("click");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/course"));
  });

  it("选中态：当前页对应的钥匙亮灯（on + aria-selected + 灯色）", async () => {
    await router.push("/course");
    await router.isReady();
    const w = mount(BottomNav, { global: { plugins: [router] } });
    const tabs = w.findAll(".bn-tab");
    expect(tabs[0].classes()).toContain("on");
    expect(tabs[0].attributes("aria-selected")).toBe("true");
    expect(tabs[1].classes()).not.toContain("on");
    expect(tabs[1].attributes("aria-selected")).toBe("false");
  });
});
