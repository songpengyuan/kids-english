// @vitest-environment jsdom
/**
 * 玩法中途退出挽留（Kid-First §7.2，P2 升级为乐乐鸟「要回家了吗？」）：
 * 孩子手指小，玩法中左上角 ✕ 是高频误触区——玩法中点 ✕（ActivityFrame 的 44px 回家键）
 * 先请乐乐鸟问一句，两枚大键「继续玩」/「回家」；结算/菜单页不拦。锁三条路径：
 *  - 玩法中点 ✕ → 弹「要回家了吗？」（不直接退）
 *  - 弹窗「回家」→ 真退出（URL 回菜单）
 *  - 弹窗「继续玩」/关闭弹窗 → 留在玩法
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { createRouter, createMemoryHistory } from "vue-router";
import { mount, flushPromises } from "@vue/test-utils";
import LessonView from "../LessonView.vue";
import { lessons } from "../../../data/lessons";

vi.mock("../../../services/speech", () => ({ speak: vi.fn(), speakZh: vi.fn() }));
vi.mock("../../../services/effects", () => ({
  sfxCorrect: vi.fn(), sfxWrong: vi.fn(), sfxTap: vi.fn(), celebrate: vi.fn(), bigCelebrate: vi.fn(),
  sfxWhoosh: vi.fn(), sfxFire: vi.fn(), sfxPop: vi.fn(), sfxAim: vi.fn(), sfxMatch: vi.fn(),
  sfxStar: vi.fn(), sfxLevelClear: vi.fn(),
}));
vi.mock("../../../services/haptics", () => ({ hapticTap: vi.fn() }));

vi.hoisted(() => {
  const w = globalThis as unknown as Record<string, unknown>;
  w.ResizeObserver = w.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
  w.matchMedia =
    w.matchMedia ||
    ((q: string) => ({ matches: false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
});

const l4 = lessons.find((l) => l.id === "l4")!;

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/course/:id", name: "course-detail", component: { template: "<div />" } },
      { path: "/course/:id/learn", name: "lesson-learn", component: { template: "<div />" } },
      { path: "/", component: { template: "<div />" } },
    ],
  });
}

/** 以玩法态（learn）挂载详情宿主；返回 router 句柄供 push 断言 */
async function mountPlaying() {
  setActivePinia(createPinia());
  const router = makeRouter();
  await router.push(`/course/l4/learn`);
  await router.isReady();
  const w = mount(LessonView, { global: { plugins: [router] } });
  await flushPromises();
  return { w, router };
}

const dialogBtn = (w: Awaited<ReturnType<typeof mountPlaying>>["w"], label: string) =>
  w.findAll("button").find((b) => b.text() === label);

describe("LessonView · 玩法中途退出确认", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** 玩法中退出键是 ActivityFrame 的 44px ✕（aria-label="回家"）；菜单/结算页是 HeaderBar 的「关闭」 */
  const backBtn = (w: Awaited<ReturnType<typeof mountPlaying>>["w"]) =>
    w.findAll("button").find((b) => ["关闭", "回家"].includes(b.attributes("aria-label") ?? ""));

  it("玩法中点 ✕ → 弹乐乐鸟挽留（要回家了吗？，不直接退）", async () => {
    const { w } = await mountPlaying();
    await backBtn(w)!.trigger("click");
    await w.vm.$nextTick();
    expect(w.find(".leave-mascot").attributes("src")).toBe("/mascot/toucan.webp");
    expect(w.text()).toContain("要回家了吗？");
    expect(w.text()).toContain("还没玩完哦，现在走答过的会不见");
    const dialog = w.find('[role="dialog"]');
    expect(dialog.text()).toContain("确认离开"); // BaseDialog 的 ariaLabel → 隐藏标题
    expect(dialog.text()).toContain("继续玩");
    expect(dialog.text()).toContain("回家");
  });

  it("弹窗点「回家」→ 真退出（replace 回课程详情 menu 视图）", async () => {
    const { w, router } = await mountPlaying();
    await backBtn(w)!.trigger("click");
    await w.vm.$nextTick();
    const replace = vi.spyOn(router, "replace");
    await dialogBtn(w, "回家")!.trigger("click");
    await flushPromises();
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ name: "course-detail", query: { view: "menu" } }),
    );
  });

  it("弹窗点「继续玩」→ 退场动画后弹窗收起，留在玩法", async () => {
    const { w, router } = await mountPlaying();
    await backBtn(w)!.trigger("click");
    await w.vm.$nextTick();
    await dialogBtn(w, "继续玩")!.trigger("click");
    await vi.advanceTimersByTimeAsync(200); // BaseDialog 退场 180ms 后才 emit close
    await w.vm.$nextTick();
    expect(w.find('[aria-label="确认离开"]').exists()).toBe(false);
    expect(router.currentRoute.value.path).toBe("/course/l4/learn"); // 没有离开
  });
});

