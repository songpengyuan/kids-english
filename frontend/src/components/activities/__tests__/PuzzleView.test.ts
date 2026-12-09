// @vitest-environment jsdom
/**
 * 拼一拼 PuzzleView（2026-12-09 游戏关）行为回归。
 *
 * 测的是"拖"这套动手反馈的兜底，不是再测一遍落位算法（那个在 usePuzzleSession 里）：
 *  1. 底板格数 = 托盘块数 = 6，只有一格发光、只有一块发光（目标可预期）；
 *  2. 点一下发亮的块也能放进去（5 岁手抖的兜底，不强迫拖）；
 *  3. 拖进错格子才算错：图不推进、星从 3 掉到 2；拖到空白处不算错（这里用"点"路径验证不误伤）；
 *  4. 六块拼完 → emit done，0 次错 = 3 星。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";

vi.mock("../../../services/speech", () => ({ speak: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../../services/effects", () => ({
  celebrate: vi.fn(),
  sfxMatch: vi.fn(),
  sfxWrong: vi.fn(),
}));
vi.mock("../../../stores/progress", () => ({
  useProgressStore: () => ({ recordWord: vi.fn() }),
}));

import { speak } from "../../../services/speech";
import { celebrate } from "../../../services/effects";
import PuzzleView from "../PuzzleView.vue";
import type { Lesson, Word } from "../../../data/lessons";

function makeWords(n: number): Word[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `w${i}`,
    en: `word${i}`,
    zh: `词${i}`,
    emoji: "🙂",
    lessonId: "l-test",
    image: `/w${i}.png`,
  })) as unknown as Word[];
}

const lesson = { id: "l-test", words: makeWords(8), song: { audio: "a.mp3" } } as unknown as Lesson;

function mountPuzzle() {
  return mount(PuzzleView, {
    props: { lesson, words: makeWords(8) },
    global: { stubs: { "router-link": true } },
  });
}

/** 当前发亮的托盘块 */
function nextPiece(w: ReturnType<typeof mount>) {
  const p = w.findAll(".pz-piece.isNext");
  expect(p).toHaveLength(1);
  return p[0];
}

/** 造一条带 pointerId 的指针事件（jsdom 没有 PointerEvent 构造器，clientX 是只读 getter） */
function firePointer(el: Element, type: string, x: number, y: number, id = 1) {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
  Object.defineProperty(ev, "pointerId", { value: id });
  el.dispatchEvent(ev);
}

/**
 * 点一下（不拖）发亮的块 → 走 onUp 的"没拖动"分支，落当前目标格。
 * 松手一律派发到 window：组件的 move/up 监听在 window 捕获阶段，
 * 而测试是"游离挂载"（没 attachTo document），派发在元素上的事件冒泡不到 window。
 */
async function tapNext(w: ReturnType<typeof mount>) {
  const p = nextPiece(w);
  firePointer(p.element, "pointerdown", 10, 10);
  firePointer(window as unknown as Element, "pointerup", 10, 10);
  await w.vm.$nextTick();
  return p;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  // 测试里 stub 过 elementFromPoint，别漏到下一个用例
  delete (document as unknown as { elementFromPoint?: unknown }).elementFromPoint;
});

describe("PuzzleView 拼一拼", () => {
  it("底板 6 格 + 托盘 6 块，只有一格/一块发光，进度从 0 开始", () => {
    const w = mountPuzzle();
    expect(w.findAll(".pz-slot")).toHaveLength(6);
    expect(w.findAll(".pz-piece")).toHaveLength(6);
    expect(w.findAll(".pz-slot.target")).toHaveLength(1);
    expect(w.findAll(".pz-piece.isNext")).toHaveLength(1);
    expect(w.find(".pz-head").text()).toContain("0 / 6");
    // 题面读的是"发亮那一块"的词
    const en = nextPiece(w).attributes("aria-label");
    expect(w.find(".pz-en").text()).toBe(en);
  });

  it("点一下发亮的块就能落位（不必拖）：格子被填上、读这个词、进度 +1", async () => {
    const w = mountPuzzle();
    const en = nextPiece(w).attributes("aria-label")!;
    await tapNext(w);

    const slots = w.findAll(".pz-slot");
    expect(slots[0].classes()).toContain("filled");
    expect(w.find(".pz-head").text()).toContain("1 / 6");
    expect(speak).toHaveBeenCalledWith(en, expect.objectContaining({ lessonId: "l-test" }));
  });

  it("拖进错的格子 = 一次错：图不推进、星从 3 掉到 2", async () => {
    const w = mountPuzzle();
    // 让 elementFromPoint 指到第 5 格（当前目标是第 0 格）
    const wrongSlot = w.findAll(".pz-slot")[4];
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => wrongSlot.element;

    const p = nextPiece(w);
    firePointer(p.element, "pointerdown", 10, 10);
    firePointer(window as unknown as Element, "pointermove", 60, 60);
    await w.vm.$nextTick();
    // 拖动中跟手影子出现
    expect(w.find(".pz-ghost").exists()).toBe(true);
    firePointer(window as unknown as Element, "pointerup", 60, 60);
    await w.vm.$nextTick();

    expect(w.find(".pz-head").text()).toContain("0 / 6");
    expect(w.findAll(".pz-slot.filled")).toHaveLength(0);
    expect(w.find(".pz-stars").text()).toBe("⭐⭐");
  });

  it("拖到空白处只是弹回：不算错、不扣星（拖出底板撒手不惩罚）", async () => {
    const w = mountPuzzle();
    (document as unknown as { elementFromPoint: () => null }).elementFromPoint = () => null;

    const p = nextPiece(w);
    firePointer(p.element, "pointerdown", 10, 10);
    firePointer(window as unknown as Element, "pointermove", 60, 60);
    firePointer(window as unknown as Element, "pointerup", 60, 60);
    await w.vm.$nextTick();

    expect(w.findAll(".pz-slot.filled")).toHaveLength(0);
    expect(w.find(".pz-stars").text()).toBe("⭐⭐⭐");
  });

  it("六块拼完 → emit done（3 星）并撒花", async () => {
    const w = mountPuzzle();
    for (let i = 0; i < 6; i++) await tapNext(w);

    expect(w.findAll(".pz-slot.filled")).toHaveLength(6);
    const done = w.emitted("done");
    expect(done).toBeTruthy();
    expect(done![0][0]).toBe(3);
    expect(celebrate).toHaveBeenCalled();
  });
});
