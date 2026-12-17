// @vitest-environment jsdom
/**
 * VideoPlayer（通用视频播放器）行为测试。
 * 核心契约（2026-11-12 交互重做；11-13 补缓冲/失败兜底与收编位）：
 * - 待播态只有封面 + 播放键，**不渲染进度条/控制栏**；
 * - 开播后控制条**常驻**（含进度条）——不自动淡出，孩子永远找得到"停一下"；
 * - 点画面 = 暂停/继续（孩子最直观的停一下）；
 * - 缓冲给转圈（waiting 驱动）、加载失败给大重试键（不黑屏装死）；
 * - 循环模式/播放速度/画中画收在「设置」浮层，多片时循环选项常显（不再有随机档）；
 * - 音量：静音 + 0~100 滑块（持久化、拖到 0 按静音呈现、取消静音回到有声）；
 * - 全屏：图标随进出切换、进入锁横屏/退出解锁；键盘快捷键（空格/←→/↑↓/M/F/Esc）；
 * - 已缓冲进度（--b）写进进度条；浮层开着时点画面第一下只收浮层不暂停；
 * - ended 在循环继续之前 emit；listen=false 不计磨耳朵时长；cover 覆盖位挂了回退 emoji。
 * jsdom 的 <video> 不真播放：事件用 dispatchEvent 模拟，play/pause 用 spy 观察。
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia } from "pinia";
import VideoPlayer from "../VideoPlayer.vue";
import { useProgressStore } from "../../../stores/progress";

/** 全站视频池（磨耳朵把各课视频按课序展平后传进来） */
const POOL = [
  { id: "a", title: "Song A", titleZh: "歌A", src: "/lessons/l4/a.mp4", emoji: "🐻", tone: "orange" },
  { id: "b", title: "Song B", titleZh: "歌B", src: "/lessons/l5/b.mp4", emoji: "🎺", tone: "gold" },
  { id: "c", title: "Song C", titleZh: "歌C", src: "/lessons/l6/c.mp4", emoji: "🐟", tone: "green" },
];

const VIDEOS = [
  { id: "a", title: "Song A", titleZh: "歌A", src: "/lessons/l4/a.mp4", emoji: "🐻", tone: "orange" },
  { id: "b", title: "Song B", titleZh: "歌B", src: "/lessons/l5/b.mp4", emoji: "🎺", tone: "gold" },
];

function mountPlayer(startIndex = 0) {
  return mount(VideoPlayer, {
    props: { videos: VIDEOS, startIndex },
    global: { plugins: [createPinia()] },
    attachTo: document.body,
  });
}

function videoOf(w: ReturnType<typeof mountPlayer>) {
  return w.find("video").element as HTMLVideoElement;
}

/** 模拟真实播放：paused 置 false 再派发 play 事件 */
function fakePlaying(v: HTMLVideoElement) {
  Object.defineProperty(v, "paused", { value: false, configurable: true });
  v.dispatchEvent(new Event("play"));
}

/** 「设置」浮层触发键（速度 / 循环 / 画中画都收在里面） */
function settingsBtnOf(w: ReturnType<typeof mountPlayer>) {
  return w.find('button[aria-label^="播放设置"]');
}
async function openSettings(w: ReturnType<typeof mountPlayer>) {
  await settingsBtnOf(w).trigger("click");
  // reka PopoverContent 的 Modal/NonModal 是 defineAsyncComponent：浮层要等一个微任务才落 DOM
  await flushPromises();
  await w.vm.$nextTick();
}
/** 浮层里的选项胶囊（按文案找） */
function optOf(w: ReturnType<typeof mountPlayer>, label: string) {
  return w.findAll(".vp-opt").find((b) => b.text() === label);
}
function loopOptsOf(w: ReturnType<typeof mountPlayer>) {
  return w.findAll('.vp-opts[aria-label="循环模式"] .vp-opt');
}
function isPressed(w: ReturnType<typeof mountPlayer>, label: string): boolean {
  return optOf(w, label)?.attributes("aria-pressed") === "true";
}

describe("VideoPlayer", () => {
  let playSpy: ReturnType<typeof vi.spyOn>;
  let pauseSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("待播态只有封面 + 播放键：不渲染进度条，也不渲染控制栏", () => {
    const w = mountPlayer();
    expect(w.find(".vp-cover").exists()).toBe(true);
    expect(w.find(".vp-cover__play").exists()).toBe(true);
    // 用户原话：没播的时候不该显示进度条
    expect(w.find(".vp-range").exists()).toBe(false);
    expect(w.find(".vp-ui").exists()).toBe(false);
    expect(w.find(".vp-main").exists()).toBe(false);
    // 仍不用原生 controls（电视上又小又不统一）
    expect(w.find("video").attributes("controls")).toBeUndefined();
    // 不自播：待播态必须真实存在
    expect(w.find("video").attributes("autoplay")).toBeUndefined();
  });

  it("开播前用课程封面盖住旧片头首帧，开播后撤掉并给出控制条", async () => {
    const w = mountPlayer();
    expect(w.find(".vp-cover__img").attributes("src")).toContain("/covers/1f43b.webp");
    // 原生 poster 也不能再是机构片头 /lessons/*.jpg
    expect(w.find("video").attributes("poster")).toContain("/covers/1f43b.webp");

    fakePlaying(videoOf(w));
    await w.vm.$nextTick();

    expect(w.find(".vp-cover").exists()).toBe(false);
    expect(w.find(".vp-ui").exists()).toBe(true);
    expect(w.find(".vp-range").exists()).toBe(true);
    // 控制条上的按钮都在触控标准之上
    const main = w.find(".vp-main").element as HTMLElement;
    expect(main.className).toContain("round");
  });

  it("点封面播放键就开播（不需要再找控制条）", async () => {
    const w = mountPlayer();
    await w.find(".vp-cover").trigger("click");
    expect(playSpy).toHaveBeenCalled();
  });

  it("点画面 = 暂停/继续；控制条开播后常驻（孩子不会找不到停一下的键）", async () => {
    vi.useFakeTimers();
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    expect(w.find(".vp-ui").exists()).toBe(true);

    // 时间过去也不会把控制条藏起来（旧版是浮层自动淡出，孩子点不到）
    vi.advanceTimersByTime(5000);
    await w.vm.$nextTick();
    expect(w.find(".vp-ui").exists()).toBe(true);

    // 播放中（paused=false）点画面 = 暂停
    await w.find("video").trigger("click");
    expect(pauseSpy).toHaveBeenCalled();
    const v = videoOf(w);
    Object.defineProperty(v, "paused", { value: true, configurable: true });
    v.dispatchEvent(new Event("pause"));
    await w.vm.$nextTick();
    // 暂停后点画面 = 接着播
    await w.find("video").trigger("click");
    expect(playSpy).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("设置浮层里的循环两档：列表循环 ↔ 单曲循环，且持久化（随机档已移除）", async () => {
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await openSettings(w);
    expect(loopOptsOf(w).map((b) => b.text())).toEqual(["列表循环", "单曲循环"]);
    expect(isPressed(w, "列表循环")).toBe(true);

    await optOf(w, "单曲循环")!.trigger("click");
    expect(isPressed(w, "单曲循环")).toBe(true);
    expect(localStorage.getItem("kc-video-mode")).toBe("one");

    await optOf(w, "列表循环")!.trigger("click");
    expect(isPressed(w, "列表循环")).toBe(true);
    // 没有随机档
    expect(w.findAll(".vp-opt").map((b) => b.text()).join(" ")).not.toContain("随机");
    // 上次选择被记住（localStorage 持久化）
    await optOf(w, "单曲循环")!.trigger("click");
    expect(localStorage.getItem("kc-video-mode")).toBe("one");
    // 存量 shuffle / 旧 pool 值都按列表循环处理，不会把落点变成随机或跨课
    localStorage.setItem("kc-video-mode", "shuffle");
    const w2 = mountPlayer();
    fakePlaying(videoOf(w2));
    await w2.vm.$nextTick();
    await openSettings(w2);
    expect(isPressed(w2, "列表循环")).toBe(true);
  });

  it("单条视频、也没有池子：设置里不出循环选项（没得切就是噪音），速度仍在", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], startIndex: 0 },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await openSettings(w);
    expect(loopOptsOf(w)).toHaveLength(0);
    expect(w.text()).not.toContain("单曲循环");
    expect(optOf(w, "1×")).toBeTruthy();
    // 上一个/下一个同样收掉
    expect(w.find('button[aria-label="上一个视频"]').exists()).toBe(false);
    expect(w.find('button[aria-label="下一个视频"]').exists()).toBe(false);
  });

  it("缓冲中给转圈（waiting 事件驱动），canplay 后收掉", async () => {
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    expect(w.find(".vp-busy").exists()).toBe(false);
    videoOf(w).dispatchEvent(new Event("waiting"));
    await w.vm.$nextTick();
    expect(w.find(".vp-busy").exists()).toBe(true);
    videoOf(w).dispatchEvent(new Event("canplay"));
    await w.vm.$nextTick();
    expect(w.find(".vp-busy").exists()).toBe(false);
  });

  it("加载失败给『再试一次』大覆盖层：点击重试（load+play）并 emit error", async () => {
    const loadSpy = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    const w = mountPlayer();
    videoOf(w).dispatchEvent(new Event("error"));
    await w.vm.$nextTick();
    expect(w.find(".vp-error").exists()).toBe(true);
    expect(w.emitted("error")).toHaveLength(1);
    // 失败态连待播封面也撤掉：一屏只有一个可点的大目标
    expect(w.find(".vp-cover").exists()).toBe(false);
    await w.find(".vp-error").trigger("click");
    expect(loadSpy).toHaveBeenCalled();
    expect(playSpy).toHaveBeenCalled();
    expect(w.find(".vp-error").exists()).toBe(false);
  });

  it("ended 在循环继续之前 emit（单视频自动重播，消费方也拿得到『播完』）", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], startIndex: 0 },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    const video = videoOf(w);
    video.currentTime = 10;
    video.dispatchEvent(new Event("ended"));
    await Promise.resolve();
    expect(w.emitted("ended")).toHaveLength(1);
    // 同时循环也继续了：回零 + 重播
    expect(video.currentTime).toBe(0);
    expect(playSpy).toHaveBeenCalled();
  });

  it("范围=本课、只有一条视频时不出循环键（没得切就是噪音）", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], pool: POOL, startIndex: 0 },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await openSettings(w);
    expect(loopOptsOf(w)).toHaveLength(0);
  });

  it("范围=全部课：列表换成全站池，播完自动接下一课，emit 里带上条目本身", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], pool: POOL, scope: "all" },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await openSettings(w);
    expect(isPressed(w, "列表循环")).toBe(true);
    await settingsBtnOf(w).trigger("click"); // 收起浮层再播完
    videoOf(w).dispatchEvent(new Event("ended"));
    await Promise.resolve();
    await w.vm.$nextTick();
    // 跨课了：src 换成池子第二条，change 带着条目本身（消费方按 id 反查课程换页头）
    expect(w.find("video").attributes("src")).toBe(POOL[1].src);
    expect(w.emitted("change")!.at(-1)![1]).toMatchObject({ id: POOL[1].id });
  });

  it("范围=全部课：播完池子最后一条回到第一条（真循环，不停在最后一帧）", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [POOL.at(-1)!], pool: POOL, scope: "all" },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    expect(w.find("video").attributes("src")).toBe(POOL.at(-1)!.src);
    videoOf(w).dispatchEvent(new Event("ended"));
    await Promise.resolve();
    await w.vm.$nextTick();
    expect(w.find("video").attributes("src")).toBe(POOL[0].src);
  });

  it("范围=全部课重挂时，落点是当前课那条，不是池子第一条", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[1]], pool: POOL, scope: "all" },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    expect(w.find("video").attributes("src")).toBe(VIDEOS[1].src);
  });

  it("中途把范围从本课切到全部课：正在播的那条不中断，列表交给池子", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], pool: POOL, scope: "lesson" },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    const before = playSpy.mock.calls.length;
    await w.setProps({ scope: "all" });
    await w.vm.$nextTick();
    // 片源没变：不该重播（否则家长一拨开关画面就从头来）
    expect(w.find("video").attributes("src")).toBe(VIDEOS[0].src);
    expect(playSpy.mock.calls.length).toBe(before);
    // 列表已换成池子：播完会走到下一课
    videoOf(w).dispatchEvent(new Event("ended"));
    await Promise.resolve();
    await w.vm.$nextTick();
    expect(w.find("video").attributes("src")).toBe(POOL[1].src);
  });

  it("中途把范围从全部课切回本课：当前那条不在本课列表里，退到本课第一条", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], pool: POOL, scope: "all" },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    videoOf(w).dispatchEvent(new Event("ended")); // 跨到池子第二条（b）
    await Promise.resolve();
    await w.vm.$nextTick();
    expect(w.find("video").attributes("src")).toBe(POOL[1].src);
    await w.setProps({ scope: "lesson" });
    await w.vm.$nextTick();
    expect(w.find("video").attributes("src")).toBe(VIDEOS[0].src);
  });

  it("listen=false 不计磨耳朵时长（唱歌页有自己的领星闭环），默认照常计入", async () => {
    // 播放段结算用墙钟（Date.now），vitest 假计时器不覆盖它——直接钉住时钟最稳
    const pinia = createPinia();
    const progress = useProgressStore(pinia);
    const addSpy = vi.spyOn(progress, "addListenActivity").mockImplementation(() => {});
    const dateSpy = vi.spyOn(Date, "now").mockReturnValue(1_000);

    const silent = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], listen: false },
      global: { plugins: [pinia] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(silent));
    dateSpy.mockReturnValue(3_000);
    videoOf(silent).dispatchEvent(new Event("pause"));
    await Promise.resolve();
    expect(addSpy).not.toHaveBeenCalled();

    const counted = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]] },
      global: { plugins: [pinia] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(counted));
    dateSpy.mockReturnValue(5_000);
    videoOf(counted).dispatchEvent(new Event("pause"));
    await Promise.resolve();
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(addSpy.mock.calls[0][0]).toBeGreaterThan(1);
  });

  it("VideoItem.cover 覆盖位：封面/原生 poster 用指定图，图挂了回退 emoji 大字", async () => {
    const WITH_COVER = [{ ...VIDEOS[0], cover: "/lessons/l4/song.jpg" }];
    const w = mount(VideoPlayer, {
      props: { videos: WITH_COVER },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    expect(w.find(".vp-cover__img").attributes("src")).toBe("/lessons/l4/song.jpg");
    expect(w.find("video").attributes("poster")).toBe("/lessons/l4/song.jpg");
    await w.find(".vp-cover__img").trigger("error");
    await w.vm.$nextTick();
    expect(w.find(".vp-cover__img").exists()).toBe(false);
    expect(w.find(".vp-cover__art").text()).toContain("🐻");
  });

  it("单曲循环：ended 后重播当前片（回零 + play）", async () => {
    localStorage.setItem("kc-video-mode", "one"); // 家长选过的模式会被记住
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    const video = videoOf(w);
    video.currentTime = 42;
    video.dispatchEvent(new Event("ended"));
    await Promise.resolve();
    expect(video.currentTime).toBe(0);
    expect(playSpy).toHaveBeenCalled();
    // 还是同一个视频（没切到 b）
    expect(w.find("video").attributes("src")).toBe(VIDEOS[0].src);
  });

  it("列表循环：ended 后自动下一个（到尾 wrap 回第一个），并且换片回到待播封面后自动续播", async () => {
    const w = mountPlayer(1); // 从最后一个开始
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    videoOf(w).dispatchEvent(new Event("ended"));
    await Promise.resolve();
    await Promise.resolve();
    // wrap 回第一个
    expect(w.find("video").attributes("src")).toBe(VIDEOS[0].src);
    // 换片自动续播（旧版行为不变）
    expect(playSpy).toHaveBeenCalled();
  });

  it("换片 emit change（磨耳朵靠它把页头落到新课程）：上一个/下一个/播完推进都走同一事件", async () => {
    const w = mountPlayer(0);
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await w.find('button[aria-label="下一个视频"]').trigger("click");
    // 第二个参数是条目本身：池子与"本课列表"的下标不是一套，消费方按 id 找课
    expect(w.emitted("change")).toEqual([[1, VIDEOS[1]]]);
    const video = videoOf(w);
    Object.defineProperty(video, "paused", { value: false, configurable: true });
    video.currentTime = 10;
    video.dispatchEvent(new Event("ended"));
    await Promise.resolve();
    await Promise.resolve();
    // 2 条列表：1 → wrap 回 0
    expect(w.emitted("change")).toEqual([[1, VIDEOS[1]], [0, VIDEOS[0]]]);
    // 单视频循环不换片：不该有 change
    const single = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], startIndex: 0 },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(single));
    await single.vm.$nextTick();
    videoOf(single).dispatchEvent(new Event("ended"));
    await Promise.resolve();
    expect(single.emitted("change")).toBeUndefined();
  });

  it("只有一条视频时播完自动重播（不然停在最后一帧像卡住）", async () => {
    const w = mount(VideoPlayer, {
      props: { videos: [VIDEOS[0]], startIndex: 0 },
      global: { plugins: [createPinia()] },
      attachTo: document.body,
    });
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    const video = videoOf(w);
    video.currentTime = 30;
    video.dispatchEvent(new Event("ended"));
    await Promise.resolve();
    expect(video.currentTime).toBe(0);
    expect(playSpy).toHaveBeenCalled();
  });

  it("窗口态控制条不自动收起（孩子永远找得到停一下）", async () => {
    vi.useFakeTimers();
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    vi.advanceTimersByTime(10000);
    await w.vm.$nextTick();
    expect(w.find(".vp-ui").classes()).not.toContain("is-held");
  });

  it("全屏播放中 3 秒后控制条收起；点画面先唤出、不误触暂停", async () => {
    vi.useFakeTimers();
    // jsdom 没有 Fullscreen API：给 fullscreenElement 打个可切换的桩，再派发 fullscreenchange
    let fsEl: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { get: () => fsEl, configurable: true });
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();

    fsEl = w.element;
    document.dispatchEvent(new Event("fullscreenchange"));
    await w.vm.$nextTick();
    vi.advanceTimersByTime(3100);
    await w.vm.$nextTick();
    expect(w.find(".vp-ui").classes()).toContain("is-held");

    // 收起态第一次点画面：只唤出控制条，不暂停
    pauseSpy.mockClear();
    videoOf(w).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await w.vm.$nextTick();
    expect(w.find(".vp-ui").classes()).not.toContain("is-held");
    expect(pauseSpy).not.toHaveBeenCalled();

    // 退出全屏：控制条必须回到常驻，不把收起状态带回窗口态
    fsEl = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    vi.advanceTimersByTime(10000);
    await w.vm.$nextTick();
    expect(w.find(".vp-ui").classes()).not.toContain("is-held");
  });

  it("关闭按钮 emit close", async () => {
    const w = mountPlayer();
    await w.find(".vp-close").trigger("click");
    expect(w.emitted("close")).toHaveLength(1);
  });

  it("音量浮层：拖滑块改 video.volume 并持久化；静音键切 muted；重挂恢复上次音量", async () => {
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();

    await w.find('button[aria-label^="音量"]').trigger("click");
    await flushPromises();
    await w.vm.$nextTick();
    expect(w.find(".vp-pop--vol").exists()).toBe(true);
    await w.find(".vp-range--vol").setValue("40");
    const v = videoOf(w);
    expect(v.volume).toBeCloseTo(0.4, 5);
    expect(localStorage.getItem("kc-video-volume")).toBe("0.4");
    expect(w.find(".vp-vol-num").text()).toBe("40");

    await w.find(".vp-mute").trigger("click");
    expect(v.muted).toBe(true);
    expect(localStorage.getItem("kc-video-muted")).toBe("1");
    await w.find(".vp-mute").trigger("click");
    expect(v.muted).toBe(false);
    expect(localStorage.getItem("kc-video-muted")).toBe("0");

    // 重新挂载：读到持久化的音量并应用到 <video>
    const w2 = mountPlayer();
    expect(videoOf(w2).volume).toBeCloseTo(0.4, 5);
    expect(videoOf(w2).muted).toBe(false);
  });

  it("音量拖到 0 按静音呈现；取消静音回到一半（不出现『点了还是没声』）", async () => {
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await w.find('button[aria-label^="音量"]').trigger("click");
    await flushPromises();
    await w.vm.$nextTick();
    await w.find(".vp-range--vol").setValue("0");
    expect(w.find(".vp-vol-num").text()).toBe("0");
    expect(w.find('button[aria-label^="音量"]').attributes("aria-label")).toBe("音量（已静音）");
    await w.find(".vp-mute").trigger("click");
    expect(videoOf(w).volume).toBeCloseTo(0.5, 5);
    expect(w.find('button[aria-label^="音量"]').attributes("aria-label")).toBe("音量 50%");
  });

  it("设置浮层：播放速度 0.75×~1.5× 持久化并作用到 video.playbackRate", async () => {
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await openSettings(w);
    expect(w.findAll('.vp-opts[aria-label="播放速度"] .vp-opt').map((b) => b.text())).toEqual([
      "0.75×",
      "1×",
      "1.25×",
      "1.5×",
    ]);
    expect(isPressed(w, "1×")).toBe(true);
    await optOf(w, "1.25×")!.trigger("click");
    expect(videoOf(w).playbackRate).toBeCloseTo(1.25, 5);
    expect(localStorage.getItem("kc-video-rate")).toBe("1.25");

    const w2 = mountPlayer();
    expect(videoOf(w2).playbackRate).toBeCloseTo(1.25, 5);
    // 非法旧值回退 1×
    localStorage.setItem("kc-video-rate", "3");
    const w3 = mountPlayer();
    expect(videoOf(w3).playbackRate).toBe(1);
  });

  it("浮层开着时点画面：第一下只收浮层，不暂停", async () => {
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    await openSettings(w);
    await w.find("video").trigger("click");
    expect(pauseSpy).not.toHaveBeenCalled();
    expect(w.find(".vp-pop--menu").exists()).toBe(false);
  });

  it("全屏：图标随进出切换，进入尝试锁横屏、退出解锁", async () => {
    const lock = vi.fn(() => Promise.resolve());
    const unlock = vi.fn();
    Object.defineProperty(screen, "orientation", { value: { lock, unlock }, configurable: true });
    let fsEl: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { get: () => fsEl, configurable: true });
    const w = mountPlayer();
    fakePlaying(videoOf(w));
    await w.vm.$nextTick();
    expect(w.find('button[aria-label="全屏"]').exists()).toBe(true);

    fsEl = w.element;
    document.dispatchEvent(new Event("fullscreenchange"));
    await w.vm.$nextTick();
    expect(w.find('button[aria-label="退出全屏"]').exists()).toBe(true);
    expect(lock).toHaveBeenCalledWith("landscape");

    fsEl = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    await w.vm.$nextTick();
    expect(w.find('button[aria-label="全屏"]').exists()).toBe(true);
    expect(unlock).toHaveBeenCalled();
  });

  it("键盘快捷键：空格暂停、←/→ ±5s、↑/↓ 音量 5%、M 静音、Esc 收浮层", async () => {
    localStorage.setItem("kc-video-volume", "0.5");
    const w = mountPlayer();
    const v = videoOf(w);
    fakePlaying(v);
    await w.vm.$nextTick();
    v.currentTime = 10;

    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(v.currentTime).toBe(15);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    expect(v.currentTime).toBe(10);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
    expect(v.volume).toBeCloseTo(0.55, 5);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    expect(v.volume).toBeCloseTo(0.5, 5);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "m" }));
    expect(v.muted).toBe(true);

    await w.find('button[aria-label^="音量"]').trigger("click");
    expect(w.find(".vp-pop--vol").exists()).toBe(true);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    await w.vm.$nextTick();
    expect(w.find(".vp-pop--vol").exists()).toBe(false);
    w.unmount();
  });

  it("已缓冲进度写进进度条（--b）", async () => {
    const w = mountPlayer();
    const v = videoOf(w);
    fakePlaying(v);
    await w.vm.$nextTick();
    Object.defineProperty(v, "duration", { value: 100, configurable: true });
    Object.defineProperty(v, "buffered", {
      value: { length: 1, start: () => 0, end: () => 40 },
      configurable: true,
    });
    v.dispatchEvent(new Event("progress"));
    await w.vm.$nextTick();
    expect(w.find(".vp-range").attributes("style")).toContain("--b: 40%");
  });
});
