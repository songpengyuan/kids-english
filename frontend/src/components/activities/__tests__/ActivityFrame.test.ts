// @vitest-environment jsdom
/**
 * ActivityFrame（Kid-First P2）—— 13 个玩法共用的「头」：
 *  - 顶栏只有一条进度（4 颗星星路），✕ = 回家（emit home，由 LessonView 弹挽留）；
 *  - 题干是乐乐鸟气泡 + 一句话 + 喇叭钮（@replay 优先，没监听则朗读题干）；
 *  - 所有玩法组件都必须用 ActivityFrame（不再各写 GameScene / GameHud / StageHead）。
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import ActivityFrame from "../ActivityFrame.vue";
import { starPathLit, starPathStates, STAR_PATH_SLOTS } from "../../../utils/activityStars";

vi.mock("../../../services/speech", () => ({ speakZh: vi.fn() }));
import { speakZh } from "../../../services/speech";

beforeEach(() => {
  vi.clearAllMocks();
});

const mountFrame = (props: Record<string, unknown> = {}, slots: Record<string, string> = {}) =>
  mount(ActivityFrame, {
    props: { label: "听音选图", done: 0, total: 4, hint: "听一听，点正确的图片", ...props },
    slots,
  });

describe("activityStars · 星星路折算", () => {
  it("固定 4 颗里程碑星，按 done/total 向下取整点亮", () => {
    expect(STAR_PATH_SLOTS).toBe(4);
    expect(starPathLit(0, 5)).toBe(0);
    expect(starPathLit(1, 4)).toBe(1);
    expect(starPathLit(2, 4)).toBe(2);
    expect(starPathLit(4, 4)).toBe(4);
    expect(starPathLit(5, 5)).toBe(4);
    // 5 题：1 题 0 颗（还没到 1/4），2 题 1 颗，5 题全亮
    expect(starPathLit(2, 5)).toBe(1);
    expect(starPathLit(1, 5)).toBe(0);
  });

  it("不计步（total=0）不亮星；done 不越界", () => {
    expect(starPathLit(0, 0)).toBe(0);
    expect(starPathLit(3, 0)).toBe(0);
    expect(starPathLit(99, 3)).toBe(4);
    expect(starPathStates(0, 0)).toEqual(["now", "off", "off", "off"]);
    expect(starPathStates(4, 4)).toEqual(["on", "on", "on", "on"]);
    expect(starPathStates(1, 4)).toEqual(["on", "now", "off", "off"]);
  });
});

describe("ActivityFrame · 顶栏（✕ + 星星路）", () => {
  it("✕ 是 44px 回家键：点击只 emit home（退出挽留交给 LessonView）", async () => {
    const w = mountFrame();
    const close = w.find(".af-close");
    expect(close.exists()).toBe(true);
    expect(close.attributes("aria-label")).toBe("回家");
    await close.trigger("click");
    expect(w.emitted("home")).toHaveLength(1);
  });

  it("顶栏只有星星路一条进度（4 颗星，无数字计数/第二进度条）", () => {
    const w = mountFrame({ done: 2, total: 4 });
    const stars = w.find(".af-stars");
    expect(stars.attributes("role")).toBe("img");
    expect(stars.attributes("aria-label")).toBe("听音选图，本局进度：点亮 2 / 4 颗星");
    expect(w.findAll(".af-star")).toHaveLength(4);
    expect(w.findAll(".af-star.on")).toHaveLength(2);
    expect(w.findAll(".af-star.now")).toHaveLength(1);
    expect(w.findAll(".af-star.off")).toHaveLength(1);
    // 没有 "2 / 4" 之类的计数文本
    expect(w.find(".af-top").text()).not.toMatch(/\d+\s*\/\s*\d+/);
    // 玩法名不再做木牌，只进无障碍标签
    expect(w.find(".af-top").text()).not.toContain("听音选图");
  });

  it("#right 插槽可放玩法自有控件（如连一连的看词/听音切换）", () => {
    const w = mount(ActivityFrame, {
      props: { label: "连一连", done: 0, total: 2, hint: "把图片和单词连起来" },
      slots: { right: '<button class="mode">看词</button>' },
    });
    expect(w.find(".af-right .mode").exists()).toBe(true);
  });
});

describe("ActivityFrame · 题干气泡（乐乐鸟 + 一句话 + 喇叭）", () => {
  it("渲染乐乐鸟与一句话题干；喇叭钮点击发 replay（父级监听时）", async () => {
    const onReplay = vi.fn();
    const w = mount(ActivityFrame, {
      props: { label: "听音选图", done: 0, total: 4, hint: "听一听，点正确的图片" },
      attrs: { onReplay },
    });
    expect(w.find(".af-prompt .af-mascot").attributes("src")).toBe("/mascot/toucan.webp");
    expect(w.find(".af-hint").text()).toBe("听一听，点正确的图片");
    const say = w.find(".af-say");
    expect(say.attributes("aria-label")).toBe("再听一遍");
    await say.trigger("click");
    expect(onReplay).toHaveBeenCalledTimes(1);
    expect(w.emitted("replay")).toHaveLength(1);
    expect(speakZh).not.toHaveBeenCalled();
  });

  it("父级没监听 @replay：喇叭钮回退朗读题干（纯浏览玩法也有得听）", async () => {
    const w = mount(ActivityFrame, {
      props: { label: "点读卡", done: 0, total: 3, hint: "点图片听发音" },
    });
    await w.find(".af-say").trigger("click");
    expect(speakZh).toHaveBeenCalledWith("点图片听发音");
  });

  it("目标音正在播时喇叭显示声波（aria-label 改为正在读题）", () => {
    const w = mountFrame({ speaking: true });
    expect(w.find(".af-say").attributes("aria-label")).toBe("正在读题");
    expect(w.find(".af-say .speak-wave").exists()).toBe(true);
  });

  it("#hint 插槽替换题干内容；replayable=false 不出喇叭钮", () => {
    const w = mount(ActivityFrame, {
      props: { label: "拼一拼", done: 0, total: 6, replayable: false },
      slots: { hint: '<span class="pz-en">bear</span>' },
    });
    expect(w.find(".af-hint .pz-en").text()).toBe("bear");
    expect(w.find(".af-say").exists()).toBe(false);
  });

  it("没有题干也没有 #hint：整行气泡都不渲染（不占一屏空白）", () => {
    const w = mount(ActivityFrame, {
      props: { label: "唱童谣", done: 0, total: 1 },
    });
    expect(w.find(".af-prompt").exists()).toBe(false);
  });
});

describe("ActivityFrame · 13 个玩法统一骨架（结构性守卫）", () => {
  /** 同目录下所有 .vue 的源码（Vite ?raw，避免测试里引 node:fs） */
  const raw = import.meta.glob("../*.vue", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  /** 非「玩法 stage」的外壳/零件：不直接作为 stage 挂 ActivityFrame 或本身是图形零件 */
  const NON_STAGE = new Set([
    "ActivityFrame.vue",
    "EchoBubble.vue",
    "FeedbackLayer.vue",
    "LessonFooter.vue",
    "Pager.vue",
    "QuizFeedBird.vue",
    "SongStage.vue",
    "WordCard.vue",
  ]);
  const stageFiles = Object.keys(raw)
    .map((k) => k.replace(/^\.\.\//, ""))
    .filter((f) => !NON_STAGE.has(f));

  it("每个玩法组件都套 ActivityFrame，且不再自建旧外壳（GameHud/GameScene/StageHead）", () => {
    expect(stageFiles.length).toBeGreaterThanOrEqual(13);
    for (const f of stageFiles) {
      const src = raw[`../${f}`];
      expect(src, `${f} 没套 ActivityFrame`).toContain("ActivityFrame");
      expect(src, `${f} 还在用旧外壳`).not.toMatch(/<(GameHud|GameScene|StageHead)\b/);
    }
  });
});
