// @vitest-environment jsdom
/**
 * 拼一拼 PuzzleView 行为回归（2026-12-10 改版：一只动物一题、2×2 四块）。
 *
 * 测的是"拖"这套动手反馈的兜底，不是再测一遍落位算法（那个在 usePuzzleSession 里）：
 *  1. 底板 4 格 = 托盘 4 块，只有一格发光、只有一块发光；题面读当前这只动物；
 *  2. 点一下发亮的块也能放进去（5 岁手抖的兜底，不强迫拖）；
 *  3. 拖进错格子才算错：图不推进、星从 3 掉到 2；拖到空白处不算错；
 *  4. 四块落位 → 停 1.2s 展示完整动物（showcase），随后自动换下一只；
 *  5. 六只动物拼完 → emit done（0 错 = 3 星）并撒花。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import type { VueWrapper } from "@vue/test-utils";

vi.mock("../../../services/speech", () => ({
  speak: vi.fn().mockResolvedValue(undefined),
  speakText: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../../services/effects", () => ({
  celebrate: vi.fn(),
  sfxMatch: vi.fn(),
  sfxWrong: vi.fn(),
}));
vi.mock("../../../services/haptics", () => ({
  hapticSuccess: vi.fn(),
}));
vi.mock("../../../stores/progress", () => ({
  useProgressStore: () => ({
    recordWord: vi.fn(),
    recordDimension: vi.fn(),
    addSpeakAttempt: vi.fn(),
    addDailyActivity: vi.fn(),
    setGameStars: vi.fn(),
  }),
}));

import { speak, speakText } from "../../../services/speech";
import { celebrate } from "../../../services/effects";
import PuzzleView from "../PuzzleView.vue";
import { PUZZLE_WORD_COUNT } from "../../../composables/usePuzzleSession";
import { starPathStates } from "../../../utils/activityStars";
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

/** 拼完当前这只（四块）并推进展示态，进入下一只 */
async function finishRound(w: ReturnType<typeof mount>) {
  for (let i = 0; i < 4; i++) await tapNext(w);
  vi.advanceTimersByTime(1300);
  await w.vm.$nextTick();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  // 测试里 stub 过 elementFromPoint，别漏到下一个用例
  delete (document as unknown as { elementFromPoint?: unknown }).elementFromPoint;
});

/**
 * 进度是 ActivityFrame 顶栏固定的 4 颗星星路（`done` = 已拼完的只数，`total` = 本局只数）；
 * 点亮数 = floor(done*4/total)，不再画 HUD 种子点，也没有 "1 / 6" 文本。
 */
function expectStars(w: VueWrapper, done: number) {
  const stars = w.findAll(".af-star");
  expect(stars).toHaveLength(4);
  const states = starPathStates(done, PUZZLE_WORD_COUNT);
  expect(stars.filter((n) => n.classes("on"))).toHaveLength(states.filter((s) => s === "on").length);
  expect(stars.filter((n) => n.classes("now"))).toHaveLength(states.filter((s) => s === "now").length);
}

describe("PuzzleView 拼一拼", () => {
  it("底板 4 格 + 托盘 4 块，只有一格/一块发光，进度种子从 0 颗点亮开始", () => {
    const w = mountPuzzle();
    expect(w.findAll(".pz-slot")).toHaveLength(4);
    expect(w.findAll(".pz-piece")).toHaveLength(4);
    expect(w.findAll(".pz-slot.target")).toHaveLength(1);
    expect(w.findAll(".pz-piece.isNext")).toHaveLength(1);
    expectStars(w, 0);
    // 题面读的就是当前这只动物（不再是封面/无关整图）
    const en = nextPiece(w).attributes("aria-label");
    expect(w.find(".pz-en").text()).toBe(en);
  });

  it("点一下发亮的块就能落位（不必拖）：格子被填上、读这个词", async () => {
    const w = mountPuzzle();
    const en = nextPiece(w).attributes("aria-label")!;
    await tapNext(w);

    expect(w.findAll(".pz-slot.filled")).toHaveLength(1);
    expectStars(w, 0);
    expect(speak).toHaveBeenCalledWith(en, expect.objectContaining({ lessonId: "l-test" }));
  });

  it("拖进错的格子 = 一次错：图不推进、星从 3 掉到 2", async () => {
    const w = mountPuzzle();
    // 让 elementFromPoint 指到第 3 格（当前目标是第 0 格）
    const wrongSlot = w.findAll(".pz-slot")[2];
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => wrongSlot.element;

    const p = nextPiece(w);
    firePointer(p.element, "pointerdown", 10, 10);
    firePointer(window as unknown as Element, "pointermove", 60, 60);
    await w.vm.$nextTick();
    // 拖动中跟手影子出现
    expect(w.find(".pz-ghost").exists()).toBe(true);
    firePointer(window as unknown as Element, "pointerup", 60, 60);
    await w.vm.$nextTick();

    expectStars(w, 0);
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
    expectStars(w, 0);
  });

  it("四块拼完停在完整图上（不给下一块），1.2s 后自动换下一只（星星路按里程推进）", async () => {
    const w = mountPuzzle();
    for (let i = 0; i < 4; i++) await tapNext(w);

    // 展示态：四格都填上、托盘淡出、没有下一块可点
    expect(w.findAll(".pz-slot.filled")).toHaveLength(4);
    expect(w.find(".pz-tray").classes()).toContain("hidden");
    expect(w.findAll(".pz-piece.isNext")).toHaveLength(0);
    expect(w.find(".pz-done").exists()).toBe(true);
    expectStars(w, 0);

    vi.advanceTimersByTime(1300);
    await w.vm.$nextTick();

    // 换到第 2 只：板子清空、托盘回来；roundIndex=1 / 6 还没到 1/4 里程，星路仍停在第 1 颗「进行中」
    expect(w.findAll(".pz-slot.filled")).toHaveLength(0);
    expect(w.find(".pz-tray").classes()).not.toContain("hidden");
    expectStars(w, 1);
  });

  it("拼好后读出招牌动作句，并多留一会儿再换下一只", async () => {
    const phrases = makeWords(8).map((w) => ({
      en: `I am a ${w.en}. I can wave!`,
      zh: "我会挥手",
      audio: "",
    }));
    const w = mount(PuzzleView, {
      props: { lesson: { ...lesson, phrases } as unknown as Lesson, words: makeWords(8) },
      global: { stubs: { "router-link": true } },
    });
    for (let i = 0; i < 4; i++) await tapNext(w);

    const line = vi.mocked(speakText).mock.calls.at(-1)?.[0] as string;
    expect(line).toMatch(/^I am a word\d\. I can wave!$/);
    expect(w.find(".pz-done").exists()).toBe(true);

    vi.advanceTimersByTime(2000);
    await w.vm.$nextTick();
    expect(w.find(".pz-done").exists()).toBe(true);

    vi.advanceTimersByTime(2700);
    await w.vm.$nextTick();
    expect(w.find(".pz-done").exists()).toBe(false);
  });

  it("六只动物拼完 → emit done（3 星），彩带交给流程层（组件内不撒）", async () => {
    const w = mountPuzzle();
    for (let i = 0; i < PUZZLE_WORD_COUNT; i++) await finishRound(w);

    const done = w.emitted("done");
    expect(done).toBeTruthy();
    expect(done![0][0]).toBe(3);
    // 2026-12-17 庆祝收敛：整关完成的彩带由 useLessonFlow 按星级说一次，
    // 组件再撒就是一次通关两轮花（这里守"不撒"）。
    expect(celebrate).not.toHaveBeenCalled();
  });
});